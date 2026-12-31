import { computed, onScopeDispose, ref, watch } from 'vue'
import { createOutlineAutosave } from './create-outline-autosave'

// Only total/volume/chapter outlines are in the current author workflow.
export function useOutlineAutosave({ desktop, current, active, mode, selectedVolume, selectedId, plannedChapter,
  total, volume, chapter, plannedContent, plannedTitle, volumeMeta,
  savedTotal, savedVolume, savedChapter, bookProfile, composing, locked, manual, notice, saveRace,
  refreshWorkflow, onPlannedFinalized }) {
  const recoveries = ref([])
  const saveError = ref('')
  const revision = ref(0)
  const historyOpen = ref(false)
  const historyEntries = ref([])
  const historyLoading = ref(false)
  const historyBusy = ref(false)
  const historyError = ref('')
  const restoring = ref(false)
  const recoveryNeedsManual = ref(false)
  const owner = () => {
    if (!current.value?.path || active.value !== 'outline') return ''
    if (mode.value === 'total') return `${current.value.path}::total`
    if (mode.value === 'volume' && selectedVolume.value) return `${current.value.path}::volume-${selectedVolume.value}`
    if (mode.value === 'plannedChapter' && plannedChapter.value)
      return `${current.value.path}::chapter-${plannedChapter.value.chapterId}`
    if (mode.value === 'chapter' && selectedId.value)
      return `${current.value.path}::chapter-${selectedId.value}`
    return ''
  }
  function read() {
    const identity = owner()
    if (!identity || restoring.value || recoveryNeedsManual.value || composing.value || locked.value || bookProfile.value.autosaveEnabled === false) return null
    const key = identity.split('::').at(-1)
    let title, content, baseline
    if (mode.value === 'total') {
      title = '总纲'; content = total.value; baseline = savedTotal.value
    } else if (mode.value === 'volume') {
      title = volumeMeta.value?.title || `第${selectedVolume.value}卷-大纲`
      content = volume.value; baseline = savedVolume.value
    } else if (mode.value === 'plannedChapter') {
      title = plannedTitle.value; content = plannedContent.value; baseline = plannedChapter.value?.content
    } else {
      title = `第${selectedId.value}章章纲`
      content = chapter.value; baseline = savedChapter.value
    }
    if (!title?.trim() || (content === baseline &&
      (mode.value !== 'plannedChapter' || title === plannedChapter.value?.title))) return null
    return { owner: identity, key, title, content, baseline, mode: mode.value, value: JSON.stringify([title, content]) }
  }
  async function base(draft) {
    const key = draft.key
    let document
    if (key === 'total') document = await desktop.outlines.get('total')
    else if (key.startsWith('volume-')) document = await desktop.outlines.get(Number(key.slice(7)))
    else if (draft.mode === 'plannedChapter') document = await desktop.outlines.getPlannedChapter(Number(key.slice(8)))
    else document = await desktop.chapterOutlines.get(Number(key.slice(8)))
    if (document.currentVersionId && document.content !== draft.baseline)
      throw new Error('正式大纲已经变化，未覆盖另一处修改；草稿仍保留')
    if (['total', 'chapter'].includes(draft.mode) && document.title) draft.title = document.title
    return document
  }
  function acknowledged(draft, outline) {
    if (owner() !== draft.owner) return
    if (draft.key === 'total') savedTotal.value = draft.content
    else if (draft.key.startsWith('volume-')) savedVolume.value = draft.content
    else if (draft.mode === 'plannedChapter') onPlannedFinalized(draft, outline)
    else savedChapter.value = draft.content
    revision.value += 1
    saveError.value = ''
    void refreshWorkflow()
  }
  async function refreshRecoveries() {
    const book = current.value?.path
    if (!book) { recoveries.value = []; return }
    try {
      const rows = await desktop.outlines.autosaveRecoveries()
      if (current.value?.path === book) recoveries.value = rows
    } catch { /* Recovery service unavailable; keep editing. */ }
  }
  const lane = createOutlineAutosave({ api: desktop.outlines, read, loadBase: base,
    manual: async draft => {
      const ok = await manual(draft.key)
      if (ok === false || owner() === draft.owner && read()?.value === draft.value)
        throw new Error('大纲尚未成功保存；编辑草稿仍保留')
    },
    finalized: acknowledged,
    error: message => { saveError.value = message; saveRace.value = `保存失败，编辑内容仍保留：${message}`; notice(message); void refreshRecoveries() },
    delay: () => Math.max(250, Number(bookProfile.value.autosaveDelayMs) || 1500),
    mergeWindow: () => Math.max(1000, Number(bookProfile.value.autosaveMergeWindowMs) || 300000)
  })
  const selectedRecovery = computed(() => recoveries.value.find(item =>
    item.legacyKey === owner().split('::').at(-1) && item.id !== lane.checkpoint?.id) || null)
  async function applyRecovery() {
    const item = selectedRecovery.value
    const recoveryOwner = owner()
    if (!item) return
    if (read() && !window.confirm('当前编辑器还有未保存输入。恢复将替换这些输入，继续吗？')) return
    if (item.status === 'staged') {
      const result = await desktop.outlines.finalizeAutosave(item.id)
      if (owner() !== recoveryOwner) return
      if (result.checkpoint.status === 'finalized' && result.outline) {
        restoring.value = true
        try {
          if (mode.value === 'total') total.value = item.content
          else if (mode.value === 'volume') volume.value = item.content
          else if (mode.value === 'plannedChapter') { plannedTitle.value = item.title; plannedContent.value = item.content }
          else chapter.value = item.content
          acknowledged({ owner: owner(), key: item.legacyKey, mode: mode.value, title: item.title, content: item.content }, result.outline)
        } finally { restoring.value = false }
        await refreshRecoveries()
        return
      }
    }
    if (!window.confirm('正式大纲已有更新。把恢复稿放回编辑器供你核对（不会立即保存），继续吗？')) return
    if (mode.value === 'plannedChapter') {
      const latest = await desktop.outlines.getPlannedChapter(Number(item.legacyKey.slice(8)))
      if (owner() !== recoveryOwner) return
      plannedChapter.value = latest // Explicit recovery now compares against the actual latest version.
    }
    recoveryNeedsManual.value = true
    if (mode.value === 'total') total.value = item.content
    else if (mode.value === 'volume') volume.value = item.content
    else if (mode.value === 'plannedChapter') { plannedTitle.value = item.title; plannedContent.value = item.content }
    else chapter.value = item.content
    notice('恢复稿已放回编辑器；核对后点击“立即保存”')
  }
  async function saveRecoveredDraft() {
    if (!recoveryNeedsManual.value) return lane.flush(read())
    if (locked.value) { notice('请先处理已有章纲恢复稿，再保存当前编辑'); return false }
    const item = selectedRecovery.value
    const key = owner().split('::').at(-1)
    try {
      const ok = await manual(key)
      const saved = mode.value === 'total' ? savedTotal.value : mode.value === 'volume' ? savedVolume.value
        : mode.value === 'plannedChapter' ? plannedChapter.value?.content : savedChapter.value
      const edited = mode.value === 'total' ? total.value : mode.value === 'volume' ? volume.value
        : mode.value === 'plannedChapter' ? plannedContent.value : chapter.value
      if (ok === false || saved !== edited) return false
      recoveryNeedsManual.value = false
      saveError.value = ''
      try {
        if (item) await desktop.outlines.discardAutosaveRecovery(item.id)
        await refreshRecoveries()
      } catch { notice('正式大纲已保存，旧恢复草稿暂未清理；可在提示中手动丢弃') }
      return true
    } catch (cause) {
      saveError.value = cause?.message || '恢复稿保存失败，编辑内容仍保留'
      notice(saveError.value)
      return false
    }
  }
  async function discardRecovery() {
    const item = selectedRecovery.value
    if (!item) return
    await desktop.outlines.discardAutosaveRecovery(item.id)
    await refreshRecoveries()
  }
  async function openHistory() {
    const key = owner().split('::').at(-1)
    if (!key || !/^(total|volume-\d+|chapter-\d+)$/.test(key)) return
    if (read() || lane.checkpoint) {
      if (bookProfile.value.autosaveEnabled === false || !(await lane.flush(read()))) {
        historyError.value = '请先保存当前大纲，再查看历史版本。'
        notice(historyError.value)
        return
      }
    }
    historyOpen.value = true
    historyLoading.value = true
    historyError.value = ''
    const book = current.value?.path
    try {
      const entries = await desktop.outlines.history(key)
      if (current.value?.path === book && owner().endsWith(`::${key}`)) historyEntries.value = entries
    } catch (cause) { historyError.value = cause?.message || '大纲历史读取失败' }
    finally { historyLoading.value = false }
  }
  async function restoreHistory(versionId) {
    const key = owner().split('::').at(-1)
    const currentVersion = historyEntries.value.find(entry => entry.isCurrent)?.id
    if (!key || !currentVersion || !window.confirm('恢复将生成一个新版本；当前正式稿不会删除。确认恢复吗？')) return
    const historyOwner = owner()
    historyBusy.value = true
    historyError.value = ''
    try {
      const result = await desktop.outlines.restoreHistory(key, versionId, currentVersion)
      if (owner() !== historyOwner) return
      restoring.value = true
      try {
        if (mode.value === 'total') total.value = result.content
        else if (mode.value === 'volume') volume.value = result.content
        else if (mode.value === 'plannedChapter') { plannedTitle.value = result.title; plannedContent.value = result.content }
        else chapter.value = result.content
        acknowledged({ owner: owner(), key, mode: mode.value, title: result.title, content: result.content }, result)
      } finally { restoring.value = false }
      historyOpen.value = false
      historyEntries.value = []
      await refreshRecoveries()
    } catch (cause) { historyError.value = cause?.message || '恢复历史版本失败；原稿已保留' }
    finally { historyBusy.value = false }
  }
  watch(() => [owner(), total.value, volume.value, chapter.value, plannedContent.value, plannedTitle.value,
    savedTotal.value, savedVolume.value, savedChapter.value, plannedChapter.value?.content, composing.value],
  (next, previous) => {
    if (!previous || next[0] !== previous[0]) {
      lane.reset(); saveError.value = ''; historyOpen.value = false; recoveryNeedsManual.value = false
      void refreshRecoveries()
      return
    }
    const draft = read()
    if (draft) lane.changed(draft)
  }, { flush: 'sync' })
  watch(() => current.value?.path, () => { lane.reset(); void refreshRecoveries() }, { immediate: true })
  onScopeDispose(() => lane.reset())
  return { flush: async (savingNotice = '') => {
    saveRace.value = savingNotice
    if (recoveryNeedsManual.value) return false
    const saved = await lane.flush(read())
    if (saved && !read()) saveRace.value = ''
    return saved
  },
    saveRecoveredDraft, recoveryNeedsManual, selectedRecovery, applyRecovery, discardRecovery, saveError, revision,
    historyOpen, historyEntries, historyLoading, historyBusy, historyError, openHistory, restoreHistory }
}
