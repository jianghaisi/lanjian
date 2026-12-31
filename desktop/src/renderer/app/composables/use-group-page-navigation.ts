import { ref, watch } from 'vue'

type Ports = {
  bookKey: () => string | null
  blocked: () => boolean
  prepareWorkspace: () => Promise<boolean>
  prepareGroup: () => Promise<boolean>
  invalidateOverlay: () => void
  closeOverlay: () => void
}

/** Page selection only; domain navigation remains responsible for saves and book loading. */
export function useGroupPageNavigation(ports: Ports) {
  const selected = ref(false), pending = ref(false)
  let intent = 0
  function invalidate() { intent++; pending.value = false }
  function begin() { invalidate(); ports.invalidateOverlay(); return intent }
  function valid(ticket: number, book: string | null) { return ticket === intent && ports.bookKey() === book }
  watch(ports.bookKey, () => { invalidate(); selected.value = false }, { flush: 'sync' })

  async function show() {
    const ticket = begin(), book = ports.bookKey()
    if (!book || ports.blocked()) return false
    pending.value = true
    try {
      if (selected.value && !await ports.prepareGroup()) return false
      if (!valid(ticket, book) || !await ports.prepareWorkspace()) return false
      if (!valid(ticket, book) || ports.blocked()) return false
      selected.value = true
      ports.closeOverlay()
      return true
    } finally { if (ticket === intent) pending.value = false }
  }

  // The overlay retains this selection as its return origin. A book change clears it.
  async function prepareOverlay() {
    invalidate()
    const ticket = intent, book = ports.bookKey()
    if (selected.value && !await ports.prepareGroup()) return false
    if (!valid(ticket, book) || !await ports.prepareWorkspace()) return false
    return valid(ticket, book) && !ports.blocked()
  }

  async function navigate<T>(action: () => Promise<T>, arrived: (result: T) => boolean) {
    const ticket = begin(), book = ports.bookKey()
    if (ports.blocked()) return false
    pending.value = true
    try {
      if (selected.value && !await ports.prepareGroup()) return false
      if (!valid(ticket, book)) return false
      const result = await action()
      if (ticket !== intent || !arrived(result)) return false
      selected.value = false
      return true
    } finally { if (ticket === intent) pending.value = false }
  }

  return { selected, pending, show, navigate, prepareOverlay, invalidate }
}
