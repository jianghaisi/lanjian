import { fieldSourceIds, clearSavedFieldSources } from '../../assistant/services/assistant-field-registry'
import { beginAiTask, updateAiTask } from '../../assistant/services/ai-task-session'
import { createPreviewPoller } from '../../../shared/ai-task/preview-poller'

// Explicit live ports preserve the existing book/request scope and draft ownership.
export function createWorldbuildingFoundationActions(ports) {
  const previewPoller = createPreviewPoller({ intervalMs: 180, immediate: true, stopOnError: true })
  function stopPreviewPoll() { previewPoller.stop() }
  function pollPreview(operationId) {
    const ownerId = ports.current.value?.id
    previewPoller.start(
      () => ports.desktop.workspace.getFoundationGenerationPreview(operationId),
      (preview) => { if (ownerId === ports.current.value?.id) ports.foundationGenerationPreview.value = preview }
    )
  }
  function addRealm() {
    ports.realms.value.push({ id: crypto.randomUUID(), name: '', description: '' })
  }

  function addCharacter(name, introduction = '性别：无；年龄：无；身份：无；其他：无') {
    const normalizedName = String(name || '').trim()
    if (!normalizedName) return null
    const id = crypto.randomUUID()
    ports.foundation.value.characters = [...(ports.foundation.value.characters || []), { id, name: normalizedName, introduction }]
    return id
  }
  async function removeCharacter(id) {
    const characters = ports.foundation.value.characters || []
    const character = characters.find((item) => item.id === id)
    if (!character) return false
    try {
      const saved = await saveFoundation({ characters: characters.filter((item) => item.id !== id) })
      if (!saved) return false
      ports.notice(`已删除人物「${character.name || '未命名人物'}」`)
      return true
    } catch (error) {
      ports.notice(error?.message || '人物删除失败，请重试')
      return false
    }
  }

  /**
   * 把设定分块的失败原因与已生成预览交给智能助笔。
   * 只涉及当前分块与作品定义，不读取或引用书稿正文。
   */
  async function handoffFailedFoundationSection() {
    const section = ports.foundationSectionRunning.value || ports.foundationTaskSection?.value
    if (!section) return
    const labels = { worldView: '世界观', characters: '人物', realms: '境界', systemTemplate: '系统模板' }
    const reason = ports.foundationSectionError.value?.trim() || '这次生成没有给出原因'
    const preview = ports.foundationGenerationPreview.value?.content?.trim() || ''
    const prompt = [
      `刚才起草「${labels[section] || section}」失败了，请你帮我处理这次失败。`,
      `失败原因：${reason}`,
      preview
        ? '失败时模型已输出的原文如下，请判断问题并给出可直接采用的完整结果：'
        : '这次失败没有保留模型原文，请根据本书的作品定义与已保存设定重新起草。',
      preview
    ].filter(Boolean).join('\n\n')
    if (!ports.assistantOpen || !ports.globalAssistantHost) {
      ports.notice('智能助笔当前不可用，请稍后重试')
      return
    }
    ports.foundationSectionProgressVisible.value = false
    ports.assistantOpen.value = true
    await ports.globalAssistantHost.value?.compose(prompt)
  }
  function updateCharacter(id, field, value) { const item = (ports.foundation.value.characters || []).find(entry => entry.id === id); if (item) item[field] = String(value) }

  async function saveRealms() {
    const result = await ports.guard(async () => {
      const realmData = await ports.desktop.workspace.saveRealms(ports.plainDto(ports.realms.value))
      ports.powerSystem.value = await ports.desktop.workspace.savePowerSystem(ports.plainDto(ports.powerSystem.value))
      const foundationData = await ports.desktop.workspace.saveFoundation(ports.plainDto(ports.foundation.value))
      ports.foundation.value = foundationData
      return realmData
    }, '境界设定已保存')
    ports.realms.value = result.levels
    await ports.refreshWorkflow()
  }

  async function saveSystemTemplate() {
    await ports.guard(async () => {
      ports.cheatSystem.value = await ports.desktop.workspace.saveCheatSystem(ports.plainDto(ports.cheatSystem.value))
      const templateData = await ports.desktop.workspace.saveSystemTemplate(ports.systemTemplate.value)
      const foundationData = await ports.desktop.workspace.saveFoundation(ports.plainDto(ports.foundation.value))
      ports.foundation.value = foundationData
      return templateData
    }, '系统界面模板已保存')
    await ports.refreshWorkflow()
  }

  async function saveFoundation(options = {}) {
    const submitted = ports.plainDto({
      ...ports.foundation.value,
      ...(Array.isArray(options?.characters) ? { characters: options.characters } : {})
    })
    const saved = await ports.guard(
      () => ports.desktop.workspace.saveFoundation(submitted),
      '本书设定已保存'
    )
    if (!saved) return null
    ports.foundation.value = saved
    try { await ports.refreshWorkflow() } catch (error) { ports.notice(error?.message || '设定已保存，工作流状态刷新失败') }
    return saved
  }

  async function saveBookProfile(options = {}) {
    const quiet = Boolean(options?.quiet)
    ports.profileSaveProgress.value = 'saving'
    const scope = ports.current.value?.id
    const submitted = ports.plainDto(ports.bookProfile.value)
    const assistantCandidateIds = [
      ...fieldSourceIds('definition.bookProfile.'),
      ...fieldSourceIds('AppShell.bookProfile.')
    ]
    const request = () =>
      ports.desktop.workspace.saveBookProfile({ ...submitted, assistantCandidateIds })
    try {
      // 自动保存（quiet）不弹成功提示、不占用全局 busy；失败时仍提示一次。
      const saved = quiet
        ? await request()
        : await ports.guard(request, '当前书稿的作品定义已保存')
      if (ports.current.value?.id !== scope) return
      clearSavedFieldSources(assistantCandidateIds)
      // Preserve each field the author edited while the save was pending.
      for (const key of Object.keys(saved))
        if (key === 'revision' || ports.bookProfile.value[key] === submitted[key])
          ports.bookProfile.value[key] = saved[key]
      ports.profileSavedSnapshot.value = JSON.stringify(saved)
      ports.profileSavedAt.value = new Date().toLocaleTimeString('zh-CN', { hour12: false })
      ports.profileSaveProgress.value = 'saved'
      ports.current.value = { ...ports.current.value, genre: saved.genre }
    } catch (error) {
      if (ports.current.value?.id === scope) ports.profileSaveProgress.value = 'error'
      if (quiet) {
        const message = error?.message || '未知原因'
        ports.notice(`作品定义自动保存失败：${message}。修改仍保留，继续编辑会重试`)
        return
      }
      throw error
    }
    await ports.refreshProjects()
    if (ports.current.value?.id !== scope) return
    const savedPromptProfile = await ports.desktop.workspace.getPromptProfile()
    if (ports.current.value?.id !== scope) return
    ports.promptProfile.value = savedPromptProfile
    ports.syncPromptDraft()
    await ports.refreshWorkflow()
  }

  async function saveWritingPreferences() {
    await saveBookProfile()
  }

  async function generateFoundationDraft() {
    ports.foundationDraft.value = await ports.guard(
      () => ports.desktop.workspace.generateFoundationDraft(),
      '作品设定候选已经起草，请审阅后采用'
    )
  }

  /** 人物直接生成并保存；生成期间手动新增的人物始终保留，AI 只追加在它们后面。 */
  let activeFoundationRun = null
  async function generateFoundationSection(section, mode = 'append') {
    const baselineWorldView = section === 'worldView' ? ports.foundation.value.worldView : null
    const baselineRealms = section === 'realms' ? ports.plainDto(ports.realms.value || []) : null
    const baselineSystemTemplate = section === 'systemTemplate' ? ports.systemTemplate.value : null
    const ownerBookId = ports.current.value?.id
    const baseline = section === 'characters'
      ? (ports.foundation.value.characters || []).map((item) => ({ ...item }))
      : null
    if (ports.foundationSectionRunning.value) return
    const taskKind = { worldView: 'AI 起草世界观', characters: 'AI 生成人物', realms: 'AI 起草境界', systemTemplate: 'AI 起草模板' }[section]
    const taskId = beginAiTask(ports.current.value, taskKind, section, `正在起草${taskKind?.replace(/^AI (起草|生成)/, '') || '设定'}…`)
    const run = { id: crypto.randomUUID(), taskId, cancelled: false, phase: 'generating' }
    activeFoundationRun = run
    ports.foundationSectionRunning.value = section
    ports.foundationSectionError.value = ''
    ports.foundationSectionProgressVisible.value = true
    ports.foundationGenerationPreview.value = null
    pollPreview(run.id)
    if (section === 'characters') ports.foundationSectionDraft.value = null
    try {
      const draft = await ports.desktop.workspace.generateFoundationSection(section, section === 'characters' || section === 'worldView' ? mode : undefined, run.id)
      if (run.cancelled) return
      if (ports.current.value?.id !== ownerBookId) {
        updateAiTask(taskId, 'failed', '已切换作品，请重新起草')
        ports.foundationSectionProgressVisible.value = false
        return
      }
      let completionMessage = `${taskKind}已完成`
      if (section === 'characters') {
        if (!await saveGeneratedCharacters(draft, mode, baseline, run, ownerBookId)) completionMessage = '没有新增人物，列表未改变'
      } else if (section === 'worldView' && ports.foundation.value.worldView === baselineWorldView) {
        ports.foundation.value.worldView = draft.worldView
        ports.foundationSectionDraft.value = null
        ports.notice('世界观已写入编辑器；改动会自动保存')
      } else if (section === 'worldView') {
        ports.foundationSectionDraft.value = draft
        ports.notice('生成期间世界观有手动修改，候选已保留；请核对后手动决定是否写入')
      } else if (section === 'realms' && JSON.stringify(ports.realms.value || []) === JSON.stringify(baselineRealms)) {
        ports.foundation.value.useRealms = draft.useRealms
        ports.realms.value = draft.realms || []
        ports.foundationSectionDraft.value = null
        ports.notice('境界设定已写入编辑器')
      } else if (section === 'systemTemplate' && ports.systemTemplate.value === baselineSystemTemplate) {
        ports.foundation.value.useSystem = draft.useSystem
        ports.systemTemplate.value = draft.systemTemplate || ''
        ports.foundationSectionDraft.value = null
        ports.notice('体系模板已写入编辑器')
      } else if (section === 'realms' || section === 'systemTemplate') {
        ports.foundationSectionDraft.value = draft
        ports.notice('生成期间设定有手动修改，候选已保留；请核对后手动决定是否写入')
      } else {
        // 其他未来可能的分块，保留候选机制
        ports.foundationSectionDraft.value = draft
        ports.notice('候选已起草，请审阅后再填入编辑器')
      }
      updateAiTask(taskId, 'completed', completionMessage)
    } catch (error) {
      if (run.cancelled) return
      if (ports.current.value?.id !== ownerBookId) { updateAiTask(taskId, 'failed', '已切换作品，请重新起草'); return }
      updateAiTask(taskId, 'failed', error?.message || 'AI 起草未能完成')
      ports.foundationSectionError.value = error?.message || 'AI 起草未能完成，请重试'
    } finally {
      if (activeFoundationRun === run) { activeFoundationRun = null; ports.foundationSectionRunning.value = '' }
      stopPreviewPoll()
      ports.foundationGenerationPreview.value = null
    }
  }

  async function saveGeneratedCharacters(draft, mode, baseline = [], run, ownerBookId) {
    const current = ports.foundation.value.characters || []
    const baselineIds = new Set(baseline.map((item) => item.id))
    const baselineNames = new Set(baseline.map((item) => item.name.trim()))
    // 生成期间新增的人物不是 AI 要替换的对象，覆盖时也必须留下。
    const addedMeanwhile = current.filter((item) => !baselineIds.has(item.id) && !baselineNames.has(item.name.trim()))
    // 覆盖只替换开始生成时的旧人物；保留模式继续保留原名单。
    const kept = mode === 'replace' ? addedMeanwhile : [...baseline, ...addedMeanwhile]
    const names = new Set(kept.map((item) => item.name.trim()))
    const fresh = (draft.characters || []).filter((item) => {
      const name = item.name.trim()
      if (!name || names.has(name)) return false
      names.add(name)
      return true
    }).map((item) => ({ ...item }))
    if (!fresh.length) {
      ports.notice('生成人物已经在列表中，没有重复添加')
      return false
    }
    if (run.cancelled || ports.current.value?.id !== ownerBookId) throw new Error('作品已切换或任务已取消，人物未保存')
    run.phase = 'saving'
    updateAiTask(run.taskId, 'running', '正在保存人物…')
    ports.foundation.value.characters = [...kept, ...fresh]
    try {
      if (!await saveFoundation()) throw new Error('人物保存失败，请重试生成')
      if (ports.current.value?.id !== ownerBookId) throw new Error('已切换作品，请核对人物保存结果')
    } catch (error) {
      if (ports.current.value?.id === ownerBookId) ports.foundation.value.characters = current
      throw error
    }
    const keptNote = addedMeanwhile.length ? `，保留了生成期间新增的 ${addedMeanwhile.length} 位人物` : ''
    ports.notice(mode === 'replace' ? `已重新生成并保存 ${fresh.length} 位人物${keptNote}` : `已新增并保存 ${fresh.length} 位人物${keptNote}`)
    return true
  }

  async function cancelFoundationSection() {
    const run = activeFoundationRun
    if (!run) { ports.foundationSectionProgressVisible.value = false; return }
    if (run.phase === 'saving') { ports.notice('正在保存人物，请等待保存完成后关闭'); return }
    run.cancelled = true
    stopPreviewPoll()
    ports.foundationGenerationPreview.value = null
    updateAiTask(run.taskId, 'cancelled', '起草已取消')
    ports.foundationSectionRunning.value = ''
    ports.foundationSectionProgressVisible.value = false
    try { await ports.desktop.workspace.cancelFoundationSection(run.id) }
    catch (error) { ports.notice(error?.message || '停止模型请求失败，本次结果不会写入编辑器') }
  }

  function closeFoundationSectionProgress() {
    ports.foundationSectionProgressVisible.value = false
  }

  function reopenFoundationSectionDraft() {
    if (ports.foundationSectionDraft.value) ports.foundationSectionProgressVisible.value = true
  }

  function discardFoundationSection() {
    ports.foundationSectionDraft.value = null
    ports.foundationSectionProgressVisible.value = false
    ports.notice('已放弃这次候选，编辑器里的内容没有改动')
  }

  /** 其他分块仍由作者确认后填入编辑器。 */
  function acceptFoundationSection(selectedRealms) {
    const draft = ports.foundationSectionDraft.value
    if (!draft) return
    if (draft.section === 'worldView') {
      ports.foundation.value.worldView = draft.worldView
    } else if (draft.section === 'realms') {
      ports.foundation.value.useRealms = draft.useRealms
      const existing = ports.realms.value || []
      const source = Array.isArray(selectedRealms) ? selectedRealms : draft.realms
      const fresh = source.filter((item) => !existing.some((old) => old.name.trim() === item.name.trim()))
      ports.realms.value = [...existing, ...fresh.map((item) => ({ ...item }))]
    } else {
      ports.foundation.value.useSystem = draft.useSystem
      ports.systemTemplate.value = draft.systemTemplate
    }
    ports.foundationSectionDraft.value = null
    ports.foundationSectionProgressVisible.value = false
    ports.notice('已填入编辑器，改动会自动保存')
  }

  return {
    addRealm,
    addCharacter,
    removeCharacter,
    updateCharacter,
    saveRealms,
    saveSystemTemplate,
    saveFoundation,
    cancelFoundationSection,
    handoffFailedFoundationSection,
    saveBookProfile,
    saveWritingPreferences,
    generateFoundationDraft,
    generateFoundationSection,
    closeFoundationSectionProgress,
    reopenFoundationSectionDraft,
    acceptFoundationSection,
    discardFoundationSection
  }
}
