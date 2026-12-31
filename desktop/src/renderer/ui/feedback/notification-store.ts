import { computed, reactive, ref } from 'vue'
import type { FeedbackAction, FeedbackTone, NotifyInput, ToastRecord } from './feedback-types'

const MAX_VISIBLE_TOASTS = 4
const MAX_HISTORY_ITEMS = 50
const DND_STORAGE_KEY = 'lanjian.notifications.dnd'

function readPersistedDnd(): boolean {
  try {
    if (typeof localStorage !== 'undefined') {
      return localStorage.getItem(DND_STORAGE_KEY) === '1'
    }
  } catch {
    // Ignore storage unavailability in sandboxed/test environments
  }
  return false
}

function writePersistedDnd(enabled: boolean): void {
  try {
    if (typeof localStorage !== 'undefined') {
      if (enabled) localStorage.setItem(DND_STORAGE_KEY, '1')
      else localStorage.removeItem(DND_STORAGE_KEY)
    }
  } catch {
    // Ignore storage unavailability
  }
}

export function defaultDurationForToast(input: { tone: FeedbackTone; hasAction: boolean; explicit?: number }): number {
  if (typeof input.explicit === 'number' && Number.isFinite(input.explicit)) {
    return Math.max(0, input.explicit)
  }
  if (input.tone === 'loading') return 0
  if (input.tone === 'error') return 6000
  if (input.hasAction) return 5500
  if (input.tone === 'warning') return 4800
  return 3400
}

export function createNotificationStore() {
  let seq = 0
  const visible = reactive<ToastRecord[]>([])
  const queue = reactive<ToastRecord[]>([])
  const history = reactive<ToastRecord[]>([])
  const centerOpen = ref(false)
  const doNotDisturb = ref(readPersistedDnd())
  const paused = ref(false)

  const timers = new Map<string, { handle: ReturnType<typeof setTimeout>; startedAt: number }>()

  function clearTimer(id: string) {
    const entry = timers.get(id)
    if (entry) {
      globalThis.clearTimeout(entry.handle)
      timers.delete(id)
    }
  }

  function scheduleTimer(item: ToastRecord) {
    clearTimer(item.id)
    if (paused.value || item.durationMs <= 0 || item.remainingMs <= 0) return
    const startedAt = Date.now()
    const handle = globalThis.setTimeout(() => {
      timers.delete(item.id)
      dismiss(item.id)
    }, item.remainingMs)
    timers.set(item.id, { handle, startedAt })
  }

  function upsertHistory(record: ToastRecord) {
    const idx = history.findIndex(item => item.id === record.id)
    if (idx >= 0) {
      history[idx] = { ...record }
    } else {
      history.unshift({ ...record })
      if (history.length > MAX_HISTORY_ITEMS) {
        history.splice(MAX_HISTORY_ITEMS)
      }
    }
  }

  function drainQueue() {
    while (visible.length < MAX_VISIBLE_TOASTS && queue.length > 0) {
      const next = queue.shift()!
      visible.push(next)
      scheduleTimer(next)
    }
  }

  function notify(raw: string | NotifyInput): string {
    const input: NotifyInput = typeof raw === 'string' ? { title: raw } : raw
    const title = String(input.title || '').trim()
    if (!title) return ''

    const tone: FeedbackTone = input.tone ?? 'info'
    const id = input.id || `toast-${++seq}-${Date.now()}`
    const durationMs = defaultDurationForToast({
      tone,
      hasAction: Boolean(input.action || input.secondaryAction),
      explicit: input.durationMs
    })
    const now = Date.now()

    const existingVisible = visible.find(item => item.id === id)
    const existingQueued = !existingVisible ? queue.find(item => item.id === id) : undefined
    const target = existingVisible ?? existingQueued

    if (target) {
      target.tone = tone
      target.title = title
      target.description = input.description ?? ''
      target.durationMs = durationMs
      target.remainingMs = durationMs
      target.updatedAt = now
      target.progress = input.progress
      target.action = input.action
      target.secondaryAction = input.secondaryAction
      target.read = centerOpen.value
      upsertHistory(target)
      if (existingVisible) scheduleTimer(target)
      return id
    }

    const suppressFloating = Boolean(input.silent) || (doNotDisturb.value && tone !== 'error')
    const record: ToastRecord = {
      id,
      tone,
      title,
      description: input.description ?? '',
      durationMs,
      remainingMs: durationMs,
      createdAt: now,
      updatedAt: now,
      read: centerOpen.value,
      progress: input.progress,
      action: input.action,
      secondaryAction: input.secondaryAction
    }

    upsertHistory(record)

    if (!suppressFloating) {
      if (visible.length < MAX_VISIBLE_TOASTS) {
        visible.push(record)
        scheduleTimer(record)
      } else {
        queue.push(record)
      }
    }

    return id
  }

  function snackbar(
    title: string,
    action: FeedbackAction,
    options?: Omit<NotifyInput, 'title' | 'action'>
  ): string {
    return notify({
      ...options,
      title,
      action
    })
  }

  function dismiss(id: string) {
    clearTimer(id)
    const vIdx = visible.findIndex(item => item.id === id)
    if (vIdx >= 0) visible.splice(vIdx, 1)
    const qIdx = queue.findIndex(item => item.id === id)
    if (qIdx >= 0) queue.splice(qIdx, 1)
    drainQueue()
  }

  function dismissAllToasts() {
    for (const item of visible) clearTimer(item.id)
    visible.splice(0, visible.length)
    queue.splice(0, queue.length)
  }

  async function triggerAction(item: ToastRecord, which: 'primary' | 'secondary' = 'primary') {
    const target = which === 'primary' ? item.action : item.secondaryAction
    dismiss(item.id)
    if (target) await target.onClick()
  }

  function pauseTimers() {
    if (paused.value) return
    paused.value = true
    const now = Date.now()
    for (const item of visible) {
      const active = timers.get(item.id)
      if (active) {
        const elapsed = Math.max(0, now - active.startedAt)
        item.remainingMs = Math.max(400, item.remainingMs - elapsed)
        clearTimer(item.id)
      }
    }
  }

  function resumeTimers() {
    if (!paused.value) return
    paused.value = false
    for (const item of visible) {
      scheduleTimer(item)
    }
  }

  function markAllRead() {
    for (const item of history) item.read = true
  }

  function toggleCenter(open?: boolean) {
    const next = typeof open === 'boolean' ? open : !centerOpen.value
    centerOpen.value = next
    if (next) markAllRead()
  }

  function removeHistoryItem(id: string) {
    dismiss(id)
    const idx = history.findIndex(item => item.id === id)
    if (idx >= 0) history.splice(idx, 1)
  }

  function clearHistory() {
    dismissAllToasts()
    history.splice(0, history.length)
  }

  function setDoNotDisturb(enabled: boolean) {
    doNotDisturb.value = Boolean(enabled)
    writePersistedDnd(doNotDisturb.value)
    if (doNotDisturb.value) {
      // Keep only critical error toasts on screen when entering DND
      for (const item of [...visible]) {
        if (item.tone !== 'error') dismiss(item.id)
      }
      for (let i = queue.length - 1; i >= 0; i--) {
        if (queue[i]?.tone !== 'error') queue.splice(i, 1)
      }
    }
  }

  const unreadCount = computed(() => history.filter(item => !item.read).length)

  return {
    visibleToasts: visible,
    queuedToasts: queue,
    history,
    centerOpen,
    doNotDisturb,
    paused,
    unreadCount,
    notify,
    snackbar,
    info: (title: string, extra?: Omit<NotifyInput, 'title' | 'tone'>) => notify({ ...extra, tone: 'info', title }),
    success: (title: string, extra?: Omit<NotifyInput, 'title' | 'tone'>) => notify({ ...extra, tone: 'success', title }),
    warning: (title: string, extra?: Omit<NotifyInput, 'title' | 'tone'>) => notify({ ...extra, tone: 'warning', title }),
    error: (title: string, extra?: Omit<NotifyInput, 'title' | 'tone'>) => notify({ ...extra, tone: 'error', title }),
    loading: (title: string, extra?: Omit<NotifyInput, 'title' | 'tone'>) => notify({ ...extra, tone: 'loading', title }),
    dismiss,
    dismissAllToasts,
    triggerAction,
    pauseTimers,
    resumeTimers,
    markAllRead,
    toggleCenter,
    removeHistoryItem,
    clearHistory,
    setDoNotDisturb
  }
}

export type NotificationStore = ReturnType<typeof createNotificationStore>

/** Shared renderer singleton notification & snackbar service. */
export const notificationStore = createNotificationStore()
