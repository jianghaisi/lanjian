export type BookTaskSummary = {
  bookId: string
  bookPath: string
  bookTitle: string
  taskId: string
  kind: string
  status: string
  errorMessage?: string
  chapterId?: number
  progress?: { completed: number; total: number; message: string }
  planning?: { kind: 'volume-plan'; volumes: Array<{ order: number; title: string; summary: string }> }
  rawResult?: string
  diagnostic?: string
}
