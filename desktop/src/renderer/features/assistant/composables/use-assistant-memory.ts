import { ref, watch, type Ref } from 'vue'
import {
  deleteAssistantConversation,
  emptyAssistantConversationIndex,
  emptyAssistantMemory,
  readAssistantConversationIndex,
  readAssistantMemory,
  validateAssistantMemory,
  writeAssistantConversationIndex,
  writeAssistantMemory,
  type AssistantConversationIndex,
  type AssistantConversationMeta,
  type AssistantMemory,
  type ReadingPosition,
} from '../services/assistant-memory'
import { conversationTitle, normalizeConversationTitle } from '../services/assistant-conversation'
import type { AssistantTurn } from '../services/assistant-presentation'
import type { AuthorQuestionDraft } from '../services/author-question-draft'

export type AssistantMemoryStorage = {
  read(session: string): Promise<AssistantMemory>
  write<K extends keyof AssistantMemory>(session: string, key: K, value: AssistantMemory[K]): Promise<void>
  readIndex?(book: string): Promise<AssistantConversationIndex>
  writeIndex?(book: string, index: AssistantConversationIndex): Promise<void>
  remove?(book: string, conversationId: string): Promise<void>
}
const SESSION_SEPARATOR = '\u0000'
const sessionOf = (book: string, conversationId: string) => `${book}${SESSION_SEPARATOR}${conversationId}`
function splitSession(session: string): [string, string] {
  const index = session.indexOf(SESSION_SEPARATOR)
  return index < 0 ? [session, 'default'] : [session.slice(0, index), session.slice(index + 1)]
}
const defaultStorage: AssistantMemoryStorage = {
  read(session) { const [book, conversationId] = splitSession(session); return readAssistantMemory(book, conversationId) },
  write(session, key, value) { const [book, conversationId] = splitSession(session); return writeAssistantMemory(book, conversationId, key, value) },
  readIndex: readAssistantConversationIndex,
  writeIndex: writeAssistantConversationIndex,
  remove: deleteAssistantConversation,
}

// Chat memory is an author draft, never an adoption receipt or a formal book store.
// Each work item owns several conversations; one conversation is one readable history entry.
export function useAssistantMemory(draft: Ref<string>, turns: Ref<AssistantTurn[]>, storage: AssistantMemoryStorage = defaultStorage) {
  const history = typeof storage.readIndex === 'function' && typeof storage.writeIndex === 'function'
  const conversations = ref<AssistantConversationMeta[]>([]), activeId = ref('')
  const position = ref<ReadingPosition>({ top: 0, atBottom: true }), runId = ref(''), revision = ref(0), loading = ref(false), saveError = ref(''), saving = ref(false), canRetry = ref(true)
  const questionDraft = ref<AuthorQuestionDraft | null>(null)
  const cache = new Map<string, AssistantMemory>(), lanes = new Map<string, Promise<unknown>>()
  const blocked = new Set<string>(), failed = new Map<string, Set<keyof AssistantMemory>>(), versions = new Map<string, number>()
  let book = '', generation = 0, restoring = false, writable = true, pending = 0, indexLane: Promise<unknown> = Promise.resolve()
  const currentSession = () => (history && activeId.value ? sessionOf(book, activeId.value) : book)
  function snapshot(): AssistantMemory { return JSON.parse(JSON.stringify({ draft: draft.value, turns: turns.value, position: position.value, runId: runId.value, questionDraft: questionDraft.value })) }
  function persistIndex() {
    if (!history || !book) return
    const owner = book, data = JSON.parse(JSON.stringify({ activeId: activeId.value, conversations: conversations.value })) as AssistantConversationIndex
    indexLane = indexLane.catch(() => {}).then(() => storage.writeIndex!(owner, data)).catch(() => {
      if (book === owner && !saveError.value) saveError.value = '会话列表保存未完成，已有对话未覆盖；当前文字仍保留，可稍后重试保存。'
    })
  }
  function syncMeta() {
    if (!history || !book || !activeId.value) return
    const index = conversations.value.findIndex(item => item.id === activeId.value)
    if (index < 0) return
    const meta = conversations.value[index]!
    const title = meta.edited ? meta.title : conversationTitle(turns.value, '新对话')
    const turnCount = turns.value.length
    if (title === meta.title && turnCount === meta.turnCount) return
    conversations.value.splice(index, 1, { ...meta, title, turnCount, updatedAt: Date.now() })
    persistIndex()
  }
  function save<K extends keyof AssistantMemory>(key: K) {
    if (!book || restoring) return
    const id = currentSession()
    if (!id) return
    const value: AssistantMemory = { draft: draft.value, turns: turns.value, position: position.value, runId: runId.value, questionDraft: questionDraft.value }
    cache.set(id, value)
    if (!writable) return
    const ticket = JSON.stringify([id, key]), version = (versions.get(ticket) ?? 0) + 1
    versions.set(ticket, version)
    try { key === 'turns' ? validateAssistantMemory(value) : validateAssistantMemory({ ...emptyAssistantMemory(), [key]: value[key] }) } catch (e) { if (!failed.has(id)) failed.set(id, new Set()); failed.get(id)!.add(key); saveError.value = String((e as Error).message); return }
    const data = JSON.parse(JSON.stringify(value[key])) as AssistantMemory[K]
    pending++
    saving.value = true
    const operation = (lanes.get(id) ?? Promise.resolve()).catch(() => {}).then(() => storage.write(id, key, data))
    lanes.set(id, operation)
    void operation.then(() => {
      if (versions.get(ticket) !== version) return
      failed.get(id)?.delete(key)
      if (currentSession() === id && !failed.get(id)?.size) saveError.value = ''
    }, () => {
      if (versions.get(ticket) !== version) return
      if (!failed.has(id)) failed.set(id, new Set())
      failed.get(id)!.add(key)
      if (currentSession() === id) saveError.value = '会话保存未完成，当前文字仍保留。请复制备份或重试保存。'
    }).finally(() => { pending--; saving.value = pending > 0 })
  }
  watch(draft, () => save('draft'), { flush: 'sync' })
  watch(turns, () => { save('turns'); syncMeta() }, { deep: true, flush: 'post' })
  watch(position, () => save('position'), { deep: true })
  watch(runId, () => save('runId'), { flush: 'sync' })
  watch(questionDraft, () => save('questionDraft'), { deep: true, flush: 'sync' })

  function resetState(reset: () => void) {
    reset(); position.value = { top: 0, atBottom: true }; runId.value = ''; questionDraft.value = null
  }
  async function loadSession(id: string, reset: () => void, epoch: number): Promise<boolean> {
    activeId.value = id
    const session = currentSession()
    writable = !blocked.has(session) && !blocked.has(book)
    canRetry.value = writable
    saveError.value = failed.get(session)?.size ? '上次会话保存未完成，文字已恢复到窗口，请重试保存。' : ''
    resetState(reset)
    try {
      await lanes.get(session)?.catch(() => {})
      const value = cache.get(session) ?? await storage.read(session)
      if (epoch !== generation) return false
      draft.value = value.draft; turns.value = value.turns; position.value = value.position; runId.value = value.runId; questionDraft.value = value.questionDraft ?? null
    } catch {
      if (epoch !== generation) return false
      writable = false; canRetry.value = false; blocked.add(session)
      saveError.value = '会话记录暂时无法读取，已有记录未覆盖。当前输入可保留在本窗口，请稍后重新打开作品重试。'
    } finally {
      if (epoch === generation) { restoring = false; loading.value = false; revision.value++; if (!writable) saveError.value = '会话记录读取失败，已有记录未覆盖；当前输入仅保留在窗口，请先复制备份，再重启后读取。' }
    }
    return epoch === generation
  }
  function keepCurrent() {
    if (book && !restoring) { const session = currentSession(); if (session) { cache.set(session, snapshot()); save('turns') } }
  }
  async function activate(id: string, reset: () => void): Promise<boolean> {
    const epoch = ++generation
    restoring = true
    loading.value = true
    const restored = await loadSession(id, reset, epoch)
    if (restored) persistIndex()
    return restored
  }
  async function open(id: string | null, reset: () => void) {
    keepCurrent()
    const epoch = ++generation
    restoring = true
    loading.value = true
    book = id ?? ''
    activeId.value = ''
    conversations.value = []
    writable = !blocked.has(book)
    canRetry.value = writable
    saveError.value = failed.get(book)?.size ? '上次会话保存未完成，文字已恢复到窗口，请重试保存。' : ''
    resetState(reset)
    if (!id) {
      restoring = false
      loading.value = false
      revision.value++
      return true
    }
    if (!history) return loadSession('default', reset, epoch)
    let index: AssistantConversationIndex = emptyAssistantConversationIndex()
    try {
      index = await storage.readIndex!(id)
    } catch {
      if (epoch !== generation) return false
      writable = false; canRetry.value = false; blocked.add(book)
      restoring = false; loading.value = false; revision.value++
      saveError.value = '会话记录暂时无法读取，已有记录未覆盖。当前输入可保留在本窗口，请稍后重新打开作品重试。'
      return true
    }
    if (epoch !== generation) return false
    conversations.value = index.conversations
    let target = index.conversations.find(item => item.id === index.activeId) ?? index.conversations[0]
    if (!target) {
      // A fresh work item starts with one empty conversation, so the first message has a home.
      target = { id: crypto.randomUUID(), title: '新对话', createdAt: Date.now(), updatedAt: Date.now(), turnCount: 0, edited: false }
      conversations.value = [target]
    }
    const restored = await loadSession(target.id, reset, epoch)
    if (restored) persistIndex()
    return restored
  }
  let opening: Promise<boolean> = Promise.resolve(true)
  function openBook(id: string | null, reset: () => void) { opening = open(id, reset); return opening }
  async function switchTo(id: string, reset: () => void): Promise<boolean> {
    if (!history || !book) return false
    if (id === activeId.value) return true
    if (!conversations.value.some(item => item.id === id)) return false
    keepCurrent()
    return activate(id, reset)
  }
  async function createConversation(reset: () => void): Promise<string | null> {
    if (!history || !book) return null
    keepCurrent()
    const meta: AssistantConversationMeta = { id: crypto.randomUUID(), title: '新对话', createdAt: Date.now(), updatedAt: Date.now(), turnCount: 0, edited: false }
    conversations.value = [meta, ...conversations.value]
    generation++
    restoring = true
    loading.value = true
    activeId.value = meta.id
    const session = currentSession()
    writable = !blocked.has(session) && !blocked.has(book)
    canRetry.value = writable
    saveError.value = ''
    cache.set(session, emptyAssistantMemory())
    resetState(reset)
    restoring = false
    loading.value = false
    revision.value++
    persistIndex()
    return meta.id
  }
  async function removeConversation(id: string, reset: () => void): Promise<boolean> {
    if (!history || !book) return false
    if (!conversations.value.some(item => item.id === id)) return false
    const owner = book, session = sessionOf(owner, id), current = id === activeId.value
    conversations.value = conversations.value.filter(item => item.id !== id)
    cache.delete(session); blocked.delete(session); failed.delete(session)
    void storage.remove?.(owner, id).catch(() => { if (book === owner) saveError.value = '对话记录删除未完成，历史中可能仍保留这条对话。' })
    if (!current) { persistIndex(); return true }
    // The removed conversation must not be written back while another one opens.
    generation++
    restoring = true
    if (conversations.value.length) return activate(conversations.value[0]!.id, reset)
    const created = await createConversation(reset)
    return Boolean(created)
  }
  function renameConversation(id: string, value: string): boolean {
    if (!history || !book) return false
    const title = normalizeConversationTitle(value), index = conversations.value.findIndex(item => item.id === id)
    if (!title || index < 0) return false
    conversations.value.splice(index, 1, { ...conversations.value[index]!, title, edited: true })
    persistIndex()
    return true
  }
  function retry() { for (const key of ['draft', 'turns', 'position', 'runId', 'questionDraft'] as const) save(key) }
  return { open: openBook, ready: () => opening, position, runId, questionDraft, revision, loading, saving, saveError, canRetry, retry, conversations, activeId, switchTo, createConversation, removeConversation, renameConversation }
}
