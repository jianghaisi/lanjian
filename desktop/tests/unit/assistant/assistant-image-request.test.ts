import assert from 'node:assert/strict'
import test from 'node:test'
import { createRenderer } from 'vue'
import { useFieldAssistant } from '../../../src/renderer/features/assistant/composables/use-field-assistant'
import { updateFieldScope } from '../../../src/renderer/features/assistant/services/assistant-field-registry'
import type { FieldAssistantApi } from '../../../src/contracts/assistant/field-assistant-contracts'
import type { AssistantConversationRequest, AssistantConversationResult, AssistantImageInput } from '../../../src/contracts/assistant/assistant-conversation-contracts'

const image: AssistantImageInput = { mimeType: 'image/webp', dataBase64: 'UklGRgAAAABXRUJQ', name: '桌面截图.webp' }

function mount(api: FieldAssistantApi, attachment?: () => AssistantImageInput | undefined, navigate?: (id: string) => Promise<void>) {
  const renderer = createRenderer({ createComment: () => ({}), insert() {}, remove() {}, parentNode: () => null, nextSibling: () => null } as never)
  let assistant!: ReturnType<typeof useFieldAssistant>
  const app = renderer.createApp({
    setup() {
      assistant = useFieldAssistant(api, {
        page: () => 'desk', chapterId: () => null, selectedCharacters: () => 0, proseSnapshot: () => '', requiresPreview: () => false,
        ...(attachment ? { attachment } : {}), ...(navigate ? { navigate } : {}), async prose() { throw new Error('not prose') },
      })
      return () => null
    },
  })
  app.mount({} as never)
  return { assistant, app }
}

test('附图随助笔请求一起发出，导航刷新后仍然带着它', async () => {
  updateFieldScope('book-image', 'desk', '正文')
  const sent: AssistantConversationRequest[] = []
  let calls = 0
  const api = {
    async conversation(input: AssistantConversationRequest): Promise<AssistantConversationResult> {
      sent.push(input); calls += 1
      return calls === 1 ? { kind: 'navigate', workspaceId: 'profile', message: '定位作品定义', tools: ['定位作品定义'] } : { kind: 'message', message: '已读取目标', tools: [] }
    },
    async recent() { return [] }, async cancelConversation() { return true },
  } as unknown as FieldAssistantApi
  const { assistant, app } = mount(api, () => image, async id => { updateFieldScope('book-image', id, '作品定义') })
  try {
    await assistant.memory.ready()
    assistant.instruction.value = '这张图片画的是什么？'
    await assistant.send()
    assert.equal(sent.length, 2)
    // 第一次请求、以及导航后重建的请求都必须带着同一张图，否则模型只在第一轮看得到。
    assert.deepEqual(sent[0].attachment, image)
    assert.deepEqual(sent[1].attachment, image)
    assert.equal(sent[1].message, '这张图片画的是什么？')
  } finally { app.unmount() }
})

test('没有附图时请求里不出现 attachment 字段', async () => {
  updateFieldScope('book-plain', 'desk', '正文')
  const sent: AssistantConversationRequest[] = []
  const api = {
    async conversation(input: AssistantConversationRequest): Promise<AssistantConversationResult> { sent.push(input); return { kind: 'message', message: '好', tools: [] } },
    async recent() { return [] }, async cancelConversation() { return true },
  } as unknown as FieldAssistantApi
  const { assistant, app } = mount(api, () => undefined)
  try {
    await assistant.memory.ready()
    assistant.instruction.value = '写一段开头'
    await assistant.send()
    assert.equal(sent.length, 1)
    assert.equal('attachment' in sent[0], false)
  } finally { app.unmount() }
})

test('发送核对列出随消息发送的图片，不会把 base64 倒出来', async () => {
  updateFieldScope('book-review', 'desk', '正文')
  const api = {
    async preview() { throw new Error('没有目标时不该调用预览') },
    async recent() { return [] }, async cancelConversation() { return true },
  } as unknown as FieldAssistantApi
  const { assistant, app } = mount(api, () => image)
  try {
    await assistant.memory.ready()
    assistant.instruction.value = '这张图片画的是什么？'
    await assistant.previewContext()
    const review = JSON.parse(assistant.reviewText.value) as { attachment?: { name: string; mimeType: string; kilobytes: number } }
    assert.deepEqual(review.attachment, { name: image.name, mimeType: image.mimeType, kilobytes: 1 })
    assert.equal(assistant.reviewText.value.includes(image.dataBase64), false)
  } finally { app.unmount() }
})
