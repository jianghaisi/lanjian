import { onScopeDispose, ref, watch } from 'vue'

export const sourceDraftSnapshot = (draft) => JSON.stringify([
  String(draft?.title || '').trim(), String(draft?.excerpt || '').trim(), String(draft?.userNotes || '').trim()
])

/** One serialized explicit material save queue; receipts never own the author's live draft. */
export function useSourceAutosave({ current, selectedSource, sourceDraft, paused, save }) {
  const state = ref('idle')
  const issue = ref('')
  const ownerKey = () => `${current.value?.path || ''}::${selectedSource.value?.id || ''}`
  const snapshot = () => sourceDraftSnapshot(sourceDraft.value)
  const valid = () => Boolean(sourceDraft.value.title.trim() && (sourceDraft.value.excerpt.trim() || sourceDraft.value.userNotes.trim()))
  const baselines = new Map()
  let owner = ''
  let acknowledged = ''
  let epoch = 0
  let inFlight = null
  let failedSnapshot = null
  let disposed = false

  function dirty() {
    return Boolean(selectedSource.value && snapshot() !== acknowledged)
  }
  async function flush(force = false) {
    if (inFlight) {
      await inFlight
      if (disposed || state.value === 'error') return false
      if (dirty()) return flush(force)
      return true
    }
    if (disposed || paused?.value) return false
    if (!selectedSource.value || !dirty()) return true
    if (!valid()) return false
    if (!force && failedSnapshot === snapshot()) return false
    const runEpoch = epoch
    const operation = (async () => {
      while (!disposed && runEpoch === epoch && !paused?.value && selectedSource.value && dirty() && valid()) {
        const job = {
          key: owner,
          path: current.value?.path,
          source: { ...selectedSource.value },
          draft: { ...sourceDraft.value },
          value: snapshot()
        }
        state.value = 'saving'
        issue.value = ''
        try {
          const saved = await save(job)
          if (!saved) throw new Error('保存没有返回结果，请重试。')
          if (disposed) return false
          if (runEpoch !== epoch || ownerKey() !== job.key) return false
          acknowledged = sourceDraftSnapshot(saved)
          baselines.set(job.key, acknowledged)
          failedSnapshot = null
          if (snapshot() === acknowledged) state.value = 'saved'
        } catch (error) {
          if (disposed) return false
          if (runEpoch !== epoch || ownerKey() !== job.key) return false
          failedSnapshot = job.value
          state.value = 'error'
          issue.value = error?.message || '保存失败，请重试。'
          return false
        }
      }
      if (!disposed && runEpoch === epoch && state.value === 'saving') state.value = 'saved'
      return !disposed && runEpoch === epoch && (!dirty() || !selectedSource.value)
    })()
    inFlight = operation
    try { return await operation }
    finally { if (inFlight === operation) inFlight = null }
  }

  watch(ownerKey, (nextOwner) => {
    if (inFlight) epoch += 1
    owner = nextOwner
    acknowledged = baselines.get(nextOwner) ?? sourceDraftSnapshot(selectedSource.value || sourceDraft.value)
    failedSnapshot = null
    issue.value = ''
    state.value = 'idle'
  }, { immediate: true, flush: 'sync' })
  watch(() => [ownerKey(), snapshot(), Boolean(paused?.value)], () => {
    if (state.value === 'saving') return
    state.value = dirty() ? 'pending' : 'idle'
  }, { flush: 'post' })
  onScopeDispose(() => { disposed = true; epoch += 1 })
  return { state, issue, flush, retry: () => flush(true) }
}
