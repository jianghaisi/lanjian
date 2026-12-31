import { isSameManuscriptDraft } from '../../../../contracts/manuscript/manuscript-save-identity'

// Explicit live ports preserve the existing book/request scope and draft ownership.
export function createPlanningOutlinesActions(ports) {
  async function saveDocument(key, request, operation, successNotice) {
    ports.outlineStorageFeedback.beginSave?.(key)
    let failure = '保存失败，编辑稿仍在当前窗口'
    try {
      const result = await ports.guard(async () => {
        try { return await operation() }
        catch (cause) { failure = cause?.message || failure; throw cause }
      }, successNotice)
      if (ports.workspaceRequests.isCurrent(request, ports.current.value)) ports.outlineStorageFeedback.finishSave?.(key, result ? '' : failure)
      return result
    } catch (cause) {
      if (ports.workspaceRequests.isCurrent(request, ports.current.value)) ports.outlineStorageFeedback.finishSave?.(key, cause?.message || failure)
      throw cause
    }
  }
  function invalidateOutlineRead() {
    ports.outlineNavigationGeneration += 1
    ports.outlineLoading.value = ''
  }

  function outlineDraftSnapshot() {
    return JSON.stringify([
      ports.current.value?.path,
      ports.active.value,
      ports.outlineMode.value,
      ports.selectedVolume.value,
      ports.selectedId.value,
      ports.chapterTitle.value,
      ports.chapterContent.value,
      ports.totalOutline.value,
      ports.volumeOutline.value,
      ports.chapterOutline.value,
      ports.plannedChapter.value?.chapterId,
      ports.plannedChapterTitle.value,
      ports.plannedChapterContent.value
    ])
  }

  function resolveOutlineLeaveChoice(choice) {
    ports.outlineLeaveDialog.value?.close()
    ports.resolveOutlineLeave?.(choice)
    ports.resolveOutlineLeave = null
  }

  async function prepareOutlineLeave() {
    if (!ports.current.value) return true
    if (ports.active.value !== 'outline' || ['plannedChapter', 'recovery'].includes(ports.outlineMode.value))
      return true
    if (ports.outlineComposing.value) {
      ports.notice('请先完成当前中文输入，再切换大纲。')
      return false
    }
    if (ports.autosaveEnabled && ['total', 'volume', 'chapter'].includes(ports.outlineMode.value)) {
      if (!(await ports.flushOutlineAutosave('正在保存当前大纲；后续输入会保留。'))) return false
      if (!ports.planningOutlineDirty.value && (ports.outlineMode.value !== 'chapter' || !ports.chapterOutlineDirty.value)) return true
      ports.outlineSaveRace.value = '保存期间的新输入已保留；请等待保存状态更新后重试切换。'
      ports.notice(ports.outlineSaveRace.value)
      return false
    }
    if (
      !(ports.planningOutlineDirty.value || (ports.outlineMode.value === 'chapter' && ports.chapterOutlineDirty.value))
    )
      return true
    // 上一次的离开确认还在等用户操作：给出提示，不要静默吞掉这次点击。
    if (ports.outlineLeavePending.value) {
      ports.notice('还在等你决定大纲修改要保存还是放弃，请先处理离开确认对话框。')
      return false
    }
    const dialog = ports.outlineLeaveDialog.value
    if (!dialog) {
      ports.notice('大纲还有未保存的修改，暂时无法切换页面；请先保存大纲。')
      return false
    }
    ports.outlineLeavePending.value = true
    try {
      const choice = await new Promise((resolve) => {
        ports.resolveOutlineLeave = resolve
        // 对话框已处于打开状态或元素不可用时 showModal 会抛错；
        // 必须回退成「取消」，否则这次切换会永远挂起、之后所有导航都无响应。
        try {
          dialog.showModal()
        } catch {
          resolve('cancel')
        }
      })
      if (choice === 'cancel') return false
      if (choice === 'discard') {
        if (ports.outlineMode.value === 'total') ports.totalOutline.value = ports.lastSavedTotalOutline.value
        else if (ports.outlineMode.value === 'volume') ports.volumeOutline.value = ports.lastSavedVolumeOutline.value
        else ports.chapterOutline.value = ports.lastSavedChapterOutline.value
        return true
      }
      if (ports.outlineMode.value === 'total') await saveOutline()
      else if (ports.outlineMode.value === 'volume') await saveVolumeOutline()
      else await saveChapterOutline()
      const saved =
        !ports.planningOutlineDirty.value && (ports.outlineMode.value !== 'chapter' || !ports.chapterOutlineDirty.value)
      if (!saved) ports.notice('仍有内容待保存，当前大纲已保留。')
      return saved
    } catch (error) {
      ports.notice(error?.message || '离开大纲前保存失败，大纲已保留，请重试。')
      return false
    } finally {
      ports.resolveOutlineLeave = null
      ports.outlineLeavePending.value = false
    }
  }

  async function runOutlineNavigation(label, read) {
    if (!ports.current.value) return false
    const generation = ++ports.outlineNavigationGeneration
    const request = ports.workspaceRequests.capture(ports.current.value)
    const isCurrent = () =>
      generation === ports.outlineNavigationGeneration &&
      ports.workspaceRequests.isCurrent(request, ports.current.value)
    let isSourceCurrent = isCurrent
    ports.retryOutlineOpen = () => runOutlineNavigation(label, read)
    ports.outlineOpenError.value = ''
    try {
      if (!ports.worldMapWorkspace.canLeave() || ports.modelSettingsDirty.value) return false
      if (!(await prepareOutlineLeave()) || !(await ports.flushPlannedChapterSave()) || !isCurrent()) return false
      if (ports.active.value === 'desk' && !(await ports.flushChapterSaveSafely())) return false
      if (!isCurrent()) return false
      const sourceDraft = outlineDraftSnapshot()
      const sourceManuscript = ports.active.value === 'desk' ? {
        title: ports.chapterTitle.value, content: ports.chapterContent.value,
        chapterId: ports.selectedId.value, editor: ports.manuscriptEditor.value
      } : null
      isSourceCurrent = () => isCurrent() && (!sourceManuscript || (
        ports.active.value === 'desk' && ports.selectedId.value === sourceManuscript.chapterId &&
        ports.manuscriptEditor.value === sourceManuscript.editor
      ))
      ports.outlineLoading.value = `正在打开${label}…`
      const commit = await read()
      if (!isSourceCurrent()) return false
      if (sourceManuscript) {
        await sourceManuscript.editor?.flush?.()
        if (!isSourceCurrent()) return false
        if (!isSameManuscriptDraft(sourceManuscript, { title: ports.chapterTitle.value, content: ports.chapterContent.value }))
          throw new Error('当前正文有新修改，已保留输入，请重试打开。')
      }
      if (sourceDraft !== outlineDraftSnapshot()) throw new Error('当前大纲有新修改，已保留草稿，请重试打开。')
      if (ports.active.value === 'timeline' && ports.timelineMode.value === 'map') ports.worldMapWorkspace.cancelRead()
      ports.editorFocusMode.value = false
      commit()
      ports.active.value = 'outline'
      void ports.outlineStorageFeedback.refresh()
      return true
    } catch (error) {
      if (isSourceCurrent()) {
        ports.outlineOpenError.value = `${label}未打开：${error?.message || '读取失败，请重试。'}`
        ports.notice(ports.outlineOpenError.value)
      }
      return false
    } finally {
      if (isCurrent()) ports.outlineLoading.value = ''
    }
  }

  async function openPlanningVolumeCreator() {
    if (!(await prepareOutlineLeave()) || !(await ports.flushPlannedChapterSave())) return
    ports.volumeDraft.value = ''
    ports.outlineVolumeDialog.value?.showModal()
  }

  async function submitPlanningVolume() {
    try {
      await createOutlineVolume()
      if (!ports.volumeDraft.value) ports.outlineVolumeDialog.value?.close()
    } catch {
      /* guard retains the form and explains the error */
    }
  }

  async function ensureChapterAssignedToVolume(chapterId, preferredVolume = null) {
    if (!chapterId || !ports.current.value) return
    const placements = ports.outlinePlanning.value?.chapterPlacements ?? []
    const existing = placements.find((item) => Number(item.chapterId) === Number(chapterId))
    let targetVolume =
      existing?.volume ||
      (Number.isInteger(preferredVolume) && preferredVolume > 0 ? preferredVolume : null) ||
      ports.selectedVolume.value ||
      ports.outlinePlanning.value?.volumes?.[0]?.volume ||
      null
    if (!targetVolume) {
      ports.outlinePlanning.value = await ports.desktop.outlines.createVolume('第一卷')
      targetVolume = ports.outlinePlanning.value?.volumes?.[0]?.volume || 1
    }
    const loadedVol = await ports.desktop.outlines.get(targetVolume).catch(() => null)
    if (!loadedVol?.currentVersionId) {
      await ports.desktop.outlines.update(targetVolume, loadedVol?.content ?? '')
    }
    if (!existing?.volume) {
      ports.outlinePlanning.value = await ports.desktop.outlines.placeChapter(chapterId, targetVolume)
    }
  }

  async function createPlanningChapter(volume = null) {
    if (!(await prepareOutlineLeave()) || !(await ports.flushPlannedChapterSave())) return
    const previousId = ports.selectedId.value
    const fallbackVolume =
      (Number.isInteger(volume) && volume > 0 ? volume : null) ||
      ports.selectedVolume.value ||
      ports.outlinePlanning.value?.volumes?.at(-1)?.volume ||
      null
    try {
      await ports.newChapter(fallbackVolume)
      if (ports.selectedId.value !== previousId && ports.selectedId.value) {
        await ensureChapterAssignedToVolume(ports.selectedId.value, fallbackVolume)
        ports.active.value = 'outline'
        ports.outlineMode.value = 'chapter'
        await ports.refreshWorkflow()
      }
    } catch {
      /* guard preserves the current draft */
    }
  }

  function insertOutlineTemplate(text) {
    if (!ports.outlineEditor.value?.insertText(text)) ports.notice('请先选择可编辑的大纲，并完成当前中文输入。')
  }

  async function saveOutline() {
    if (!ports.current.value) return
    const request = ports.workspaceRequests.capture(ports.current.value),
      content = ports.totalOutline.value
    const result = await saveDocument('total', request, async () => {
      const reviewed = ports.outlineEditor?.value?.saveReviewedDraft ? await ports.outlineEditor.value.saveReviewedDraft({ content }) : null
      return reviewed ? { success: true, volume: 'total', content: reviewed.snapshot.content } : ports.desktop.outlines.update('total', content)
    })
    if (!result || !ports.workspaceRequests.isCurrent(request, ports.current.value)) return
    // Review receipts confirm content, not the ordinary save's storage fields.
    if (result.storageMode) ports.outlineStorageFeedback.record('total', result)
    else void ports.outlineStorageFeedback.refresh()
    ports.lastSavedTotalOutline.value = result.content
    ports.notice(ports.totalOutline.value === result.content ? '总纲已保存' : '已保存提交的总纲，后续输入仍待保存')
    await ports.refreshWorkflow()
  }

  async function openVolumeOutline(volume) {
    if (!volume) return ports.selectWorkspaceLeaf('volume-outline')
    if (
      ports.active.value === 'outline' &&
      ports.outlineMode.value === 'volume' &&
      ports.selectedVolume.value === volume
    ) {
      invalidateOutlineRead()
      return true
    }
    return runOutlineNavigation(`第 ${volume} 卷`, async () => {
      const loaded = await ports.desktop.outlines.get(volume)
      return () => {
        ports.selectedVolume.value = volume
        ports.volumeOutline.value = loaded.content
        ports.lastSavedVolumeOutline.value = loaded.content
        ports.outlineMode.value = 'volume'
      }
    })
  }


  async function saveVolumeOutline() {
    if (!ports.selectedVolume.value) return ports.notice('请先选择一个篇卷')
    if (!ports.current.value) return
    const request = ports.workspaceRequests.capture(ports.current.value),
      volume = ports.selectedVolume.value,
      content = ports.volumeOutline.value
    const result = await saveDocument(`volume:${volume}`, request, async () => {
      const reviewed = ports.outlineEditor?.value?.saveReviewedDraft ? await ports.outlineEditor.value.saveReviewedDraft({ content }) : null
      return reviewed ? { success: true, volume, content: reviewed.snapshot.content } : ports.desktop.outlines.update(volume, content)
    })
    if (!result || !ports.workspaceRequests.isCurrent(request, ports.current.value)) return
    if (result.storageMode) ports.outlineStorageFeedback.record(`volume:${volume}`, result)
    else void ports.outlineStorageFeedback.refresh()
    if (ports.selectedVolume.value === volume) ports.lastSavedVolumeOutline.value = result.content
    ports.notice(`第 ${volume} 卷卷纲已保存`)
    await ports.refreshWorkflow()
  }

  async function acknowledgePlanningReview() {
    if (!ports.planningOutlineReview.value || ports.planningOutlineReview.value.status === 'clear') return
    if (ports.planningOutlineDirty.value) return ports.notice('大纲有尚未保存的改动，请先保存再记录')
    const scope = ports.outlineMode.value === 'total' ? 'total' : ports.selectedVolume.value
    if (!scope) return ports.notice('请先选择一个篇卷')
    ports.outlinePlanning.value = await ports.guard(
      () => ports.desktop.outlines.acknowledgeReview(scope),
      '已记录为当前版本的已知提示；内容变化后会自动重新预审'
    )
    await ports.refreshWorkflow()
  }

  async function confirmPlanningOutline() {
    if (!ports.planningOutlineApproval.value) return
    if (ports.planningOutlineDirty.value) return ports.notice('大纲有尚未保存的改动，请先保存再确认')
    const scope = ports.outlineMode.value === 'total' ? 'total' : ports.selectedVolume.value
    if (!scope) return ports.notice('请先选择一个篇卷')
    ports.outlinePlanning.value = await ports.guard(
      () => ports.desktop.outlines.confirmPlanning(scope),
      scope === 'total' ? '当前总纲版本已正式确认' : `第 ${scope} 卷卷纲已正式确认`
    )
    await ports.refreshWorkflow()
  }

  async function saveChapterOutline() {
    if (ports.chapterOrderIssue.value) return ports.notice('章节顺序账本待核对，暂不能保存章节大纲')
    if (!ports.selectedId.value) return ports.notice('请先建立或选择一个章节')
    if (!ports.current.value) return
    const chapterId = ports.selectedId.value
    const request = ports.workspaceRequests.capture(ports.current.value)
    const content = ports.chapterOutline.value
    const result = await saveDocument(`chapter:${chapterId}`, request, async () => {
      await ensureChapterAssignedToVolume(chapterId)
      const reviewed = ports.outlineEditor?.value?.saveReviewedDraft ? await ports.outlineEditor.value.saveReviewedDraft({ content }) : null
      return reviewed ? { chapterId, content: reviewed.snapshot.content } : ports.desktop.chapterOutlines.update(chapterId, content)
    }, '当前章纲已保存')
    if (!result || !ports.workspaceRequests.isCurrent(request, ports.current.value) || ports.selectedId.value !== chapterId) return
    if (result.storageMode) ports.outlineStorageFeedback.record(`chapter:${chapterId}`, result)
    else void ports.outlineStorageFeedback.refresh()
    ports.lastSavedChapterOutline.value = result.content
    await ports.refreshWorkflow()
  }

  async function acceptRecoveredChapterOutline({ workItemId, chapterId, draft, result }) {
    if (ports.current.value?.id !== workItemId || ports.selectedId.value !== chapterId) return
    if (ports.chapterOutline.value === draft) ports.chapterOutline.value = result.outline.content
    ports.lastSavedChapterOutline.value = result.outline.content
    ports.outlineStorageFeedback.record(`chapter:${chapterId}`, {
      storageMode: 'sqlite',
      mirrorStatus: result.outline.mirrorStatus
    })
    await ports.refreshWorkflow()
  }

  async function confirmChapterOutline() {
    if (ports.chapterOrderIssue.value) return ports.notice('章节顺序账本待核对，暂不能确认章节契约')
    if (!ports.selectedId.value) return ports.notice('请先建立或选择一个章节')
    if (ports.chapterOutlineDirty.value) return ports.notice('章纲有尚未保存的改动，请先保存再确认')
    ports.outlinePlanning.value = await ports.guard(
      () => ports.desktop.outlines.confirmChapter(ports.selectedId.value),
      '当前版本章纲已审核确认，正文生成门禁已开启'
    )
    await ports.refreshWorkflow()
  }

  async function setChapterPlacement(value) {
    if (ports.chapterOrderIssue.value) return ports.notice('章节顺序账本待核对，暂不能调整章节归卷')
    if (!ports.selectedId.value) return ports.notice('请先建立或选择一个章节')
    const volume = value === 'unassigned' ? null : Number(value)
    ports.outlinePlanning.value = await ports.guard(
      () => ports.desktop.outlines.placeChapter(ports.selectedId.value, volume),
      volume ? `当前章已归入第 ${volume} 卷` : '当前章已设为待归卷'
    )
    await ports.refreshWorkflow()
  }


  function chapterPosition(chapterId) {
    return ports.chapters.value.find((item) => item.id === chapterId)?.position || chapterId
  }

  async function reorderSelectedChapter(value) {
    if (ports.chapterOrderIssue.value) return ports.notice('章节顺序账本待核对，暂不能调整章序')
    if (!ports.selectedId.value) return
    const position = Number(value)
    if (position === ports.selectedChapterPosition.value) return
    await ports.flushChapterSave()
    ports.chapters.value = await ports.guard(
      () => ports.desktop.chapters.reorder(ports.selectedId.value, position),
      `当前章已移到第 ${position} 位`
    )
    await ports.refreshWorkflow()
  }

  function eventVolume(eventId) {
    return ports.outlinePlanning.value.volumes.find((volume) => volume.eventIds.includes(eventId)) || null
  }

  function eventPlacementValue(eventId) {
    const chapter = ports.outlinePlanning.value.eventChapterPlacements.find((item) => item.eventId === eventId)
    if (chapter) return `chapter:${chapter.chapterId}`
    const volume = eventVolume(eventId)
    if (volume) return String(volume.volume)
    return ports.outlinePlanning.value.assignedEventIds.includes(eventId) ? 'total' : 'unassigned'
  }

  function eventPlacementLabel(eventId) {
    const chapter = ports.outlinePlanning.value.eventChapterPlacements.find((item) => item.eventId === eventId)
    if (chapter) return `已入第 ${chapterPosition(chapter.chapterId)} 章契约`
    const volume = eventVolume(eventId)
    if (volume) return `已归第 ${volume.volume} 卷`
    return ports.outlinePlanning.value.assignedEventIds.includes(eventId) ? '已入总纲 · 待分卷' : '待入总纲'
  }

  async function setEventPlacement(eventId, value) {
    if (value === 'unassigned')
      ports.outlinePlanning.value = await ports.guard(
        () => ports.desktop.outlines.unassignEvent(eventId),
        '事件已移出总纲'
      )
    else if (value === 'total') {
      const assigned = ports.outlinePlanning.value.assignedEventIds.includes(eventId)
      ports.outlinePlanning.value = await ports.guard(
        () =>
          assigned ? ports.desktop.outlines.placeEvent(eventId, null) : ports.desktop.outlines.assignEvent(eventId),
        '事件已纳入总纲，等待分卷'
      )
    } else if (value.startsWith('chapter:')) {
      const chapterId = Number(value.slice('chapter:'.length))
      ports.outlinePlanning.value = await ports.guard(
        () => ports.desktop.outlines.placeEventInChapter(eventId, chapterId),
        `事件已进入第 ${chapterPosition(chapterId)} 章契约`
      )
    } else
      ports.outlinePlanning.value = await ports.guard(
        () => ports.desktop.outlines.placeEvent(eventId, Number(value)),
        `事件已归入第 ${value} 卷`
      )
    await ports.refreshWorkflow()
  }

  async function createOutlineVolume() {
    const title = ports.volumeDraft.value.trim()
    if (!title) return ports.notice('请先填写卷名')
    ports.outlinePlanning.value = await ports.guard(() => ports.desktop.outlines.createVolume(title), '新篇卷已建立')
    ports.volumeDraft.value = ''
    const created = ports.outlinePlanning.value?.volumes?.at(-1)
    if (created) {
      const loadedVol = await ports.desktop.outlines.get(created.volume).catch(() => null)
      if (!loadedVol?.currentVersionId) {
        await ports.desktop.outlines.update(created.volume, loadedVol?.content ?? '').catch(() => null)
      }
    }
    await ports.refreshWorkflow()
    if (created) await openVolumeOutline(created.volume)
  }

  async function renameOutlineVolume(volume, title) {
    const normalized = String(title || '').trim()
    const existing = ports.outlinePlanning.value.volumes.find((item) => item.volume === volume)
    if (!normalized) {
      ports.notice('卷名不能为空')
      await ports.refreshWorkflow()
      return
    }
    if (existing?.title === normalized) return
    ports.outlinePlanning.value = await ports.guard(
      () => ports.desktop.outlines.renameVolume(volume, normalized),
      `第 ${volume} 卷卷名已更新`
    )
    await ports.refreshWorkflow()
  }

  async function generateChapterOutline() {
    if (ports.chapterOrderIssue.value) return ports.notice('章节顺序账本待核对，暂不能生成章节大纲')
    if (!ports.selectedId.value) return ports.notice('请先建立或选择一个章节')
    const result = await ports.guard(
      () => ports.desktop.planning.generateChapterStory(ports.selectedId.value),
      '章纲已生成，请确认后保存'
    )
    ports.chapterOutline.value = result.content
    ports.outlineMode.value = 'chapter'
  }

  async function deleteOutlineVolume(volume) {
    const target = ports.outlinePlanning.value.volumes.find((item) => item.volume === volume)
    if (!target) return
    try {
      ports.outlinePlanning.value = await ports.guard(
        () => ports.desktop.outlines.deleteVolume(volume),
        `第 ${volume} 卷已移入「最近删除」，可随时恢复`
      )
    } catch {
      // 卷里还有章节或正式事件时后端会拒绝；提示已由 guard 给出。
      return
    }
    await ports.refreshWorkflow()
  }

  async function restoreOutlineVolume(volume) {
    try {
      ports.outlinePlanning.value = await ports.guard(
        () => ports.desktop.outlines.restoreVolume(volume),
        `第 ${volume} 卷已恢复`
      )
    } catch {
      return
    }
    await ports.refreshWorkflow()
  }

  async function deletePlannedChapterOutline(chapterId) {
    try {
      ports.outlinePlanning.value = await ports.guard(
        () => ports.desktop.outlines.deletePlannedChapter(chapterId),
        '这条章纲已移入「最近删除」，可随时恢复'
      )
    } catch {
      return
    }
    await ports.refreshWorkflow()
  }

  async function restorePlannedChapterOutline(chapterId) {
    try {
      ports.outlinePlanning.value = await ports.guard(
        () => ports.desktop.outlines.restorePlannedChapter(chapterId),
        '章纲已恢复'
      )
    } catch {
      return
    }
    await ports.refreshWorkflow()
  }

  return {
    invalidateOutlineRead,
    outlineDraftSnapshot,
    resolveOutlineLeaveChoice,
    prepareOutlineLeave,
    runOutlineNavigation,
    openPlanningVolumeCreator,
    submitPlanningVolume,
    createPlanningChapter,
    insertOutlineTemplate,
    saveOutline,
    openVolumeOutline,
    saveVolumeOutline,
    acknowledgePlanningReview,
    confirmPlanningOutline,
    saveChapterOutline,
    acceptRecoveredChapterOutline,
    confirmChapterOutline,
    setChapterPlacement,
    chapterPosition,
    reorderSelectedChapter,
    eventVolume,
    eventPlacementValue,
    eventPlacementLabel,
    setEventPlacement,
    createOutlineVolume,
    renameOutlineVolume,
    deleteOutlineVolume,
    restoreOutlineVolume,
    deletePlannedChapterOutline,
    restorePlannedChapterOutline,
    generateChapterOutline
  }
}
