import assert from 'node:assert/strict'
import test from 'node:test'
import { AppError } from '../../../src/main/core/errors/app-error'
import { isRetryableModelError, retryDelayMs } from '../../../src/main/modules/models/adapters/model-service-errors'
import { OpenAiCompatibleTextClient } from '../../../src/main/modules/models/adapters/openai-compatible-text-client'

const unavailable = (message: string) => new AppError('FEATURE_UNAVAILABLE', message, { recoverable: true })

test('retries transient provider failures', () => {
  assert.equal(isRetryableModelError(unavailable('模型请求等待超时，已停止等待。请稍后重试；如反复出现，请检查服务状态或缩小本次请求范围。')), true)
  assert.equal(isRetryableModelError(unavailable('无法连接模型服务或接收已中断，已显示的内容保留。请检查接口地址、网络和本机代理后重试；反复出现时联系服务商检查流式回复兼容性。')), true)
  assert.equal(isRetryableModelError(unavailable('模型服务返回 503，服务暂时不可用。请稍后重试；如持续出现，请联系服务商或选择其他可用型号。')), true)
  assert.equal(isRetryableModelError(unavailable('接口请求受限（429）。请稍后重试；如持续出现，请到服务商账户检查限流、余额不足或配额用尽情况。')), true)
})

test('never retries failures that cannot heal by retrying', () => {
  assert.equal(isRetryableModelError(unavailable('接口密钥无效或已失效，请到模型设置检查并更新密钥后再试。')), false)
  assert.equal(isRetryableModelError(unavailable('接口余额不足或配额已用完，请到服务商账户补充额度或等待配额恢复后再试；立即重试不会解决。')), false)
  assert.equal(isRetryableModelError(unavailable('接口拒绝访问（403），可能是型号权限、令牌分组或访问限制。请到服务商控制台核对；确认可访问后再试。')), false)
  assert.equal(isRetryableModelError(unavailable('接口路径或型号不存在（404）。请到模型设置核对型号、协议和服务商提供的完整地址；不要盲目增删 /v1 或 /v1beta。')), false)
  assert.equal(isRetryableModelError(new AppError('AI_RESPONSE_INVALID', '输出达到预算上限，内容未完整返回。请提高输出预算后重试。', { recoverable: true })), false)
  assert.equal(isRetryableModelError(new Error('boom')), false)
})

test('retry delay is bounded and stops waiting when the author cancels', async () => {
  const started = Date.now()
  await retryDelayMs(1)
  const waited = Date.now() - started
  assert.ok(waited >= 1_800 && waited < 3_000, `unexpected delay ${waited}ms`)
  const controller = new AbortController()
  const pending = retryDelayMs(30, controller.signal)
  controller.abort()
  await pending
})

// ---- 非流式完成路径的重试（completeMessagesWithConfig）----
// 谋篇走的是非流式 complete()；以前只有 streamComplete 有无限重试，5xx 会直接判死。
const connection = {
  kind: 'openai-compatible' as const,
  connectionId: 'retry-test',
  connectionName: 'retry-test',
  baseUrl: 'https://example.test/v1',
  apiKey: 'test-key',
  profile: { connectionId: 'retry-test', model: 'test-model', temperature: 0.3, topP: 1, maxTokens: 4096 }
}
const settings = { resolve: async () => connection, resolveConnection: async () => connection }
const body = (content: string) => JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content } }] })
const ok = (content: string) => new Response(body(content), { status: 200, headers: { 'content-type': 'application/json' } })
const failure = (status: number) => new Response('upstream failure', { status, headers: { 'content-type': 'text/plain' } })

test('non-streaming completion retries a transient 5xx instead of failing outright', async () => {
  let calls = 0
  const transport = (async () => { calls += 1; return calls === 1 ? failure(503) : ok('重试后成功') }) as unknown as typeof fetch
  const client = new OpenAiCompatibleTextClient(settings, transport)
  const result = await client.complete('指令', '', '系统', 'outline')
  assert.equal(result.content, '重试后成功')
  assert.equal(calls, 2, '5xx 之后应重发整次请求')
})

test('non-streaming completion retries a 429 rate limit', async () => {
  let calls = 0
  const transport = (async () => { calls += 1; return calls === 1 ? failure(429) : ok('限流后成功') }) as unknown as typeof fetch
  const client = new OpenAiCompatibleTextClient(settings, transport)
  const result = await client.complete('指令', '', '系统', 'outline')
  assert.equal(result.content, '限流后成功')
  assert.equal(calls, 2)
})

test('non-streaming completion never retries auth or model errors', async () => {
  for (const status of [401, 403, 404]) {
    let calls = 0
    const transport = (async () => { calls += 1; return failure(status) }) as unknown as typeof fetch
    const client = new OpenAiCompatibleTextClient(settings, transport)
    await assert.rejects(() => client.complete('指令', '', '系统', 'outline'))
    assert.equal(calls, 1, `${status} 不应重试`)
  }
})

test('non-streaming retry stops as soon as the author cancels', async () => {
  const controller = new AbortController()
  let calls = 0
  const transport = (async () => { calls += 1; controller.abort(); return failure(503) }) as unknown as typeof fetch
  const client = new OpenAiCompatibleTextClient(settings, transport)
  await assert.rejects(() => client.complete('指令', '', '系统', 'outline', controller.signal))
  assert.equal(calls, 1, '取消后不得再重试')
})

test('non-streaming retry gives up quickly after a bounded number of attempts', async () => {
  let calls = 0
  const transport = (async () => { calls += 1; return failure(503) }) as unknown as typeof fetch
  const client = new OpenAiCompatibleTextClient(settings, transport)
  await assert.rejects(() => client.complete('指令', '', '系统', 'outline'), /已停止自动重试/)
  assert.equal(calls, 2, '非流式结构化任务只做一次瞬时故障重试，避免一次谋篇耗尽多轮长超时')
})
