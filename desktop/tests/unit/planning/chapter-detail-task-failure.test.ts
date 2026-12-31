import assert from 'node:assert/strict'
import { setImmediate } from 'node:timers/promises'
import test from 'node:test'
import { AppError } from '../../../src/contracts/core/app-error'
import { ChapterDetailJobService } from '../../../src/main/modules/planning/application/chapter-detail-job-service'
import { BookTaskRegistry } from '../../../src/main/modules/library/application/book-task-registry'

const book = { id: 'book-1', path: 'book-1', title: '测试作品' }

test('详细章纲的业务失败原因保留在任务快照和后台任务列表', async () => {
  const service = new ChapterDetailJobService({
    generate: async () => { throw new AppError('VALIDATION_ERROR', '第 2 卷缺少已保存卷纲，请先保存。', { recoverable: true }) }
  }, async () => book.path)
  const job = await service.start('proposal-1', 2)
  const tasks = new BookTaskRegistry()
  tasks.track(job, book, '详细章纲', () => service.status(job.id))
  await setImmediate()
  const result = service.status(job.id)
  assert.equal(result.status, 'failed')
  assert.equal(result.error?.message, '第 2 卷缺少已保存卷纲，请先保存。')
  const [summary] = await tasks.list()
  assert.equal(summary?.errorMessage, result.error?.message)
})

test('详细章纲的未知异常不冒充模型连接问题，也不外泄内部细节', async () => {
  const service = new ChapterDetailJobService({
    generate: async () => { throw new Error('internal-token-example') }
  }, async () => book.path)
  const job = await service.start('proposal-1', 1)
  await setImmediate()
  const result = service.status(job.id)
  assert.equal(result.status, 'failed')
  assert.doesNotMatch(result.error?.message || '', /internal-token-example/)
  assert.doesNotMatch(result.error?.message || '', /模型连接/)
})

test('模型层返回的参数与型号提示原样作为失败原因，不被改写成连接问题', async () => {
  const service = new ChapterDetailJobService({
    generate: async () => { throw new AppError('FEATURE_UNAVAILABLE', '请求被服务拒绝，可能是型号、参数、上下文或工具协议不兼容。', { recoverable: true }) }
  }, async () => book.path)
  const job = await service.start('proposal-1', 1)
  await setImmediate()
  const message = service.status(job.id).error?.message || ''
  assert.equal(message, '请求被服务拒绝，可能是型号、参数、上下文或工具协议不兼容。')
  assert.doesNotMatch(message, /请检查模型连接/)
})
