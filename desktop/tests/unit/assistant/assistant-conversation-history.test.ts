import assert from 'node:assert/strict'
import test from 'node:test'
import { effectScope, nextTick, ref } from 'vue'
import { conversationDate, conversationTitle, matchesConversation, normalizeConversationTitle } from '../../../src/renderer/features/assistant/services/assistant-conversation'
import { emptyAssistantConversationIndex, emptyAssistantMemory, validateAssistantConversationIndex, type AssistantConversationIndex, type AssistantMemory } from '../../../src/renderer/features/assistant/services/assistant-memory'
import { useAssistantMemory, type AssistantMemoryStorage } from '../../../src/renderer/features/assistant/composables/use-assistant-memory'

const now = 1_760_000_000_000
const meta = (id: string, title: string, extra: Partial<{ edited: boolean; turnCount: number }> = {}) => ({ id, title, createdAt: now, updatedAt: now, turnCount: extra.turnCount ?? 1, edited: extra.edited ?? false })

test('conversation titles come from the author request and stay short', () => {
  assert.equal(conversationTitle([]), '新对话')
  assert.equal(conversationTitle([{ role: 'assistant', content: '先说说目标' }]), '新对话')
  assert.equal(conversationTitle([{ role: 'user', content: '  推敲\n设想  ' }]), '推敲 设想')
  assert.equal(conversationTitle([{ role: 'user', content: '结合本章大纲和已有正文，帮我续写接下来的情节' }]), '结合本章大纲和已有正文，帮我续写接下…')
  assert.equal(normalizeConversationTitle('  换行\n标题  '), '换行 标题')
  assert.equal(normalizeConversationTitle('字'.repeat(60)).length, 40)
  assert.ok(matchesConversation('', meta('a', '推敲设想')))
  assert.ok(matchesConversation(' 推敲 ', meta('a', '推敲设想')))
  assert.equal(matchesConversation('续写', meta('a', '推敲设想')), false)
  const today = new Date(2026, 4, 6, 9, 5).getTime()
  assert.equal(conversationDate(today, today), '今天 09:05')
  assert.equal(conversationDate(new Date(2026, 4, 5, 21, 30).getTime(), today), '昨天 21:30')
  assert.equal(conversationDate(new Date(2026, 3, 18, 7, 4).getTime(), today), '4月18日 07:04')
  assert.equal(conversationDate(0), '时间未知')
})

test('a conversation index rejects duplicate ids, the reserved index key and unknown fields', () => {
  const valid: AssistantConversationIndex = { activeId: 'a', conversations: [meta('a', '推敲设想'), meta('b', '续写')] }
  assert.deepEqual(validateAssistantConversationIndex(structuredClone(valid)), valid)
  assert.doesNotThrow(() => validateAssistantConversationIndex(emptyAssistantConversationIndex()))
  assert.throws(() => validateAssistantConversationIndex({ activeId: 'a', conversations: [meta('a', '一'), meta('a', '二')] } as AssistantConversationIndex), /未覆盖/)
  assert.throws(() => validateAssistantConversationIndex({ activeId: 'a', conversations: [meta('index', '一')] } as AssistantConversationIndex), /未覆盖/)
  assert.throws(() => validateAssistantConversationIndex({ activeId: 'missing', conversations: [meta('a', '一')] } as AssistantConversationIndex), /未覆盖/)
  assert.throws(() => validateAssistantConversationIndex({ activeId: 'a', conversations: [{ ...meta('a', '一'), extra: 1 }] } as unknown as AssistantConversationIndex), /未覆盖/)
  assert.throws(() => validateAssistantConversationIndex({ activeId: 'a', conversations: [meta('a', '一')], extra: 1 } as unknown as AssistantConversationIndex), /未覆盖/)
  assert.throws(() => validateAssistantConversationIndex({ activeId: 'a', conversations: [{ ...meta('a', '一'), turnCount: -1 }] } as AssistantConversationIndex), /未覆盖/)
})

type Fixture = ReturnType<typeof storageFixture>
function storageFixture(seed: AssistantConversationIndex, records: Map<string, AssistantMemory>) {
  const indexes = new Map<string, AssistantConversationIndex>([['book', structuredClone(seed)]])
  const storage: AssistantMemoryStorage = {
    async read(session) {
      const [book, id] = session.split('\u0000')
      return structuredClone(records.get(`${book}/${id}`) ?? emptyAssistantMemory())
    },
    async write(session, key, value) {
      const [book, id] = session.split('\u0000')
      const current = records.get(`${book}/${id}`) ?? emptyAssistantMemory()
      records.set(`${book}/${id}`, { ...current, [key]: structuredClone(value) })
    },
    async readIndex(book) { return structuredClone(indexes.get(book) ?? emptyAssistantConversationIndex()) },
    async writeIndex(book, index) { indexes.set(book, structuredClone(index)) },
    async remove(book, id) { records.delete(`${book}/${id}`) },
  }
  return { storage, indexes, records }
}
function recordsFixture(): Map<string, AssistantMemory> {
  return new Map<string, AssistantMemory>([
    ['book/a', { ...emptyAssistantMemory(), draft: 'A 草稿', turns: [{ role: 'user', content: 'A 要求' }] }],
    ['book/b', { ...emptyAssistantMemory(), draft: 'B 草稿', turns: [{ role: 'user', content: 'B 要求' }] }],
  ])
}
const seedIndex = (): AssistantConversationIndex => ({ activeId: 'b', conversations: [meta('a', '推敲设想'), meta('b', '续写第二章', { edited: true })] })
const settle = async () => { await nextTick(); await new Promise(done => setTimeout(done, 0)) }

test('history opens the active conversation, then creates, switches, renames and removes without merging', async () => {
  const scope = effectScope(), draft = ref(''), turns = ref<AssistantMemory['turns']>([])
  const fixture: Fixture = storageFixture(seedIndex(), recordsFixture())
  const memory = scope.run(() => useAssistantMemory(draft, turns, fixture.storage))!
  const reset = () => { draft.value = ''; turns.value = [] }
  try {
    await memory.open('book', reset)
    assert.equal(memory.activeId.value, 'b')
    assert.equal(draft.value, 'B 草稿')
    assert.deepEqual(memory.conversations.value.map(item => item.id), ['a', 'b'])

    assert.equal(await memory.switchTo('a', reset), true)
    assert.equal(memory.activeId.value, 'a')
    assert.equal(draft.value, 'A 草稿')
    assert.equal(turns.value[0]?.content, 'A 要求')
    assert.equal(memory.conversations.value.length, 2)

    const created = await memory.createConversation(reset)
    assert.ok(created)
    assert.equal(memory.activeId.value, created)
    assert.equal(draft.value, '')
    assert.equal(turns.value.length, 0)
    assert.deepEqual(memory.conversations.value.map(item => item.id), [created, 'a', 'b'])
    await settle()
    assert.equal(fixture.indexes.get('book')?.activeId, created)

    assert.equal(memory.renameConversation(created!, '  新标题  '), true)
    assert.equal(memory.conversations.value[0]?.title, '新标题')
    assert.equal(memory.conversations.value[0]?.edited, true)
    assert.equal(memory.renameConversation(created!, '   '), false)

    assert.equal(await memory.removeConversation(created!, reset), true)
    assert.equal(memory.conversations.value.length, 2)
    assert.equal(memory.activeId.value, 'a')
    assert.equal(draft.value, 'A 草稿')
    assert.equal(fixture.records.has(`book/${created}`), false)
  } finally { scope.stop() }
})

test('an automatic title follows the first request until the author renames the conversation', async () => {
  const scope = effectScope(), draft = ref(''), turns = ref<AssistantMemory['turns']>([])
  const fixture = storageFixture({ activeId: 'a', conversations: [meta('a', '新对话', { turnCount: 0 })] }, new Map())
  const memory = scope.run(() => useAssistantMemory(draft, turns, fixture.storage))!
  const reset = () => { draft.value = ''; turns.value = [] }
  try {
    await memory.open('book', reset)
    assert.equal(memory.conversations.value[0]?.title, '新对话')
    turns.value.push({ role: 'user', content: '结合本章大纲和已有正文，帮我续写接下来的情节' })
    await settle()
    assert.equal(memory.conversations.value[0]?.title, '结合本章大纲和已有正文，帮我续写接下…')
    assert.equal(memory.conversations.value[0]?.turnCount, 1)

    memory.renameConversation('a', '续写第二章')
    turns.value.push({ role: 'assistant', content: '好的' })
    await settle()
    assert.equal(memory.conversations.value[0]?.title, '续写第二章')
    assert.equal(memory.conversations.value[0]?.turnCount, 2)
  } finally { scope.stop() }
})

test('an unreadable conversation keeps its record and never blocks the remaining history', async () => {
  const scope = effectScope(), draft = ref(''), turns = ref<AssistantMemory['turns']>([])
  const fixture = storageFixture(seedIndex(), recordsFixture())
  const read = fixture.storage.read.bind(fixture.storage)
  let broken = true
  fixture.storage.read = async session => { if (broken && session.endsWith('\u0000b')) throw new Error('corrupt'); return read(session) }
  const memory = scope.run(() => useAssistantMemory(draft, turns, fixture.storage))!
  const reset = () => { draft.value = ''; turns.value = [] }
  try {
    await memory.open('book', reset)
    assert.match(memory.saveError.value, /未覆盖/)
    assert.equal(fixture.records.get('book/b')?.draft, 'B 草稿')
    broken = false
    assert.equal(await memory.switchTo('a', reset), true)
    assert.equal(draft.value, 'A 草稿')
    assert.equal(memory.saveError.value, '')
  } finally { scope.stop() }
})
