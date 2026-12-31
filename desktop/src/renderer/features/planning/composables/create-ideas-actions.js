// Explicit live ports preserve the existing book/request scope and draft ownership.
export function createPlanningIdeasActions(ports) {
  function canLeaveIdeaDraft() {
    return !ports.ideaDraftDirty.value || window.confirm('这条灵感还有修改尚未保存。放弃修改并继续吗？')
  }

  function openIdea(idea, force = false) {
    if (!force && idea.id !== ports.selectedIdeaId.value && !canLeaveIdeaDraft()) return
    ports.selectedIdeaId.value = idea.id
    ports.ideaGenerationSource.value = idea.generationSource ?? null
    ports.creatingIdea.value = false
    ports.ideaDraft.value = { title: idea.title, content: idea.content, targetType: idea.targetType || '' }
    void loadIdeaSource(idea.generationSource)
    void refreshIdeaGenerations()
  }

  async function loadIdeaSource(source) {
    const generation = ++ports.ideaSourceLoad
    ports.ideaSourceTask.value = null
    ports.ideaSourceIssue.value = ''
    if (!source || !ports.current.value) return
    const request = ports.workspaceRequests.capture(ports.current.value)
    try {
      const task = await ports.desktop.workspace.ideaGeneration(source.taskId)
      if (generation !== ports.ideaSourceLoad || !ports.workspaceRequests.isCurrent(request, ports.current.value))
        return
      if (task.id !== source.taskId || !task.proposal?.options?.[source.optionIndex]) throw new Error('来源候选不完整')
      ports.ideaSourceTask.value = task
    } catch (error) {
      if (generation === ports.ideaSourceLoad && ports.workspaceRequests.isCurrent(request, ports.current.value)) {
        ports.ideaSourceIssue.value = error?.message || '暂时无法读取这条便签的生成来源'
      }
    }
  }

  function clearIdeaGenerationPoll() {
    if (ports.ideaGenerationTimer) window.clearTimeout(ports.ideaGenerationTimer)
    ports.ideaGenerationTimer = null
    ports.ideaGenerationLoad += 1
  }

  async function refreshIdeaGenerations() {
    clearIdeaGenerationPoll()
    if (!ports.current.value) return
    const generation = ports.ideaGenerationLoad
    const request = ports.workspaceRequests.capture(ports.current.value)
    try {
      const tasks = await ports.desktop.workspace.listIdeaGenerations()
      if (generation !== ports.ideaGenerationLoad || !ports.workspaceRequests.isCurrent(request, ports.current.value))
        return
      ports.ideaGenerations.value = tasks
      if (ports.ideaGenerationRunning.value) ports.ideaGenerationTimer = window.setTimeout(refreshIdeaGenerations, 1000)
    } catch (error) {
      if (generation === ports.ideaGenerationLoad && ports.workspaceRequests.isCurrent(request, ports.current.value))
        ports.notice(error?.message || '读取灵感候选失败，请重新打开便签')
    }
  }

  async function startIdeaGeneration(mode) {
    const idea = ports.selectedIdea.value
    if (!idea || ports.ideaDraftDirty.value || ports.ideaGenerationRunning.value) return
    await ports.guard(
      () =>
        ports.desktop.workspace.startIdeaGeneration({
          operationId: crypto.randomUUID(),
          ideaId: idea.id,
          expectedUpdatedAt: idea.updatedAt,
          mode,
          instruction: ports.ideaGenerationInstruction.value
        }),
      '已开始生成，结果只会保存为候选'
    )
    await refreshIdeaGenerations()
  }

  async function stopIdeaGeneration(id) {
    await ports.guard(() => ports.desktop.workspace.cancelIdeaGeneration(id), '灵感生成已停止')
    await refreshIdeaGenerations()
  }

  async function retryIdeaGeneration(id) {
    if (ports.ideaGenerationRunning.value || !ports.current.value) return
    await ports.guard(
      () => ports.desktop.workspace.retryIdeaGeneration(id, crypto.randomUUID()),
      '已重新开始生成，结果仍只保存为候选'
    )
    await refreshIdeaGenerations()
  }

  function editIdeaGenerationOption(task, option) {
    if (task.sourceStale || !canLeaveIdeaDraft()) return
    startIdea()
    ports.ideaGenerationSource.value = { taskId: task.id, optionIndex: task.proposal.options.indexOf(option) }
    ports.ideaDraft.value = { title: option.title, content: option.content, targetType: '' }
    ports.notice('已放入新便签草稿，保存前不会修改任何作品数据')
  }

  function startIdea() {
    if (!canLeaveIdeaDraft()) return
    ports.selectedIdeaId.value = ''
    ports.creatingIdea.value = true
    ports.resetIdeaDraft()
  }

  function cancelIdeaCreation() {
    if (!ports.creatingIdea.value || !canLeaveIdeaDraft()) return false
    ports.creatingIdea.value = false
    ports.selectedIdeaId.value = ''
    ports.resetIdeaDraft()
    return true
  }

  async function saveIdea({ quiet = false } = {}) {
    const draft = ports.plainDto(ports.ideaDraft.value)
    if (!draft.title.trim() || !draft.content.trim()) {
      if (!quiet) ports.notice('请填写灵感标题和内容')
      return null
    }
    const bookPath = ports.current.value?.path
    const sourceId = ports.selectedIdea.value?.id || ''
    const input = {
      ...(sourceId ? { id: sourceId } : {}),
      ...(ports.ideaGenerationSource.value ? { generationSource: ports.ideaGenerationSource.value } : {}),
      title: draft.title,
      content: draft.content,
      targetType: draft.targetType || null
    }
    const request = () => ports.desktop.workspace.saveIdea(ports.plainDto(input))
    const saved = quiet ? await request() : await ports.guard(request, '灵感便签已保存')
    if (!saved || ports.current.value?.path !== bookPath) return saved
    const index = ports.ideas.value.findIndex((item) => item.id === saved.id)
    if (index >= 0) ports.ideas.value.splice(index, 1, saved)
    else ports.ideas.value = [saved, ...ports.ideas.value]
    if (quiet) {
      if (!sourceId && ports.creatingIdea.value && !ports.selectedIdeaId.value) {
        ports.selectedIdeaId.value = saved.id
        ports.creatingIdea.value = false
      }
    } else openIdea(saved, true)
    if (!quiet) await ports.refreshWorkflow()
    return saved
  }
  async function deleteIdea(ideaId) {
    const removed = await ports.guard(() => ports.desktop.workspace.deleteIdea(ideaId), '灵感已删除')
    if (!removed) return false
    // 数据库已确认删除；立即同步本地列表和编辑器，后续统计刷新不阻塞确认框。
    ports.ideas.value = ports.ideas.value.filter((item) => item.id !== ideaId)
    if (ports.selectedIdeaId.value === ideaId || ports.creatingIdea.value) {
      ports.selectedIdeaId.value = ''
      ports.creatingIdea.value = false
      ports.resetIdeaDraft()
    }
    void ports.refreshWorkflow().catch((error) => ports.notice(error?.message || '灵感已删除，统计状态刷新失败'))
    return true
  }

  return {
    canLeaveIdeaDraft,
    openIdea,
    loadIdeaSource,
    clearIdeaGenerationPoll,
    refreshIdeaGenerations,
    startIdeaGeneration,
    stopIdeaGeneration,
    retryIdeaGeneration,
    editIdeaGenerationOption,
    startIdea,
    cancelIdeaCreation,
    saveIdea,
    deleteIdea
  }
}
