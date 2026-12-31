import { beginAiTask, updateAiTask } from '../../assistant/services/ai-task-session'
import { createPreviewPoller, createRunGuard } from '../../../shared/ai-task'
// Explicit live ports preserve the existing book/request scope and draft ownership.
export function createWorldbuildingMaterialsActions(ports) {
  let researchOperationId = null
  // 暂停、终止或新一轮采风都会让旧请求的迟到结果失效。
  const researchRuns = createRunGuard()
  const researchPreview = createPreviewPoller({ intervalMs: 300 })
  function stopResearchRequest() {
    const id = researchOperationId
    researchOperationId = null
    researchPreview.stop()
    if (id) void ports.desktop.research.cancelSearch(id).catch(error => ports.notice(error?.message || '停止采风请求失败'))
  }
  let researchTaskId = null
  function applyFoundationDraft() {
    if (!ports.foundationDraft.value) return
    ports.foundation.value.worldView = ports.foundationDraft.value.worldView
    ports.foundation.value.useRealms = ports.foundationDraft.value.useRealms
    ports.foundation.value.useSystem = ports.foundationDraft.value.useSystem
    ports.realms.value = ports.foundationDraft.value.realms.map((item) => ({ ...item }))
    ports.systemTemplate.value = ports.foundationDraft.value.systemTemplate
    ports.foundationDraft.value = null
    ports.active.value = 'world'
    ports.notice('候选已放入设定编辑器；修改并保存后才会成为正式设定')
  }

  async function saveResearchSettings() {
    const result = await ports.guard(
      () =>
        ports.desktop.research.updateSettings({
          baseUrl: ports.researchSettings.value.baseUrl,
          model: ports.researchSettings.value.model,
          apiKey: ports.researchSettings.value.apiKey || undefined
        }),
      '联网采风设置已保存'
    )
    ports.researchSettings.value = { ...result, apiKey: '' }
  }

  async function runResearch() {
    // 密钥缺失不占版面：等作者真的点“开始联网采风”再说明去哪里配置。
    if (!ports.researchSettings.value.apiKeyConfigured) {
      ports.notice('请先在模型设置中保存采风密钥')
      return
    }
    const query = ports.researchQuery.value.trim()
    if (!query) return
    ports.researchContinuation.value = ''
    await startResearch(query, { started: '正在联网采风…', preparing: '正在准备联网检索…', done: '采风完成，请核对结果', failed: '联网采风未完成', announce: true })
  }

  async function continueResearch() {
    const previous = ports.researchResult.value
    const query = ports.researchQuery.value.trim()
    const prompt = previous
      ? `${query}

这是上一次采风的结果：
${previous.content.slice(0, 12000)}

请基于上次结果继续联网采风，补充新的来源、不同观点和遗漏内容；不要重复已覆盖的信息，并保留来源链接。`
      : query
    ports.researchContinuation.value = prompt
    await startResearch(prompt, { started: '正在继续采风…', preparing: '正在基于上次结果继续检索…', done: '续采风完成，请核对结果', failed: '续采风未完成', announce: false })
  }

  /** 采风与续采风共用的生命周期：开始、预览轮询、结果落地和失败处理。 */
  async function startResearch(prompt, labels) {
    if (researchOperationId) updateAiTask(researchTaskId, 'cancelled', '已开始新一轮采风')
    stopResearchRequest()
    const run = researchRuns.begin()
    const ownerBookId = ports.current.value?.id
    const operationId = researchOperationId = crypto.randomUUID()
    const isLive = () => run.isCurrent() && ports.researchProgress.value.status === 'running'
    ports.researchResult.value = null
    const taskId = researchTaskId = beginAiTask(ports.current.value, '联网采风', 'research', labels.started)
    ports.researchProgress.value = { visible: true, status: 'running', percent: 0, detail: labels.preparing, preview: null }
    const settle = (status, detail) => {
      ports.researchProgress.value = { visible: ports.researchProgress.value.visible, status, percent: 100, detail, preview: null }
    }
    try {
      researchPreview.start(
        () => run.isCurrent() && ports.current.value?.id === ownerBookId ? ports.desktop.research.searchPreview(operationId) : Promise.resolve(null),
        (preview) => {
          if (preview && isLive() && ports.current.value?.id === ownerBookId) ports.researchProgress.value = { ...ports.researchProgress.value, detail: preview.message, preview }
        }
      )
      const result = await ports.desktop.research.search(prompt, operationId)
      if (!isLive()) return
      if (ports.current.value?.id !== ownerBookId) { updateAiTask(taskId, 'failed', '已切换作品，请重新采风'); return }
      settle('succeeded', labels.done)
      ports.researchResult.value = result
      updateAiTask(taskId, 'completed', labels.done)
      if (labels.announce) ports.notice('联网采风完成，请核对来源后再加入资料')
    } catch (error) {
      if (error?.name === 'AbortError') return
      if (!isLive()) return
      if (ports.current.value?.id !== ownerBookId) { updateAiTask(taskId, 'failed', '已切换作品，请重新采风'); return }
      const message = error?.message || labels.failed
      settle('failed', message)
      updateAiTask(taskId, 'failed', message)
      if (labels.announce) ports.notice(message)
    } finally {
      if (researchOperationId === operationId) { researchPreview.stop(); researchOperationId = null }
    }
  }

  function pauseResearch() {
    if (ports.researchProgress.value.status === 'running') {
      researchRuns.invalidate()
      stopResearchRequest()
      ports.researchProgress.value = { ...ports.researchProgress.value, status: 'paused', preview: null, detail: '采风已暂停，可继续' }
      updateAiTask(researchTaskId, 'paused', '采风已暂停，可继续')
    }
  }

  function cancelResearch() {
    researchRuns.invalidate()
    stopResearchRequest()
    ports.researchResult.value = null
    ports.researchProgress.value = { visible: false, status: 'cancelled', percent: 0, detail: '采风已终止', preview: null }
    updateAiTask(researchTaskId, 'cancelled', '采风已终止')
    ports.researchContinuation.value = ''
  }

  function closeResearchProgress() {
    if (ports.researchProgress.value.status === 'running') { cancelResearch(); return }
    ports.researchProgress.value = { ...ports.researchProgress.value, visible: false, preview: null }
  }

  async function addResearchToMaterials() {
    if (!ports.researchResult.value?.sources.length) return
    const result = ports.researchResult.value
    const created = await ports.guard(
      () =>
        ports.desktop.research.createSource(
          ports.plainDto({
            title: `联网采风：${result.query.slice(0, 180)}`,
            sourceType: 'web',
            provider: result.model,
            excerpt: result.content,
            userNotes: `检索词：${result.searchedQueries.join('、')}`,
            references: result.sources
          })
        ),
      '联网采风已作为可追溯资料卡加入本书'
    )
    ports.sourceCards.value = [created, ...ports.sourceCards.value]
    ports.researchResult.value = null
    await openSourceCard(created, true)
    await ports.refreshWorkflow()
  }

  function resetSourceDraft() {
    ports.sourceDraft.value = { title: '', excerpt: '', userNotes: '' }
  }

  function resetIdeaDraft() {
    ports.ideaGenerationSource.value = null
    ports.ideaSourceLoad += 1
    ports.ideaSourceTask.value = null
    ports.ideaSourceIssue.value = ''
    ports.ideaDraft.value = { title: '', content: '', targetType: '' }
  }

  async function canLeaveSourceDraft() {
    if (!ports.sourceDraftDirty.value) return true
    return Boolean(await ports.requestSourceDiscard())
  }

  async function chooseMaterialSection(section, { fresh = false } = {}) {
    // 事件提炼分段已取消：旧入口传 events 时回落到自备资料。
    const target = section === 'events' ? 'manual' : section
    if (target === ports.materialSection.value && !fresh) return
    if (!await canLeaveSourceDraft()) return
    if (ports.materialSection.value === 'notes' && !ports.canLeaveIdeaDraft()) return
    ports.materialSection.value = target
    ports.materialSearch.value = ''
    ports.selectedSourceId.value = ''
    ports.creatingSource.value = false
    resetSourceDraft()
    ports.selectedIdeaId.value = ''
    ports.creatingIdea.value = false
    resetIdeaDraft()
  }

  async function openSourceCard(source, force = false) {
    if (!force && source.id !== ports.selectedSourceId.value && !await canLeaveSourceDraft()) return
    ports.selectedSourceId.value = source.id
    ports.creatingSource.value = false
    ports.sourceDraft.value = {
      title: source.title,
      excerpt: source.excerpt,
      userNotes: source.userNotes
    }
  }

  async function startSourceCard() {
    if (!await canLeaveSourceDraft()) return
    ports.materialSection.value = 'manual'
    ports.selectedSourceId.value = ''
    ports.creatingSource.value = true
    resetSourceDraft()
  }

  async function cancelSourceCard() {
    if (!ports.creatingSource.value || !await canLeaveSourceDraft()) return false
    ports.creatingSource.value = false
    ports.selectedSourceId.value = ''
    resetSourceDraft()
    return true
  }

  async function saveSourceCard() {
    if (ports.selectedSource.value) {
      const source = ports.selectedSource.value
      const input = source.sourceType === 'manual'
        ? { title: ports.sourceDraft.value.title, excerpt: ports.sourceDraft.value.excerpt, userNotes: ports.sourceDraft.value.userNotes }
        : { title: ports.sourceDraft.value.title, userNotes: ports.sourceDraft.value.userNotes }
      const updated = await ports.guard(
        () => ports.desktop.research.updateSource(source.id, ports.plainDto(input)),
        '素材修改已保存到当前作品'
      )
      const index = ports.sourceCards.value.findIndex((item) => item.id === updated.id)
      if (index >= 0) ports.sourceCards.value.splice(index, 1, updated)
      return updated
    }
    const created = await ports.guard(
      () => ports.desktop.research.createSource(ports.plainDto(ports.sourceDraft.value)),
      '资料卡已保存为本书参考资料'
    )
    ports.sourceCards.value = [created, ...ports.sourceCards.value]
    await openSourceCard(created, true)
    return created
  }

  async function beginEventCandidate(source) {
    if (!await canLeaveSourceDraft()) return
    ports.materialSection.value = 'events'
    ports.eventDraft.value = { sourceIds: [source.id], originalEvidenceIds: [], time: '', characters: '', location: '', event: '', result: '' }
  }

  /** 事件类灵感：先登记一张可追溯的证据卡，再走既有的事件提炼表单。 */
  async function beginEventCandidateFromIdea(idea) {
    if (!idea || !idea.content) return
    if (!await canLeaveSourceDraft()) return
    const created = await ports.guard(
      () => ports.desktop.research.createSource(ports.plainDto({
        title: `灵感：${idea.title}`,
        sourceType: 'other',
        provider: 'idea',
        excerpt: idea.content,
        userNotes: '来源：灵感便签。作为这条事件的证据保留。'
      })),
      '已把这条灵感登记为事件证据'
    )
    if (!created) return
    ports.sourceCards.value = [created, ...ports.sourceCards.value]
    beginEventCandidate(created)
  }

  /**
   * 来源标签只认三条真实通路：作者自己写、本书群聊选入、知识库收入。
   * 旧的 txt-import 资料卡已不再产生，历史卡按“人工导入”显示，避免丢掉“这不是 AI 找来的”这一层意思。
   */
  function sourceOriginLabel(source) {
    const provider = String(source?.provider || '')
    if (provider === 'inspiration-library') return '知识库'
    if (provider === 'group-chat') return '群聊导入'
    if (provider === 'idea') return '灵感便签'
    if (source?.sourceType === 'web') return '联网采风'
    return '人工导入'
  }

  /** 删除一张资料卡：被正式事件当证据的资料由存储层拒绝，这里只做提示与本地同步。 */
  async function deleteSourceCard(source) {
    if (!source) return false
    const removed = await ports.guard(
      () => ports.desktop.research.deleteSource(source.id),
      `已删除资料「${source.title}」`
    )
    if (!removed) return false
    ports.sourceCards.value = ports.sourceCards.value.filter((item) => item.id !== source.id)
    if (ports.selectedSourceId.value === source.id || ports.creatingSource.value) {
      ports.selectedSourceId.value = ''
      ports.creatingSource.value = false
      resetSourceDraft()
    }
    return true
  }

  return {
    applyFoundationDraft,
    saveResearchSettings,
    runResearch,
    continueResearch,
    pauseResearch,
    cancelResearch,
    closeResearchProgress,
    addResearchToMaterials,
    resetSourceDraft,
    resetIdeaDraft,
    canLeaveSourceDraft,
    chooseMaterialSection,
    openSourceCard,
    startSourceCard,
    saveSourceCard,
    beginEventCandidate,
    cancelSourceCard,
    sourceOriginLabel,
    beginEventCandidateFromIdea,
    deleteSourceCard
  }
}
