import { ref } from 'vue'

type Ports = {
  bookKey: () => string | null
  prepare: () => Promise<boolean>
  blocked: () => boolean
}

/** Presentation ownership only. Existing navigation owns saves and book selection. */
export function useInspirationNavigation(ports: Ports) {
  const visible = ref(false), pending = ref(false)
  let intent = 0

  async function show() {
    const ticket = ++intent
    pending.value = false
    if (visible.value) return true
    if (ports.blocked()) return false
    const book = ports.bookKey()
    pending.value = true
    try {
      const allowed = await ports.prepare()
      if (!allowed || ticket !== intent || ports.bookKey() !== book || ports.blocked()) return false
      visible.value = true
      return true
    } finally {
      if (ticket === intent) pending.value = false
    }
  }

  function invalidate() {
    intent++
    pending.value = false
  }

  function close() {
    invalidate()
    visible.value = false
  }

  async function navigate<T>(action: () => Promise<T>, arrived: (result: T) => boolean) {
    const ticket = ++intent
    pending.value = false
    const result = await action()
    // An older navigation must not hide a library selected while it was awaiting I/O.
    if (ticket === intent && arrived(result)) visible.value = false
    return result
  }

  return { visible, pending, show, close, navigate, invalidate }
}
