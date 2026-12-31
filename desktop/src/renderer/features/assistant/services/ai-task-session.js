import { ref } from 'vue'

// Renderer-only tasks: no fabricated server progress or cross-book result ownership.
const entries = ref([])
export function beginAiTask(book, kind, view, message) {
  if (!book?.id || !book?.path) return null
  const task = {
    bookId: book.id, bookPath: book.path, bookTitle: book.title || '当前作品',
    taskId: `local-ai:${crypto.randomUUID()}`, kind, view,
    status: 'running', progress: { completed: 0, total: 1, message }
  }
  entries.value = [task, ...entries.value.filter(item => item.bookPath !== book.path || item.kind !== kind)].slice(0, 30)
  return task.taskId
}
export function updateAiTask(taskId, status, message) {
  const task = entries.value.find(item => item.taskId === taskId)
  if (!task) return
  task.status = status
  task.progress = { completed: status === 'completed' ? 1 : 0, total: 1, message }
  if (status === 'failed') task.errorMessage = message
  else delete task.errorMessage
}
export function aiTaskSummaries() { return entries.value.map(({ view: _view, ...summary }) => ({ ...summary })) }
export function aiTaskView(taskId) { return entries.value.find(item => item.taskId === taskId)?.view }
export function latestAiTask(bookPath, kind) { return entries.value.find(item => item.bookPath === bookPath && item.kind === kind) || null }
export function dismissAiTask(taskId) { entries.value = entries.value.filter(item => item.taskId !== taskId) }

const findSessions = new Map()
export function findAiSession(bookId) {
  if (!findSessions.has(bookId)) findSessions.set(bookId, {
    open: ref(false), query: ref(''), busy: ref(false), hits: ref([]),
    notice: ref(''), error: ref(''), picked: ref([]), generation: ref(0), taskId: ref(null),
    status: ref('idle'), operationId: ref(null)
  })
  return findSessions.get(bookId)
}
