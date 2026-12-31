import assert from 'node:assert/strict'
import test from 'node:test'
import { ASSISTANT_IMAGE_BASE64_LIMIT, decodeAssistantConversationRequest, type AiToolMessage, type AssistantImageInput } from '../../../src/contracts/assistant/assistant-conversation-contracts'
import type { CompiledRemoteConfig } from '../../../src/main/modules/models/domain/generation-config'
import { chatToolHistory } from '../../../src/main/modules/models/adapters/chat-tool-history'
import { nativeToolBody } from '../../../src/main/modules/models/adapters/native-tool-bodies'
import { geminiToolBody } from '../../../src/main/modules/models/adapters/gemini-tool-conversation'
import { imageDataUrl, lastPlainUserIndex } from '../../../src/main/modules/models/adapters/model-image'
import { conversationMessages } from '../../../src/main/modules/assistant/application/runs/prompt'
import { withImageGuidance } from '../../../src/main/modules/assistant/domain/image-send-guidance'
import { AppError } from '../../../src/contracts/core/app-error'

const image: AssistantImageInput = { mimeType: 'image/webp', dataBase64: 'UklGRgAAAABXRUJQ', name: '桌面截图.webp' }

function config(kind: 'anthropic-native' | 'openai-responses' | 'openai-compatible'): CompiledRemoteConfig {
  return { kind, connectionId: 'conn-1', baseUrl: 'https://example.test', profile: { model: 'test-model' }, generation: { revision: 'rev-1', parameters: {} } } as unknown as CompiledRemoteConfig
}

function request(attachment?: unknown) {
  return {
    operationId: 'op-1', workItemId: null, page: 'desk', message: '这张图怎么样', targets: [], chapterId: null, selectedCharacters: 0, history: [],
    ...(attachment === undefined ? {} : { attachment }),
  }
}

test('请求里的附图按白名单与大小解码，异常输入一律拒绝', () => {
  assert.deepEqual(decodeAssistantConversationRequest(request(image)).attachment, image)
  assert.equal(decodeAssistantConversationRequest(request()).attachment, undefined)
  // 协议外的图片类型、非 base64、多余键、超长内容都不接受。
  assert.throws(() => decodeAssistantConversationRequest(request({ ...image, mimeType: 'image/gif' })))
  assert.throws(() => decodeAssistantConversationRequest(request({ ...image, dataBase64: 'not base64!!' })))
  assert.throws(() => decodeAssistantConversationRequest(request({ ...image, dataUrl: 'x' })))
  assert.throws(() => decodeAssistantConversationRequest(request({ ...image, name: 'a\nb' })))
  assert.throws(() => decodeAssistantConversationRequest(request({ ...image, dataBase64: 'A'.repeat(ASSISTANT_IMAGE_BASE64_LIMIT + 4) })))
})

test('附图只贴在最后一条纯文本 user 消息上，工具结果不会被误贴', () => {
  assert.equal(lastPlainUserIndex([{ role: 'user', content: '历史' }, { role: 'assistant', content: '好' }, { role: 'user', content: '这次' }]), 2)
  assert.equal(lastPlainUserIndex([{ role: 'user', content: '这次' }, { role: 'user', content: [{ type: 'tool_result' }] }]), 0)
  assert.equal(lastPlainUserIndex([{ role: 'system', content: '指令' }]), -1)
})

test('OpenAI 兼容请求把附图转成 image_url，历史消息保持纯文本', () => {
  const messages: AiToolMessage[] = [{ role: 'system', content: '系统' }, { role: 'user', content: '早先的问题' }, { role: 'assistant', content: '早先的回答' }, { role: 'user', content: '这张图怎么样' }]
  const history = chatToolHistory(config('openai-compatible'), messages, image)
  assert.equal(history[1].content, '早先的问题')
  assert.deepEqual(history[3].content, [{ type: 'text', text: '这张图怎么样' }, { type: 'image_url', image_url: { url: imageDataUrl(image) } }])
  // 没有附图时不改变任何消息的形状。
  assert.equal(chatToolHistory(config('openai-compatible'), messages)[3].content, '这张图怎么样')
})

test('Anthropic 用 image 块、Responses 用 input_image，都不影响系统指令', () => {
  const messages: AiToolMessage[] = [{ role: 'system', content: '系统' }, { role: 'user', content: '这张图怎么样' }]
  const anthropic = nativeToolBody(config('anthropic-native'), messages, [], false, image)
  assert.equal(anthropic.system, '系统')
  assert.deepEqual(anthropic.messages, [{ role: 'user', content: [{ type: 'text', text: '这张图怎么样' }, { type: 'image', source: { type: 'base64', media_type: image.mimeType, data: image.dataBase64 } }] }])
  const responses = nativeToolBody(config('openai-responses'), messages, [], false, image)
  assert.deepEqual(responses.input, [{ role: 'user', content: [{ type: 'input_text', text: '这张图怎么样' }, { type: 'input_image', image_url: imageDataUrl(image) }] }])
  assert.equal((nativeToolBody(config('anthropic-native'), messages, [], false).messages as Array<{ content: unknown }>)[0].content, '这张图怎么样')
})

test('Gemini 把附图拼成 inlineData，工具结果那一条不受影响', () => {
  const body = geminiToolBody([{ role: 'user', content: '这张图怎么样' }], [], {}, image) as { contents: Array<{ role: string; parts: Array<Record<string, unknown>> }> }
  assert.deepEqual(body.contents, [{ role: 'user', parts: [{ text: '这张图怎么样' }, { inlineData: { mimeType: image.mimeType, data: image.dataBase64 } }] }])
  const call = { id: 'call-1', type: 'function' as const, function: { name: 'read_field', arguments: '{}' } }
  const toolOnly = geminiToolBody([
    { role: 'user', content: '这张图怎么样' },
    { role: 'assistant', content: '', tool_calls: [call], geminiParts: [{ functionCall: { name: 'read_field', args: {} } }] },
    { role: 'tool', tool_call_id: 'call-1', content: '{"value":"x"}' },
  ], [], {}, image) as { contents: Array<{ role: string; parts: Array<Record<string, unknown>> }> }
  assert.equal(toolOnly.contents[0].parts.length, 2)
  assert.equal(toolOnly.contents.at(-1)!.parts.some(part => 'inlineData' in part), false)
})

test('系统提示只在附图时说明这张图，并要求模型不要声称已改界面', () => {
  const base = { operationId: 'op-1', workItemId: null, page: 'desk', message: '这张图怎么样', targets: [], chapterId: null, selectedCharacters: 0, history: [] }
  const withImage = conversationMessages({ ...base, attachment: image }, [])[0].content ?? ''
  assert.match(withImage, /附了一张图片（image\/webp）/)
  assert.match(withImage, /不要声称你已经改了界面/)
  assert.equal((conversationMessages(base, [])[0].content ?? '').includes('附了一张图片'), false)
})

test('带图失败时补一句图片指引，冲突与非模型错误保持原样', () => {
  const unavailable = new AppError('FEATURE_UNAVAILABLE', '模型接口返回 400。', { recoverable: true })
  const guided = withImageGuidance(unavailable, image) as AppError
  assert.equal(guided.code, 'FEATURE_UNAVAILABLE')
  assert.match(guided.message, /本次消息带了图片/)
  assert.equal(withImageGuidance(unavailable, undefined), unavailable)
  const conflict = new AppError('CONFLICT', '当前作品已变化。', { recoverable: true })
  assert.equal(withImageGuidance(conflict, image), conflict)
  const plain = new Error('boom')
  assert.equal(withImageGuidance(plain, image), plain)
  // 已经提到图片的报错不再重复追加。
  const explicit = new AppError('FEATURE_UNAVAILABLE', '这张图片无法读取。', { recoverable: true })
  assert.equal(withImageGuidance(explicit, image), explicit)
})
