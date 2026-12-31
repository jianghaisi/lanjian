import { createRunGuard } from '../../../shared/ai-task/run-guard'
import { nextTick } from 'vue'
// Explicit live ports preserve the existing book/request scope and draft ownership.
export function createPlanningGenerationActions(ports) {
  function captureBook() {
    const path = ports.current.value?.path, generation = ports.workspaceRefreshGeneration
    return () => ports.current.value?.path === path && ports.workspaceRefreshGeneration === generation
  }
  // 丢弃、恢复、取消或重新开始都会让旧轮询与迟到结果失效。
  const planningRuns = createRunGuard()

  async function recoverFailedPlanningDraft() {
    const raw = ports.planningJob.value?.rawResult
    if (!raw) {
      ports.notice('这次失败没有可恢复的模型原文，只能重新生成；正式内容没有改变')
      return
    }
    let recovered = ''
    try {
      const record = JSON.parse(raw)
      let candidate = record?.recovery ? JSON.parse(record.recovery) : record?.candidate
      if ((!candidate?.title || !candidate?.content) && record?.original) candidate = JSON.parse(record.original)
      if (candidate?.candidate) candidate = candidate.candidate
      recovered = typeof candidate?.content === 'string' ? candidate.content : ''
    } catch {
      recovered = raw
    }
    if (!recovered.trim()) {
      ports.notice('这次失败没有可恢复的正文，只能重新生成；正式内容没有改变')
      return
    }
    ports.planningRecoveryDraft.value = { title: '待恢复的谋篇候选', content: recovered }
    planningRuns.invalidate()
    clearPlanningPoll()
    ports.planningJob.value = null
    ports.planningStartState.value = 'idle'
    ports.planningProgressVisible.value = false
    ports.planningStartError.value = ''
    ports.outlineMode.value = 'total'
    ports.active.value = 'outline'
    await ports.selectWorkspaceLeaf('total-outline')
    ports.totalOutline.value = recovered
    ports.notice('失败候选已放入总纲编辑器；未自动保存，请核对后手动保存')
  }

  function discardFailedPlanningDraft() {
    planningRuns.invalidate()
    clearPlanningPoll()
    ports.planningJob.value = null
    ports.planningRecoveryDraft.value = null
    ports.planningStartError.value = ''
    ports.planningStartState.value = 'idle'
    ports.planningProgressVisible.value = false
    ports.notice('已丢弃失败候选；正式设定与大纲没有改变')
  }

  /** 把失败原因与可恢复原文交给智能助笔，由作者在对话里决定怎么改。 */
  async function handoffFailedPlanningDraft() {
    const job = ports.planningJob.value
    if (!job) return
    const reason = job.error?.message?.trim() || '这次生成没有给出原因'
    const stage = job.stage === 'volumePlan' ? '卷名候选' : job.stage === 'chapterDetail' ? '详细章纲' : '总纲'
    const raw = job.rawResult || ''
    const prompt = [
      `刚才的${stage}生成失败了，请你帮我处理这次失败。`,
      `失败原因：${reason}`,
      raw ? `失败时保留的模型原文如下，请基于它判断问题并给出可直接采用的完整结果：` : '这次失败没有保留模型原文。',
      raw
    ].filter(Boolean).join('\n\n')
    if (!ports.assistantOpen || !ports.globalAssistantHost) {
      ports.notice('智能助笔当前不可用，请稍后重试')
      return
    }
    ports.planningProgressVisible.value = false
    ports.assistantOpen.value = true
    await ports.globalAssistantHost.value?.compose(prompt)
  }

  function applyPlanningRecoveryDraft() {
    const recovery = ports.planningRecoveryDraft.value
    if (!recovery) return
    ports.totalOutline.value = recovery.content
    ports.planningRecoveryDraft.value = null
    ports.notice('失败候选已放入总纲编辑器；未自动保存，请核对后手动保存。')
  }

  function openPlanningConfig() {
    if (ports.planningRunning.value) return
    if (ports.planningDraft.value) {
      ports.notice('已有 AI 总纲候选；请先在创作筹备中核对并决定是否采用。')
      return
    }
    ports.planningStartError.value = ''
    ports.planningConfigOpen.value = true
  }

  function clearPlanningPoll() {
    if (ports.planningPollTimer) window.clearTimeout(ports.planningPollTimer)
    ports.planningPollTimer = null
  }

  function showPlanningStartError(message) {
    const now = new Date().toISOString()
    ports.planningStartState.value = 'failed'
    ports.planningStartError.value = message
    ports.planningProgressVisible.value = true
    ports.planningJob.value = {
      id: 'planning-start-failed', workItemId: ports.current.value?.path || '', status: 'failed', stage: 'totalOutline',
      progress: { completed: 0, total: 1, message: '总纲任务未能启动' }, startedAt: now, completedAt: now,
      error: { code: 'GENERATION_FAILED', message, stage: 'totalOutline' }
    }
  }

  async function startAutomaticPlanning(mode = 'replace') {
    if (ports.planningRunning.value || ['saving-profile', 'starting'].includes(ports.planningStartState.value)) return
    if (!ports.bookProfile.value.genre?.trim()) {
      showPlanningStartError('请先选择作品题材，再开始 AI 生成。手写总纲不受影响。')
      return
    }
    if (!Number.isSafeInteger(ports.bookProfile.value.plannedVolumes) || ports.bookProfile.value.plannedVolumes < 1 || ports.bookProfile.value.plannedVolumes > 100) {
      showPlanningStartError('计划卷数须为 1 到 100。手写总纲不受影响。')
      return
    }
    const isBookCurrent = captureBook(), request = ports.workspaceRequests.capture(ports.current.value), run = planningRuns.begin()
    ports.planningProgressVisible.value = true
    const isCurrent = () => isBookCurrent() && run.isCurrent() && ports.workspaceRequests.isCurrent(request, ports.current.value)
    if (!(ports.ai.value.modelConfigured ?? ports.ai.value.apiKeyConfigured)) {
      showPlanningStartError('请先在模型设置中保存并测试模型连接')
      return
    }
    ports.planningStartState.value = 'saving-profile'
    ports.planningStartError.value = ''
    ports.planningJob.value = {
      id: 'planning-starting', workItemId: ports.current.value.path, status: 'running', stage: 'totalOutline',
      progress: { completed: 0, total: 1, message: '正在启动 AI 总纲任务' }, startedAt: new Date().toISOString()
    }
    try {
      await ports.guard(() => ports.desktop.workspace.saveBookProfile(ports.plainDto(ports.bookProfile.value)))
      if (!isCurrent()) return
      ports.planningStartState.value = 'starting'
      const result1 = await ports.guard(() => ports.desktop.planning.start(), '自动谋篇已经开始')
      if (!isCurrent()) return
      ports.planningJob.value = result1
      ports.planningStartState.value = result1.status === 'running' ? 'running' : result1.status
      ports.planningProgressVisible.value = true
      pollAutomaticPlanning()
    } catch (error) {
      if (!isCurrent()) return
      ports.planningStartState.value = 'failed'
      ports.planningStartError.value = error?.message || '自动谋篇未能开始，请重试'
      if (ports.planningJob.value?.id === 'planning-starting') {
        ports.planningJob.value = {
          ...ports.planningJob.value,
          status: 'failed',
          progress: { completed: 0, total: 1, message: '总纲任务未能启动' },
          error: { code: error?.code || 'GENERATION_FAILED', message: ports.planningStartError.value, stage: 'totalOutline' }
        }
        ports.planningProgressVisible.value = true
      }
    }
  }

  async function handleTotalOutlineAi() {
    if (!ports.current.value) return
    if (ports.planningRunning.value) {
      ports.planningProgressVisible.value = true
      return
    }
    if ((ports.totalOutline?.value || '').trim()) {
      ports.planningOutlineChoiceOpen.value = true
      return
    }
    void startAutomaticPlanning('replace')
  }

  /** 已有总纲：由作者选择覆盖、改写，或交给智能助笔继续修改。 */
  async function chooseTotalOutlineDraft(mode) {
    ports.planningOutlineChoiceOpen.value = false
    if (mode === 'assistant') {
      ports.assistantOpen.value = true
      await nextTick()
      const host = ports.globalAssistantHost?.value
      if (typeof host?.compose !== 'function') {
        ports.notice('智能助笔尚未就绪；侧栏已打开，请稍后重试')
        return false
      }
      await host.compose('请基于当前总纲继续修改，不要覆盖原稿。请先分析当前总纲的问题，再给出可直接应用的修改建议：')
      return true
    }
    void startAutomaticPlanning(mode)
  }

  async function typewriterReplace(target, text, isCurrent) {
    target.value = ''
    const step = Math.max(4, Math.ceil(text.length / 80))
    for (let offset = 0; offset < text.length; offset += step) {
      if (!isCurrent()) return false
      target.value = text.slice(0, Math.min(text.length, offset + step))
      await new Promise(resolve => window.setTimeout(resolve, 18))
    }
    return true
  }
  async function startVolumePlan() {
    if (ports.planningRunning.value || !ports.current.value) return
    if (!ports.totalOutline.value.trim()) return ports.notice('请先保存总纲，再生成卷名候选')
    const bookPath = ports.current.value?.path, run = planningRuns.begin()
    const isCurrent = () => ports.current.value?.path === bookPath && run.isCurrent()
    ports.planningProgressVisible.value = true
    ports.planningStartError.value = ''
    ports.planningStartState.value = 'starting'
    // Show the progress dialog immediately; the real job snapshot replaces
    // this placeholder as soon as the main process returns its task id.
    ports.planningJob.value = {
      id: 'volume-plan-starting', workItemId: bookPath, status: 'running', stage: 'volumePlan',
      progress: { completed: 0, total: 5, message: '正在启动卷名候选任务' }, startedAt: new Date().toISOString()
    }
    try {
      const result = await ports.desktop.planning.startVolumePlan()
      // Keep the task visible even if the workspace refresh counter advances
      // while the IPC request is in flight; the book path and task ID remain
      // the authoritative scope for this background operation.
      if (!isCurrent()) return
      ports.planningJob.value = result
      ports.planningStartState.value = result.status === 'running' ? 'running' : result.status
      pollAutomaticPlanning(true)
    } catch (error) {
      if (!isCurrent()) return
      ports.planningStartState.value = 'failed'
      ports.planningJob.value = { ...ports.planningJob.value, status: 'failed', progress: { completed: 0, total: 5, message: '卷名候选生成未能开始' }, error: { code: 'GENERATION_FAILED', stage: 'volumePlan', message: error?.message || '卷名候选生成未能开始' } }
    }
  }

  function pollAutomaticPlanning(stableBook = false) {
    clearPlanningPoll()
    if (!ports.planningJob.value || ports.planningJob.value.status !== 'running') return
    const bookPath = ports.current.value?.path, isBookCurrent = captureBook(), request = ports.workspaceRequests.capture(ports.current.value), run = planningRuns.capture(), jobId = ports.planningJob.value.id
    const isCurrent = () => (stableBook ? ports.current.value?.path === bookPath && run.isCurrent() : isBookCurrent() && run.isCurrent() && ports.workspaceRequests.isCurrent(request, ports.current.value)) && ports.planningJob.value?.id === jobId
    ports.planningPollTimer = window.setTimeout(async () => {
      if (!isCurrent()) return
      try {
        const result1 = await ports.desktop.planning.job(jobId)
        if (!isCurrent()) return
        if (result1.stage === 'volumePlan' || result1.stage === 'totalOutline') {
          if (ports.planningGenerationPreview) ports.planningGenerationPreview.value = result1.preview || null
        } else if (ports.planningDetailGenerationPreview) ports.planningDetailGenerationPreview.value = result1.preview || null
        if (result1.stage === 'volumePlan') ports.planningStartError.value = ''
        if (result1.status === 'completed') {
          const result2 = await ports.desktop.planning.draft()
          if (!isCurrent()) return
          ports.planningDraft.value = result2
          ports.planningDraftSaveState.value = 'saved'
          ports.planningStartState.value = 'completed'
          if (result1.stage === 'volumePlan') {
            await ports.refreshWorkflow?.()
            if (!isCurrent()) return
            await ports.openVolumeOutline?.(1)
            if (!isCurrent()) return
            // Keep the completed task available until its progress dialog is closed.
          } else if (result2?.totalOutline?.content) {
            // 总纲生成完成，直接写入编辑器并保存，不需要"采用"步骤。
            const existing = (ports.totalOutline?.value || '').trim()
            const typed = await typewriterReplace(ports.totalOutline, result2.totalOutline.content, isCurrent)
            if (!typed) return
            await ports.saveOutline()
            await ports.desktop.planning.discardDraft().catch(() => undefined)
            ports.planningDraft.value = null
            const action = !existing ? '已写入并保存' : mode === 'append' ? '已改写并保存' : '已覆盖并保存'
            ports.notice(`AI 总纲${action}`)
          }
        }
        if (result1.status === 'failed') {
          ports.planningStartState.value = 'failed'
          if (result1.stage !== 'volumePlan') {
            ports.planningStartError.value = result1.error?.message || '自动谋篇未完成'
          }
        }
        if (result1.status === 'running') pollAutomaticPlanning(stableBook)
      } catch (error) {
        if (!isCurrent()) return
        clearPlanningPoll()
        if (ports.planningJob.value?.stage === 'volumePlan') {
          ports.planningStartError.value = error?.message || '卷名任务状态暂时无法读取，正在重新读取'
          pollAutomaticPlanning(true)
        } else {
          ports.planningJob.value = null
          ports.planningStartState.value = 'failed'
          ports.planningStartError.value = error?.message || '自动谋篇任务已经结束'
        }
      }
    }, 500)
  }

  async function cancelAutomaticPlanning(announce = true) {
    const isBookCurrent = captureBook(), request = ports.current.value && ports.workspaceRequests.capture(ports.current.value), job = ports.planningJob.value
    if (!job || job.status !== 'running') return
    planningRuns.invalidate()
    clearPlanningPoll()
    ports.planningStartState.value = 'cancelling'
    try {
      const result1 = await ports.desktop.planning.cancel(job.id)
      if (!isBookCurrent() || !ports.workspaceRequests.isCurrent(request, ports.current.value) || ports.planningJob.value?.id !== job.id) return
      ports.planningJob.value = result1
      if (ports.planningGenerationPreview) ports.planningGenerationPreview.value = null
      ports.planningStartState.value = result1.status === 'cancelled' ? 'cancelled' : result1.status
      if (announce && job.stage !== 'volumePlan') ports.notice('自动谋篇已停止，正式设定与大纲没有改变')
    } catch (error) {
      if (!isBookCurrent() || !ports.workspaceRequests.isCurrent(request, ports.current.value) || ports.planningJob.value?.id !== job.id) return
      ports.planningStartState.value = 'failed'
      ports.planningStartError.value = error?.message || '停止自动谋篇失败'
    }
  }

  async function discardPlanningProposal() {
    await cancelPlanningChapterDetail(false)
    planningRuns.invalidate()
    clearPlanningPoll()
    clearPlanningDraftSave()
    await ports.guard(() => ports.desktop.planning.discardDraft())
    ports.planningJob.value = null
    ports.planningDraft.value = null
    ports.planningRecoveryDraft.value = null
    if (ports.planningGenerationPreview) ports.planningGenerationPreview.value = null
    ports.planningAdoptionPreview.value = null
    ports.planningVolumeStructurePreview.value = null
    ports.planningVolumeOutlinePreview.value = null
    ports.planningCharacterSeedPreview.value = null
    ports.planningWorldSeedPreview.value = null
    ports.planningPowerSystemPreview.value = null
    ports.planningCheatSystemPreview.value = null
    ports.planningDraftSaveState.value = 'saved'
    ports.notice('候选已经放弃，正式设定与大纲没有改变')
  }

  async function recoverDamagedPlanningDraft() {
    const issue = ports.workspaceBootstrapIssues.value.find((item) => item.id === 'planningDraftUnreadable')
    if (!issue || ports.busy.value) return
    if (!window.confirm('保留损坏候选的原文件，并把它移到本书恢复目录后重新开始谋篇？正式设定、大纲和正文不会改变。'))
      return
    const result = await ports.guard(() => ports.desktop.planning.recoverDamagedDraft())
    ports.workspaceBootstrapIssues.value = ports.workspaceBootstrapIssues.value.filter((item) => item.id !== issue.id)
    ports.planningDraft.value = null
    ports.notice(`损坏候选已原样保留在 ${result.recoveryRelativePath}，现在可以重新开始谋篇`)
  }

  async function recoverDamagedPromptProfile() {
    const issue = ports.workspaceBootstrapIssues.value.find((item) => item.id === 'promptProfileUnreadable')
    if (!issue || ports.busy.value) return
    if (
      !window.confirm(
        '保留损坏提示词的原文件，并把它移到本书恢复目录？恢复后将使用当前题材的内置提示词，正文、设定与大纲不会改变。'
      )
    )
      return
    const result = await ports.guard(() => ports.desktop.workspace.recoverDamagedPromptProfile())
    ports.promptProfile.value = await ports.guard(() => ports.desktop.workspace.getPromptProfile())
    ports.workspaceBootstrapIssues.value = ports.workspaceBootstrapIssues.value.filter((item) => item.id !== issue.id)
    ports.notice(`损坏提示词已原样保留在 ${result.recoveryRelativePath}，当前已恢复内置提示词`)
  }

  function clearPlanningDraftSave() {
    if (ports.planningDraftSaveTimer) window.clearTimeout(ports.planningDraftSaveTimer)
    ports.planningDraftSaveTimer = null
  }

  function schedulePlanningDraftSave() {
    clearPlanningDraftSave()
    if (!ports.planningDraft.value || ports.planningRunning.value) return
    ports.planningDraftEditVersion += 1
    ports.planningDraftSaveError = null
    ports.planningDraftSaveState.value = 'dirty'
    ports.planningDraftSaveTimer = window.setTimeout(() => {
      void persistPlanningDraft(false)
    }, 650)
  }

  async function persistPlanningDraft(rethrow = false) {
    clearPlanningDraftSave()
    if (!ports.planningDraft.value || ports.planningRunning.value) return
    const version = ports.planningDraftEditVersion
    const snapshot = ports.plainDto(ports.planningDraft.value)
    ports.planningDraftSaveState.value = 'saving'
    const operation = ports.planningDraftSaveQueue.then(() => ports.desktop.planning.saveDraft(snapshot))
    ports.planningDraftSaveQueue = operation.catch(() => undefined)
    try {
      // Keep the reactive object in place; replacing it with the returned clone would
      // look like another user edit and create an endless autosave loop.
      await operation
      if (ports.planningDraftEditVersion === version) ports.planningDraftSaveError = null
      ports.planningDraftSaveState.value = ports.planningDraftEditVersion === version ? 'saved' : 'dirty'
    } catch (error) {
      if (ports.planningDraftEditVersion === version) ports.planningDraftSaveError = error
      if (ports.planningDraftEditVersion === version) ports.planningDraftSaveState.value = 'error'
      ports.notice(error?.message || '谋篇候选保存失败')
      if (rethrow) throw error
    }
  }

  async function flushPlanningDraftSave() {
    if (ports.planningDraftSaveState.value === 'dirty' || ports.planningDraftSaveTimer) await persistPlanningDraft(true)
    await ports.planningDraftSaveQueue
    if (ports.planningDraftSaveError) throw ports.planningDraftSaveError
    if (ports.planningDraftSaveState.value === 'dirty') await persistPlanningDraft(true)
  }

  function markPlanningTotalEdited() {
    markPlanningDetailsStale('总纲或篇卷候选已变化；旧详细章纲只保留供比较。')
    if (!ports.planningDraft.value?.adoption) return
    delete ports.planningDraft.value.adoption.totalOutline
    delete ports.planningDraft.value.adoption.volumeStructure
    delete ports.planningDraft.value.adoption.volumeOutlines
  }

  function markPlanningVolumeStructureEdited() {
    markPlanningDetailsStale('总纲或篇卷候选已变化；旧详细章纲只保留供比较。')
    if (!ports.planningDraft.value?.adoption) return
    delete ports.planningDraft.value.adoption.volumeStructure
    delete ports.planningDraft.value.adoption.volumeOutlines
  }

  function markPlanningVolumeOutlineEdited(order) {
    markPlanningDetailsStale('总纲或篇卷候选已变化；旧详细章纲只保留供比较。')
    const adopted = ports.planningDraft.value?.adoption?.volumeOutlines
    if (!adopted) return
    ports.planningDraft.value.adoption.volumeOutlines = adopted.filter((item) => item.order !== order)
  }

  function invalidatePlanningOutlinesFromFoundation() {
    markPlanningDetailsStale('前置设定已变化；旧详细章纲只保留供比较。')
    if (!ports.planningDraft.value?.adoption) return
    delete ports.planningDraft.value.adoption.totalOutline
    delete ports.planningDraft.value.adoption.volumeStructure
    delete ports.planningDraft.value.adoption.volumeOutlines
  }

  function markPlanningDetailsStale(reason = '章节安排已变化；旧详细章纲只保留供比较。') {
    ports.planningDetailStatuses.value = ports.planningDetailStatuses.value.map((item) =>
      item.exists ? { ...item, stale: true, reason } : item
    )
  }

  function markPlanningChapterDetailEdited(chapterId) {
    if (ports.planningDraft.value?.adoption?.chapterOutlines) {
      ports.planningDraft.value.adoption.chapterOutlines = ports.planningDraft.value.adoption.chapterOutlines.filter(
        (item) => item.chapter !== chapterId
      )
    }
    schedulePlanningDraftSave()
  }

  function updatePlanningChapterDetailList(chapter, field, value) {
    chapter[field] = String(value || '')
      .split('\n')
      .map((item) => item.trim())
      .filter(Boolean)
    markPlanningChapterDetailEdited(chapter.chapter)
  }

  function clearPlanningDetailPoll() {
    if (ports.planningDetailPollTimer) window.clearTimeout(ports.planningDetailPollTimer)
    ports.planningDetailPollTimer = null
  }

  async function startPlanningChapterDetail(volume, mode = 'continue') {
    const isCurrent = captureBook()
    if (!ports.planningDraft.value || ports.planningDetailRunning.value) return
    try {
      await flushPlanningDraftSave()
      if (!isCurrent()) return
      const result1 = await ports.desktop.planning.startChapterDetail(
        ports.planningDraft.value.id,
        volume,
        mode
      )
      if (!isCurrent()) return
      ports.planningDetailJob.value = result1
      ports.notice(mode === 'overwrite' ? `第 ${volume} 卷详细章纲开始重新生成` : `第 ${volume} 卷详细章纲开始分批生成（已有章纲会保留）`)
      pollPlanningChapterDetail()
    } catch (error) {
      if (!isCurrent()) return
      ports.notice(error?.message || '详细章纲任务未能开始')
    }
  }

  /**
   * 生成完成后直接写入正式章纲，不再要求逐章点「预览采用」。
   * 已有正式正文的章节跳过，避免覆盖作者手写内容；复核未通过的卷在首行标注待复核。
   */
  async function autoAdoptChapterDetail() {
    const draft = ports.planningDraft.value
    const volume = ports.planningDetailJob.value?.volume
    if (!draft || !volume) return
    const detail = (draft.chapterDetails || []).find(item => item.volume === volume)
    if (!detail?.chapters?.length) return
    const reviewNote = ports.planningDetailJob.value?.reviewNote || ''
    let written = 0, skipped = 0
    for (const chapter of detail.chapters) {
      try {
        const preview = await ports.desktop.planning.previewChapterDetailAdoption(draft.id, chapter.chapter)
        // 已有正式正文时不覆盖：作者手写的内容优先。
        if (preview.current.exists) { skipped += 1; continue }
        const result = await ports.desktop.planning.adoptChapterDetail({
          proposalId: draft.id,
          chapterId: chapter.chapter,
          upstreamFingerprint: preview.upstreamFingerprint,
          candidateFingerprint: preview.candidateFingerprint,
          currentFingerprint: preview.currentFingerprint,
          ...(reviewNote ? { reviewNote } : {})
        })
        ports.suppressNextPlanningDraftSave = true
        ports.planningDraft.value = result.proposal
        written += 1
      } catch {
        skipped += 1
      }
    }
    ports.notice(written
      ? `第 ${volume} 卷章纲已写入正式章纲 ${written} 章${skipped ? `，跳过 ${skipped} 章（已有正文或写入冲突）` : ''}${reviewNote ? '；未通过复核的章纲已在开头标注待复核' : ''}`
      : `第 ${volume} 卷章纲已生成，但没有可写入的章节${skipped ? `（${skipped} 章已有正文或写入冲突）` : ''}`)
    if (ports.selectedId.value) {
      const saved = await ports.desktop.chapterOutlines.get(ports.selectedId.value)
      ports.chapterOutline.value = saved.content
      ports.lastSavedChapterOutline.value = saved.content
    }
  }

  /** 已有本卷章纲时先让作者选择：接着补后面的章节，还是整卷覆盖重新生成。 */
  function requestPlanningChapterDetail(volume) {
    const existing = ports.planningDraft.value?.chapterDetails?.find(item => item.volume === volume)?.chapters || []
    if (!existing.length) { void startPlanningChapterDetail(volume, 'continue'); return }
    ports.chapterDetailChoice.value = { volume, existing: existing.length }
  }

  async function choosePlanningChapterDetail(mode) {
    const choice = ports.chapterDetailChoice.value
    ports.chapterDetailChoice.value = null
    if (!choice) return
    await startPlanningChapterDetail(choice.volume, mode)
  }

  function pollPlanningChapterDetail() {
    clearPlanningDetailPoll()
    if (!ports.planningDetailJob.value || ports.planningDetailJob.value.status !== 'running') return
    const isCurrent = captureBook()
    ports.planningDetailPollTimer = window.setTimeout(async () => {
      if (!isCurrent()) return
      try {
        const result1 = await ports.desktop.planning.chapterDetailJob(ports.planningDetailJob.value.id)
        if (!isCurrent()) return
        ports.planningDetailGenerationPreview.value = result1.preview || null
        ports.planningDetailJob.value = result1
        if (ports.planningDetailJob.value.status === 'completed') {
          if (ports.planningDetailGenerationPreview) ports.planningDetailGenerationPreview.value = null
          ports.suppressNextPlanningDraftSave = true
          ports.planningDraft.value = ports.planningDetailJob.value.proposal
          ports.planningDraftSaveState.value = 'saved'
          const result2 = await ports.desktop.planning.chapterDetailStatuses(
            ports.planningDraft.value.id
          )
          if (!isCurrent()) return
          ports.planningDetailStatuses.value = result2
          // 生成完成后直接写入正式章纲，不再要求逐章点「预览采用」。
          await autoAdoptChapterDetail()
          if (!isCurrent()) return
        } else if (ports.planningDetailJob.value.status === 'failed') {
          if (ports.planningDetailGenerationPreview) ports.planningDetailGenerationPreview.value = null
          ports.notice(ports.planningDetailJob.value.error?.message || '详细章纲未完成')
        } else pollPlanningChapterDetail()
      } catch (error) {
        if (!isCurrent()) return
        clearPlanningDetailPoll()
        ports.planningDetailJob.value = null
        if (ports.planningDetailGenerationPreview) ports.planningDetailGenerationPreview.value = null
        ports.notice(error?.message || '详细章纲任务已经结束')
      }
    }, 500)
  }

  async function cancelPlanningChapterDetail(announce = true) {
    const isCurrent = captureBook()
    clearPlanningDetailPoll()
    if (!ports.planningDetailJob.value || ports.planningDetailJob.value.status !== 'running') return
    try {
      const result1 = await ports.desktop.planning.cancelChapterDetail(ports.planningDetailJob.value.id)
      if (!isCurrent()) return
      ports.planningDetailJob.value = result1
      if (ports.planningDetailGenerationPreview) ports.planningDetailGenerationPreview.value = null
      if (announce) ports.notice('详细章纲生成已停止，旧候选保持不变')
    } catch (error) {
      if (!isCurrent()) return
      if (announce) ports.notice(error?.message || '停止详细章纲失败')
    }
  }

  async function openPlanningChapterDetailAdoption(chapterId) {
    if (!ports.planningDraft.value || ports.planningAdoptionBusy.value) return
    ports.planningAdoptionBusy.value = true
    try {
      await flushPlanningDraftSave()
      ports.planningChapterDetailPreview.value = await ports.desktop.planning.previewChapterDetailAdoption(
        ports.planningDraft.value.id,
        chapterId
      )
    } catch (error) {
      ports.notice(error?.message || '详细章纲影响预览未能打开')
    } finally {
      ports.planningAdoptionBusy.value = false
    }
  }

  async function confirmPlanningChapterDetailAdoption() {
    if (!ports.planningChapterDetailPreview.value || ports.planningAdoptionBusy.value) return
    ports.planningAdoptionBusy.value = true
    try {
      const preview = ports.planningChapterDetailPreview.value
      const result = await ports.desktop.planning.adoptChapterDetail({
        proposalId: preview.proposalId,
        chapterId: preview.chapterId,
        upstreamFingerprint: preview.upstreamFingerprint,
        candidateFingerprint: preview.candidateFingerprint,
        currentFingerprint: preview.currentFingerprint
      })
      ports.suppressNextPlanningDraftSave = true
      ports.planningDraft.value = result.proposal
      ports.outlinePlanning.value = result.planning
      if (ports.selectedId.value === preview.chapterId) {
        const savedOutline = await ports.desktop.chapterOutlines.get(preview.chapterId)
        ports.chapterOutline.value = savedOutline.content
        ports.lastSavedChapterOutline.value = savedOutline.content
      }
      ports.planningChapterDetailPreview.value = null
      ports.notice(`第 ${preview.chapterId} 章已写入正式章纲`)
    } catch (error) {
      ports.notice(error?.message || '详细章纲未能采用')
    } finally {
      ports.planningAdoptionBusy.value = false
    }
  }

  function markPlanningCharacterSeedsEdited() {
    if (!ports.planningDraft.value?.adoption) return
    delete ports.planningDraft.value.adoption.characterSeeds
    invalidatePlanningOutlinesFromFoundation()
  }

  function markPlanningWorldSeedEdited() {
    if (!ports.planningDraft.value?.adoption) return
    delete ports.planningDraft.value.adoption.worldSeed
    invalidatePlanningOutlinesFromFoundation()
  }

  function markPlanningPowerSystemEdited() {
    if (!ports.planningDraft.value?.adoption) return
    delete ports.planningDraft.value.adoption.powerSystem
    invalidatePlanningOutlinesFromFoundation()
  }

  function markPlanningCheatSystemEdited() {
    if (!ports.planningDraft.value?.adoption) return
    delete ports.planningDraft.value.adoption.cheatSystem
    invalidatePlanningOutlinesFromFoundation()
  }

  return {
    clearPlanningPoll,
    openPlanningConfig,
    startAutomaticPlanning,
    startVolumePlan,
    handleTotalOutlineAi,
    chooseTotalOutlineDraft,
    pollAutomaticPlanning,
    cancelAutomaticPlanning,
    discardPlanningProposal,
    recoverFailedPlanningDraft,
    discardFailedPlanningDraft,
    handoffFailedPlanningDraft,
    applyPlanningRecoveryDraft,
    recoverDamagedPlanningDraft,
    recoverDamagedPromptProfile,
    clearPlanningDraftSave,
    schedulePlanningDraftSave,
    persistPlanningDraft,
    flushPlanningDraftSave,
    markPlanningTotalEdited,
    markPlanningVolumeStructureEdited,
    markPlanningVolumeOutlineEdited,
    invalidatePlanningOutlinesFromFoundation,
    markPlanningDetailsStale,
    markPlanningChapterDetailEdited,
    updatePlanningChapterDetailList,
    clearPlanningDetailPoll,
    autoAdoptChapterDetail,
    startPlanningChapterDetail,
    requestPlanningChapterDetail,
    choosePlanningChapterDetail,
    pollPlanningChapterDetail,
    cancelPlanningChapterDetail,
    openPlanningChapterDetailAdoption,
    confirmPlanningChapterDetailAdoption,
    markPlanningCharacterSeedsEdited,
    markPlanningWorldSeedEdited,
    markPlanningPowerSystemEdited,
    markPlanningCheatSystemEdited
  }
}
