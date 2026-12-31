import { nextTick, onBeforeUnmount, watch, type Ref } from 'vue'

export type GroupDialogBinding = {
  element: Ref<HTMLDialogElement | undefined>
  requested: () => boolean
}

/** Native top-layer lifetime follows the visible discussion, not only v-show. */
export function useGroupDialogs(ports: {
  visible: () => boolean
  scope: () => string
  dialogs: GroupDialogBinding[]
  invalidateBookDialogs: () => void
  blockedReason: () => string
  onBlocked: (reason: string) => void
  saveDraft: () => Promise<boolean>
  activeElement?: () => HTMLElement | null
}) {
  const activeElement = ports.activeElement ?? (() => document.activeElement instanceof HTMLElement ? document.activeElement : null)
  let triggers = new WeakMap<HTMLDialogElement, HTMLElement | null>()
  let nativeTriggers = new WeakMap<HTMLDialogElement, HTMLElement | null>()
  let readingFocus = new WeakMap<HTMLDialogElement, HTMLElement>()
  let generation = 0, disposed = false, changingScope = false

  function close(dialog: HTMLDialogElement, restore: boolean) {
    if (!dialog.open) return
    const focus = activeElement()
    const owned = Boolean(focus && dialog.contains(focus))
    if (owned && focus) readingFocus.set(dialog, focus)
    const trigger = triggers.get(dialog)
    // close() itself restores native dialog focus. During hide/scope replacement,
    // make the old trigger ineligible until that synchronous native step finishes.
    const nativeTrigger = nativeTriggers.get(dialog), inert = nativeTrigger?.inert
    if (!restore && nativeTrigger) nativeTrigger.inert = true
    try { dialog.close() } finally { if (!restore && nativeTrigger) nativeTrigger.inert = Boolean(inert) }
    if (restore && owned && trigger?.isConnected && !trigger.closest('[inert]') && trigger.getClientRects().length) trigger.focus({ preventScroll: true })
  }

  async function sync() {
    const ticket = ++generation
    for (const binding of ports.dialogs) {
      const dialog = binding.element.value
      if (dialog && (!ports.visible() || !binding.requested())) close(dialog, ports.visible() && !changingScope)
    }
    await nextTick()
    if (disposed || ticket !== generation || !ports.visible()) return
    for (const binding of ports.dialogs) {
      const dialog = binding.element.value
      if (!dialog?.isConnected || !binding.requested() || dialog.open) continue
      if (!triggers.has(dialog)) triggers.set(dialog, activeElement())
      nativeTriggers.set(dialog, activeElement())
      dialog.showModal()
      const focus = readingFocus.get(dialog)
      if (focus?.isConnected && !focus.closest('[inert]') && focus.getClientRects().length) focus.focus({ preventScroll: true })
    }
  }

  watch(ports.scope, (scope, previous) => {
    if (scope === previous) return
    changingScope = true
    ports.invalidateBookDialogs()
    for (const binding of ports.dialogs) {
      const dialog = binding.element.value
      if (dialog) close(dialog, false)
    }
    triggers = new WeakMap(); nativeTriggers = new WeakMap(); readingFocus = new WeakMap()
    changingScope = false
  }, { flush: 'sync' })
  watch([ports.visible, ports.scope, ...ports.dialogs.flatMap(binding => [binding.requested, () => binding.element.value])], () => { void sync() }, { immediate: true, flush: 'sync' })

  async function prepareLeave() {
    const reason = ports.blockedReason()
    if (reason) {
      ports.onBlocked(reason)
      const dialog = ports.dialogs.find(binding => binding.element.value?.open)?.element.value
      dialog?.focus({ preventScroll: true })
      return false
    }
    const ticket = generation, scope = ports.scope()
    const saved = await ports.saveDraft()
    if (!saved || disposed || ticket !== generation || scope !== ports.scope()) return false
    const changedReason = ports.blockedReason()
    if (changedReason) { ports.onBlocked(changedReason); return false }
    return true
  }

  onBeforeUnmount(() => {
    disposed = true; generation++
    for (const binding of ports.dialogs) if (binding.element.value) close(binding.element.value, false)
    triggers = new WeakMap(); nativeTriggers = new WeakMap(); readingFocus = new WeakMap()
  })
  return { prepareLeave }
}
