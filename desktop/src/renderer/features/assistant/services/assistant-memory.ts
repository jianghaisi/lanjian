import type { AssistantTurn } from './assistant-presentation'
import { conversationTitle } from './assistant-conversation'
import { decodeAuthorQuestionDraft, type AuthorQuestionDraft } from './author-question-draft'
export type ReadingPosition = { top: number; atBottom: boolean }
export type AssistantMemory = { draft: string; turns: AssistantTurn[]; position: ReadingPosition; runId: string; questionDraft: AuthorQuestionDraft | null }
export type AssistantConversationMeta = { id: string; title: string; createdAt: number; updatedAt: number; turnCount: number; edited: boolean }
export type AssistantConversationIndex = { activeId: string; conversations: AssistantConversationMeta[] }
export const assistantMemoryFields = ['draft', 'turns', 'position', 'runId', 'questionDraft'] as const
export const emptyAssistantMemory = (): AssistantMemory => ({ draft: '', turns: [], position: { top: 0, atBottom: true }, runId: '', questionDraft: null })
export const emptyAssistantConversationIndex = (): AssistantConversationIndex => ({ activeId: '', conversations: [] })
const DATABASE = 'lanjian-assistant-reading', STORE = 'conversation', INDEX_KEY = 'index', LEGACY_CONVERSATION = 'legacy'
const conversationIdPattern = /^[\w.:-]{1,64}$/
let database: Promise<IDBDatabase> | undefined
function db(): Promise<IDBDatabase> {
  return database ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE)
    request.onsuccess = () => { request.result.onversionchange = () => { request.result.close(); database = undefined }; resolve(request.result) }
    request.onerror = () => { database = undefined; reject(request.error) }
    request.onblocked = () => reject(new Error('会话存储正被另一个窗口占用。'))
  })
}
export function validateAssistantMemory(value: AssistantMemory): AssistantMemory {
  try { decodeAuthorQuestionDraft(value.questionDraft) } catch { throw new Error('回答草稿格式异常或超过容量，已有记录未覆盖，请先复制保存当前内容。') }
  if (typeof value.draft !== 'string' || value.draft.length > 10000 || typeof value.runId !== 'string' || value.runId.length > 200 || !Number.isFinite(value.position?.top) || value.position.top < 0 || typeof value.position.atBottom !== 'boolean' || Object.keys(value.position).some(key=>!['top','atBottom'].includes(key)) || !Array.isArray(value.turns) || value.turns.length > 2000 || value.turns.some(t => !t || Object.keys(t).some(key=>!['role','content','tools','runId','incomplete','answerSubmissionId'].includes(key)) || !['user', 'assistant'].includes(t.role) || typeof t.content !== 'string' || t.content.length > 50000 || t.tools !== undefined && (!Array.isArray(t.tools) || t.tools.length>24 || t.tools.some(step => typeof step !== 'string'||step.length>240)) || t.runId !== undefined && (typeof t.runId !== 'string'||t.runId.length>200) || t.incomplete !== undefined && typeof t.incomplete !== 'boolean' || t.answerSubmissionId !== undefined && (t.role !== 'user' || !t.runId || typeof t.answerSubmissionId !== 'string' || !/^[\w.:-]{1,200}$/.test(t.answerSubmissionId) || ['__proto__','prototype','constructor'].includes(t.answerSubmissionId))) || value.turns.reduce((n, t) => n + t.content.length, 0) > 5000000) throw new Error('会话记录超过容量或格式异常；已有记录未覆盖，请先复制保存当前内容。')
  return value
}
export function validateAssistantConversationIndex(value: AssistantConversationIndex): AssistantConversationIndex {
  const fail = (): never => { throw new Error('会话列表格式异常；已有对话未覆盖，请先复制保存当前内容。') }
  if (!value || typeof value !== 'object') fail()
  const record = value as unknown as Record<string, unknown>
  const activeId = record.activeId
  if (typeof activeId !== 'string' || activeId.length > 64 || Object.keys(record).some(key => !['activeId', 'conversations'].includes(key))) fail()
  const list = record.conversations
  if (!Array.isArray(list) || list.length > 200) fail()
  const ids = new Set<string>(), conversations: AssistantConversationMeta[] = []
  for (const item of list as unknown[]) {
    if (!item || typeof item !== 'object') fail()
    const meta = item as Record<string, unknown>
    if (Object.keys(meta).some(key => !['id', 'title', 'createdAt', 'updatedAt', 'turnCount', 'edited'].includes(key))) fail()
    const id = meta.id, title = meta.title, createdAt = meta.createdAt, updatedAt = meta.updatedAt, turnCount = meta.turnCount, edited = meta.edited
    if (typeof id !== 'string' || !conversationIdPattern.test(id) || id === INDEX_KEY || ids.has(id)) fail()
    if (typeof title !== 'string' || title.length > 80 || typeof edited !== 'boolean') fail()
    if (typeof createdAt !== 'number' || typeof updatedAt !== 'number' || !Number.isFinite(createdAt) || !Number.isFinite(updatedAt) || createdAt < 0 || updatedAt < 0) fail()
    if (typeof turnCount !== 'number' || !Number.isFinite(turnCount) || turnCount < 0 || turnCount > 2000) fail()
    ids.add(id as string)
    conversations.push({ id: id as string, title: title as string, createdAt: createdAt as number, updatedAt: updatedAt as number, turnCount: turnCount as number, edited: edited as boolean })
  }
  if (typeof activeId !== 'string' || (activeId && !ids.has(activeId))) fail()
  return { activeId: activeId as string, conversations }
}
function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(transaction.error)
    transaction.onabort = () => reject(transaction.error)
  })
}
async function readIndexRecord(book: string): Promise<unknown> {
  const database = await db(), transaction = database.transaction(STORE, 'readonly'), request = transaction.objectStore(STORE).get([book, INDEX_KEY])
  return new Promise((resolve, reject) => {
    let value: unknown
    request.onsuccess = () => { value = request.result }
    void transactionDone(transaction).then(() => resolve(value), reject)
  })
}
async function readLegacyMemory(book: string): Promise<AssistantMemory | null> {
  const database = await db(), transaction = database.transaction(STORE, 'readonly'), store = transaction.objectStore(STORE)
  const value = emptyAssistantMemory()
  let found = false
  for (const key of assistantMemoryFields) {
    const request = store.get([book, key])
    request.onsuccess = () => { if (request.result !== undefined) { found = true; (value as unknown as Record<string, unknown>)[key] = request.result } }
  }
  await transactionDone(transaction)
  if (!found) return null
  return validateAssistantMemory(value)
}
export async function readAssistantConversationIndex(book: string): Promise<AssistantConversationIndex> {
  const stored = await readIndexRecord(book)
  if (stored !== undefined) return validateAssistantConversationIndex(stored as AssistantConversationIndex)
  // Records written before conversations existed become one readable history entry.
  const legacy = await readLegacyMemory(book)
  if (!legacy) return emptyAssistantConversationIndex()
  const database = await db(), transaction = database.transaction(STORE, 'readwrite'), store = transaction.objectStore(STORE)
  for (const key of assistantMemoryFields) store.put(JSON.parse(JSON.stringify(legacy[key])), [book, LEGACY_CONVERSATION, key])
  await transactionDone(transaction)
  const now = Date.now()
  const index: AssistantConversationIndex = { activeId: LEGACY_CONVERSATION, conversations: [{ id: LEGACY_CONVERSATION, title: conversationTitle(legacy.turns), createdAt: now, updatedAt: now, turnCount: legacy.turns.length, edited: false }] }
  await writeAssistantConversationIndex(book, index)
  return index
}
export async function writeAssistantConversationIndex(book: string, index: AssistantConversationIndex): Promise<void> {
  const value = validateAssistantConversationIndex(JSON.parse(JSON.stringify(index)))
  const database = await db(), transaction = database.transaction(STORE, 'readwrite')
  transaction.objectStore(STORE).put(value, [book, INDEX_KEY])
  await transactionDone(transaction)
}
export async function readAssistantMemory(book: string, conversationId: string): Promise<AssistantMemory> {
  const database = await db(), transaction = database.transaction(STORE, 'readonly'), store = transaction.objectStore(STORE)
  const value = emptyAssistantMemory()
  for (const key of assistantMemoryFields) {
    const request = store.get([book, conversationId, key])
    request.onsuccess = () => { if (request.result !== undefined) (value as unknown as Record<string, unknown>)[key] = request.result }
  }
  await transactionDone(transaction)
  return validateAssistantMemory(value)
}
export async function writeAssistantMemory<K extends keyof AssistantMemory>(book: string, conversationId: string, key: K, value: AssistantMemory[K]): Promise<void> {
  const database = await db(), transaction = database.transaction(STORE, 'readwrite')
  transaction.objectStore(STORE).put(value, [book, conversationId, key])
  await transactionDone(transaction)
}
export async function deleteAssistantConversation(book: string, conversationId: string): Promise<void> {
  const database = await db(), transaction = database.transaction(STORE, 'readwrite'), store = transaction.objectStore(STORE)
  for (const key of assistantMemoryFields) store.delete([book, conversationId, key])
  await transactionDone(transaction)
}
