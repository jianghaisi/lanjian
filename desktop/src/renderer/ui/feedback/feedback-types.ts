export type FeedbackTone = 'info' | 'success' | 'warning' | 'error' | 'loading'
export type AlertTone = 'info' | 'success' | 'warning' | 'danger' | 'locked'

export interface FeedbackAction {
  label: string
  onClick: () => void | Promise<void>
}

export interface NotifyInput {
  id?: string
  tone?: FeedbackTone
  title: string
  description?: string
  /** Auto-dismiss timeout in ms. 0 keeps the toast persistent until dismissed or updated. */
  durationMs?: number
  progress?: { completed: number; total: number }
  /** Primary inline action — upgrades the toast into an actionable Snackbar. */
  action?: FeedbackAction
  secondaryAction?: FeedbackAction
  /** If true, writes only into Notification Center history without popping a floating toast. */
  silent?: boolean
}

export interface ToastRecord {
  id: string
  tone: FeedbackTone
  title: string
  description: string
  durationMs: number
  remainingMs: number
  createdAt: number
  updatedAt: number
  read: boolean
  progress?: { completed: number; total: number }
  action?: FeedbackAction
  secondaryAction?: FeedbackAction
}

export interface BannerAction {
  label: string
  primary?: boolean
  disabled?: boolean
  testId?: string
  onClick: () => void | Promise<void>
}

export interface BannerItem {
  id: string
  tone: AlertTone
  title?: string
  message: string
  testId?: string
  dismissible?: boolean
  actions?: BannerAction[]
  onDismiss?: () => void
}
