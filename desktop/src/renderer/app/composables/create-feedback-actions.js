import { notificationStore } from '../../ui/feedback/notification-store'

const bridgedToastRefs = new WeakSet()

export function markToastBridgedToNotifications(toastRef) {
  if (toastRef && typeof toastRef === 'object') {
    bridgedToastRefs.add(toastRef)
  }
}

// Explicit live ports preserve the existing book/request scope and draft ownership,
// while routing every feedback message into the unified stackable Toast/Snackbar & Notification Center.
export function createAppFeedbackActions(ports) {
  let activeGuards = 0

  function syncLegacyToast(text) {
    if (ports.toast && !bridgedToastRefs.has(ports.toast)) {
      ports.toast.value = text
    }
  }

  function notice(message, options) {
    if (!message) return ''
    syncLegacyToast(typeof message === 'string' ? message : String(message.title || ''))
    return notificationStore.notify(
      typeof message === 'string'
        ? { tone: options?.tone ?? 'info', title: message, ...options }
        : message
    )
  }

  async function guard(action, success) {
    const soundResult = success ? ports.beginSoundResult?.() : undefined
    activeGuards += 1
    ports.busy.value = true
    try {
      const result = await action()
      if (success) {
        syncLegacyToast(success)
        notificationStore.success(success)
        soundResult?.('success')
      }
      return result
    } catch (error) {
      soundResult?.('error')
      if (error?.code === 'INTERNAL_ERROR' && error?.details?.channel) {
        const detail = `${error.message} 通道：${error.details.channel}${error.details.reason ? `；字段：${error.details.reason}` : ''}`
        if (ports.taskNotice) ports.taskNotice.value = detail
        syncLegacyToast(detail)
        notificationStore.error(error.message || '系统通道异常', {
          description: `通道：${error.details.channel}${error.details.reason ? ` · 字段：${error.details.reason}` : ''}`
        })
      } else {
        const msg = error?.message || '操作失败'
        syncLegacyToast(msg)
        notificationStore.error(msg)
      }
      throw error
    } finally {
      activeGuards = Math.max(0, activeGuards - 1)
      ports.busy.value = activeGuards > 0
    }
  }

  return { notice, guard }
}
