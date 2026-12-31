import { AsyncLocalStorage } from 'node:async_hooks'
import type { BookTaskSummary } from '../../../../contracts/assistant/book-task-summary'
import { AppError } from '../../../core/errors/app-error'
type Task = { id: string; status: string; chapterId?: number; progress?: { completed: number; total: number; message: string }; rawResult?: string; error?: { message?: string }; proposal?: { volumes?: Array<{ order: number; title: string; summary: string }> } }
const active = new Set(['queued', 'resuming', 'preparing', 'running', 'streaming'])

/** Session projection only. Durable results remain in their owning book. */
export class BookTaskRegistry {
  private readonly entries = new Map<string, { summary: BookTaskSummary; read: () => Promise<Task> }>()
  track(task: Task, book: { id: string; path: string; title: string }, kind: string, read: () => Task | Promise<Task>): void {
    const resume = AsyncLocalStorage.snapshot()
    for (const [key, item] of this.entries) {
      if (item.summary.bookPath === book.path && item.summary.kind === kind && !active.has(item.summary.status)) this.entries.delete(key)
    }
    const summary = { bookId: book.id, bookPath: book.path, bookTitle: book.title, kind, taskId: task.id, status: task.status,
      ...(task.progress ? { progress: task.progress } : kind === '生成卷名候选' ? { progress: { completed: 0, total: 5, message: '正在启动卷名生成任务' } } : {}),
      ...(kind === '生成卷名候选' && task.proposal?.volumes ? { planning: { kind: 'volume-plan' as const, volumes: task.proposal.volumes.map(({ order, title, summary }) => ({ order, title, summary })) } } : {}),
      ...(task.chapterId === undefined ? {} : { chapterId: task.chapterId }) }
    this.entries.set(JSON.stringify([book.path, kind, task.id]), { summary, read: async () => resume(read) })
    if (this.entries.size > 200) {
      for (const [key, item] of this.entries) {
        if (!active.has(item.summary.status) && item.summary.kind !== '生成卷名候选') this.entries.delete(key)
        if (this.entries.size <= 200) break
      }
    }
  }
  async dismissVolumePlan(taskId: string): Promise<boolean> {
    for (const [key, item] of this.entries) {
      if (item.summary.taskId !== taskId || item.summary.kind !== '生成卷名候选') continue
      const task = await item.read()
      if (active.has(task.status)) throw new AppError('CONFLICT', '卷名生成仍在运行，请先等待完成或终止任务。', { recoverable: true })
      this.entries.delete(key)
      return true
    }
    return false
  }
  async list(): Promise<BookTaskSummary[]> {
    const entries = [...this.entries]
    await Promise.all(entries.map(async ([, item]) => {
      try {
        const task = await item.read()
        item.summary.status = task.status
        if (task.progress) item.summary.progress = task.progress
        if (task.rawResult) item.summary.rawResult = task.rawResult
        if (task.error?.message) item.summary.errorMessage = task.error.message
        else delete item.summary.errorMessage
        if (task.rawResult && item.summary.kind === '自动谋篇') item.summary.rawResult = task.rawResult
        if (task.proposal?.volumes && item.summary.kind === '生成卷名候选') item.summary.planning = { kind: 'volume-plan', volumes: task.proposal.volumes.map(({ order, title, summary }) => ({ order, title, summary })) }
      }
      catch (error) {
        item.summary.diagnostic = error instanceof Error ? error.message.slice(0, 1000) : String(error).slice(0, 1000)
      }
    }))
    return entries.filter(([key]) => this.entries.has(key)).map(([, item]) => ({ ...item.summary }))
  }
}
