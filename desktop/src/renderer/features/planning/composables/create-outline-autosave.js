// One active outline lane: stage a durable draft after the editor delay, merge
// further input into that checkpoint, then finalize once the writing pause ends.
export function createOutlineAutosave({ api, read, loadBase, manual, finalized, error, delay, mergeWindow }) {
  let stageTimer = null
  let finalTimer = null
  let pending = null
  let checkpoint = null
  let savedDraft = null
  let writing = Promise.resolve()
  let failedValue = null
  let inFlightDraft = null
  const clearStage = () => { if (stageTimer !== null) clearTimeout(stageTimer); stageTimer = null }
  const clearFinal = () => { if (finalTimer !== null) clearTimeout(finalTimer); finalTimer = null }
  function enqueue(operation) {
    const job = writing.catch(() => {}).then(operation)
    writing = job.catch(() => {})
    return job
  }
  const relevant = draft => draft && read()?.owner === draft.owner
  async function finalize() {
    clearFinal()
    if (!checkpoint) return
    const staged = checkpoint
    const draft = savedDraft
    const result = await api.finalizeAutosave(staged.id)
    if (result.checkpoint.status === 'conflict') throw new Error('正式大纲已变化；暂存稿已保留，请核对恢复')
    checkpoint = null
    savedDraft = null
    if (draft && relevant(draft) && result.outline) finalized(draft, result.outline)
  }
  function scheduleFinal() {
    clearFinal()
    if (!checkpoint || checkpoint.status !== 'staged') return
    finalTimer = setTimeout(() => {
      void enqueue(finalize).catch(cause => error(cause?.message || '大纲检查点未能写成正式版本'))
    }, Math.max(0, Date.parse(checkpoint.windowEndsAt) - Date.now()))
  }
  async function stage() {
    clearStage()
    const draft = pending
    if (!draft || !relevant(draft)) return
    inFlightDraft = draft
    pending = null
    if (checkpoint && Date.parse(checkpoint.windowEndsAt) <= Date.now()) await finalize()
    const base = checkpoint?.baseVersionId || (await loadBase(draft))?.currentVersionId
    if (!relevant(draft)) return
    if (!base) {
      await manual(draft)
      if (relevant(draft)) finalized(draft, null)
      return
    }
    const result = await api.stageAutosave({ legacyKey: draft.key, baseVersionId: base,
      clientOperationId: crypto.randomUUID(), title: draft.title, content: draft.content, mergeWindowMs: mergeWindow() })
    if (result.checkpoint.status === 'conflict') throw new Error('正式大纲已变化；暂存稿已保留，请核对恢复')
    checkpoint = result.checkpoint
    savedDraft = draft
    scheduleFinal()
  }
  async function runStage() {
    try { await enqueue(stage); failedValue = null }
    catch (cause) { failedValue = inFlightDraft?.value ?? null; error(cause?.message || '大纲自动保存失败；编辑内容仍保留') }
    const draft = read()
    if (draft && pending && pending.owner === draft.owner && pending.value !== failedValue) scheduleStage()
    inFlightDraft = null
  }
  function scheduleStage() {
    clearStage()
    if (pending) stageTimer = setTimeout(() => void runStage(), delay())
  }
  return {
    changed(draft) {
      if (!draft || draft.value === failedValue) return
      pending = draft
      scheduleStage()
    },
    async flush(draft) {
      clearStage()
      failedValue = null
      if (draft) pending = draft
      try {
        for (let pass = 0; pass < 2; pass += 1) {
          const submitted = pending
          await enqueue(stage)
          if (checkpoint) await enqueue(finalize)
          const latest = read()
          if (!latest || !relevant(latest) || latest.value === submitted?.value) return true
          pending = latest
        }
        return true
      } catch (cause) {
        error(cause?.message || '大纲保存失败；编辑内容仍保留')
        return false
      }
    },
    reset() { clearStage(); clearFinal(); pending = null; checkpoint = null; savedDraft = null },
    get checkpoint() { return checkpoint }
  }
}
