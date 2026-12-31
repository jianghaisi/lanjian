// Only explicit editor updates enter this queue; candidates and lifecycle decisions never do.
export function createEventAutosave({ identity, eligible, save, onError, delay = 600 }) {
  let timer = null
  let revision = 0
  let pending = null
  let running = false
  let disposed = false

  function clearTimer() {
    if (timer !== null) clearTimeout(timer)
    timer = null
  }
  function schedule() {
    clearTimer()
    if (disposed || !pending || running) return
    timer = setTimeout(run, delay)
  }
  async function run() {
    timer = null
    if (disposed || running || !pending) return
    const item = pending
    pending = null
    if (identity() !== item.book || !eligible(item.eventId)) return
    running = true
    try {
      const ok = await save()
      if (!disposed && identity() === item.book && !ok && !pending) onError('自动保存失败，修改仍在编辑器中；请点击保存重试。')
    } catch (error) {
      if (!disposed && identity() === item.book && !pending) onError(`自动保存失败：${error instanceof Error ? error.message : String(error)}`)
    } finally {
      running = false
      // Only a fresh edit made during the save can enqueue another attempt.
      if (!disposed && pending && pending.revision > item.revision) schedule()
    }
  }
  return {
    changed(eventId) {
      if (disposed) return
      onError('')
      pending = { book: identity(), eventId, revision: ++revision }
      schedule()
    },
    cancel() { pending = null; clearTimer() },
    dispose() { disposed = true; pending = null; clearTimer() }
  }
}

/** New author-written rows may be saved once complete; model candidates are
 * kept in their separate drawer and never enter this editable row collection. */
export function canAutosaveEventRows(rows, eventId, unified, hasProjection, toContent) {
  if (unified && !hasProjection) return false
  if (eventId && !rows.some(row => row.id === eventId)) return false
  return rows.every(row => {
    const content = toContent(row)
    // ID 身份（subjectIds）没有姓名文本：完整性看「时间 + 至少一个人物 + 事件经过」。
    if (content.subjectIds) return Boolean(content.time && content.subjectIds.characters.length && content.event)
    return Boolean(content.time && content.characters.length && content.location && content.event)
  })
}
