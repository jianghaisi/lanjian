import { onScopeDispose, ref, watch } from 'vue'

/** Definition-style debounce; only a completed write advances the saved baseline. */
export function useFoundationAutosave({ current, active, foundation, realms, powerSystem, cheatSystem, systemTemplate, save, notice }) {
  const snapshot = () => {
    switch (active.value) {
      case 'world': return JSON.stringify([foundation.value.worldView])
      case 'realms': return JSON.stringify([foundation.value.useRealms, realms.value, powerSystem.value])
      case 'system': return JSON.stringify([foundation.value.useSystem, cheatSystem.value, systemTemplate.value])
      default: return null
    }
  }
  const scope = () => `${current.value?.path || ''}::${active.value}`
  const capture = (key, value) => ({ key, value, type: active.value, payload: {
    foundation: JSON.parse(JSON.stringify(foundation.value)),
    realms: JSON.parse(JSON.stringify(realms.value)),
    powerSystem: JSON.parse(JSON.stringify(powerSystem.value)),
    cheatSystem: JSON.parse(JSON.stringify(cheatSystem.value)),
    systemTemplate: systemTemplate.value
  } })
  const baselines = new Map()
  const state = ref('idle') // idle | pending | saving | saved | error
  let owner = ''
  let acknowledged = null
  let pending = null
  let timer = null
  let inFlight = null
  let failed = null
  const clear = () => { if (timer !== null) clearTimeout(timer); timer = null }
  async function flush(force = false) {
    clear()
    if (inFlight) {
      await inFlight
      if (pending) return flush(force)
      return failed === null
    }
    if (!pending) return failed === null
    if (pending.value === failed && !force) return false
    if (force) failed = null
    const job = pending
    pending = null
    state.value = 'saving'
    inFlight = (async () => {
      try {
        await save(job.type, job.payload, job.key)
        baselines.set(job.key, { acknowledged: job.value, failed: null })
        if (owner === job.key) { acknowledged = job.value; failed = null; state.value = 'saved' }
      } catch (error) {
        const prior = baselines.get(job.key)
        baselines.set(job.key, { acknowledged: prior?.acknowledged ?? null, failed: job.value })
        if (owner === job.key) {
          failed = job.value
          state.value = 'error'
          if (!pending) pending = job // Explicit save can retry without changing a character.
        }
        if (job.key.startsWith(`${current.value?.path || ''}::`))
          notice(error?.message || '设定自动保存失败，编辑内容仍保留；继续编辑会重试')
      }
    })()
    await inFlight
    inFlight = null
    if (owner === job.key) {
      const latest = snapshot()
      if (latest !== null && latest !== acknowledged && latest !== failed) { pending = capture(owner, latest); state.value = 'pending' }
    }
    if (pending && pending.value !== failed) return flush(force)
    return failed === null
  }
  watch(() => [scope(), snapshot()], ([next, value], [previous] = []) => {
    if (next !== previous) {
      const old = owner
      const sameBook = Boolean(current.value?.path && old.startsWith(`${current.value.path}::`))
      if (!sameBook) baselines.clear() // A re-opened book supplies a new authoritative baseline.
      else if (old) baselines.set(old, { acknowledged, failed })
      if (pending && sameBook) void flush()
      clear()
      owner = next
      const baseline = baselines.get(next)
      acknowledged = baseline?.acknowledged ?? value
      failed = baseline?.failed ?? null
      pending = value !== null && value !== acknowledged ? capture(next, value) : null
      state.value = failed !== null ? 'error' : pending ? 'pending' : 'idle'
      if (pending && pending.value !== failed) timer = setTimeout(() => void flush(), 600)
      return
    }
    if (!current.value?.path || value === null || value === acknowledged) {
      clear(); pending = null; state.value = 'idle'; return
    }
    pending = capture(owner, value)
    if (value === failed) return
    clear()
    timer = setTimeout(() => void flush(), 600)
  }, { immediate: true, flush: 'sync' })
  onScopeDispose(clear)
  return { flush, state }
}
