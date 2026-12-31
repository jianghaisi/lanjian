import { computed, ref, watch } from 'vue'
import type { ChoiceOption } from '../../ui/dialog-types'
import { aiTaskViewFromJob, type AiTaskView } from '../../shared/ai-task/status'
import { dismissAiTask, latestAiTask } from '../../features/assistant/services/ai-task-session'
import type { WorkspaceContext } from '../workspace-context'

/**
 * 应用壳层承载的 AI 任务弹窗状态：章纲任务、设定起草任务、卷名任务，以及发起前的“如何生成”选择。
 * 任务可从任意页面或任务列表启动，所以弹窗挂在始终存在的壳层；状态集中在这里，
 * AppShell 把返回值并入工作区上下文，供 AppAiTaskDialogs 与任务路由共用。
 */
export function useShellAiTaskDialogs(workspace: WorkspaceContext, options: { refreshTasks: () => Promise<unknown> | undefined }) {
  const {
    volumeGeneration,
    planningDetailRunning,
    planningDetailJob,
    foundationSectionRunning,
    foundation,
    generateFoundationSection,
    current,
    foundationSectionError,
    foundationSectionDraft,
    discardFoundationSection,
    closeFoundationSectionProgress,
    planningJob,
    planningRunning,
    planningProgressVisible,
    desktop,
    planningStartError
  } = workspace

  // 详细章纲任务可从卷纲页启动，进度弹窗由始终存在的应用壳层承载。
  const chapterDetailModalOpen = ref(false)
  watch(planningDetailRunning, (running) => {
    if (running) chapterDetailModalOpen.value = true
  }, { immediate: true })
  function openChapterDetailTaskModal() {
    if (planningDetailJob.value) chapterDetailModalOpen.value = true
  }
  const chapterDetailTaskView = computed<AiTaskView>(() => aiTaskViewFromJob(planningDetailJob.value, {
    detail: (job) => job.progress ? `${job.progress.message} · 已完成 ${job.progress.completed} / ${job.progress.total} 批` : ''
  }))
  const volumeGenerationJob = computed(() => volumeGeneration?.job?.value || null)
  const volumeGenerationRunning = computed(() => volumeGenerationJob.value?.status === 'running')
  const volumeGenerationTaskView = computed<AiTaskView>(() => {
    const job = volumeGenerationJob.value
    const total = job?.orders?.length || 0
    const completed = job?.completed?.length || 0
    const percent = total > 0 ? completed / total * 100 : null
    const status = job?.status === 'running' ? 'running' : job?.status === 'completed' ? 'completed' : job?.status === 'failed' ? 'failed' : job?.status === 'cancelled' ? 'cancelled' : 'idle'
    return { status, detail: job ? job.status === 'running' ? `逐卷生成中：${completed}/${total}，当前第 ${job.current || '—'} 卷` : job.status === 'failed' ? '详细卷纲生成失败' : job.status === 'cancelled' ? '详细卷纲生成已取消' : `已生成 ${completed} 卷详细卷纲，跳过 ${job.skipped?.length || 0} 卷` : '', percent, error: job?.status === 'failed' ? job.error || '详细卷纲生成失败' : '' }
  })
  function backgroundVolumeGeneration() {
    volumeGenerationDialogOpen.value = false
  }
  const volumeGenerationDialogOpen = ref(false)
  watch(volumeGenerationRunning, running => { if (running) volumeGenerationDialogOpen.value = true }, { immediate: true })
  async function cancelVolumeGeneration() {
    await volumeGeneration?.cancel?.()
    volumeGenerationDialogOpen.value = false
  }
  async function closeVolumeGeneration() {
    if (volumeGenerationRunning.value) { backgroundVolumeGeneration(); return }
    volumeGenerationDialogOpen.value = false
  }
  const chapterDetailChoiceOptions: ChoiceOption<'continue' | 'overwrite'>[] = [
    { value: 'overwrite', label: '覆盖生成整卷', testId: 'chapter-detail-choice-overwrite' },
    { value: 'continue', label: '接着生成', variant: 'primary', testId: 'chapter-detail-choice-continue', autofocus: true }
  ]
  const totalOutlineChoiceOptions: ChoiceOption<'assistant' | 'append' | 'replace'>[] = [
    { value: 'assistant', label: '交给智能助笔', testId: 'outline-choice-assistant' },
    { value: 'append', label: '根据现有总纲改写', testId: 'outline-choice-append' },
    { value: 'replace', label: '直接覆盖', variant: 'primary', testId: 'outline-choice-replace' }
  ]
  const worldViewChoiceOpen = ref(false)
  const characterChoiceOpen = ref(false)
  function requestWorldViewDraft() {
    if (foundationSectionRunning.value) return
    if (!foundation.value.worldView?.trim()) {
      void generateFoundationSection('worldView', 'replace')
      return
    }
    worldViewChoiceOpen.value = true
  }
  function chooseWorldViewDraft(mode: 'replace' | 'append') {
    worldViewChoiceOpen.value = false
    void generateFoundationSection('worldView', mode)
  }
  function chooseCharacterDraft(mode: 'replace' | 'append') {
    characterChoiceOpen.value = false
    void generateFoundationSection('characters', mode)
  }
  const foundationTaskSection = ref('worldView')
  const foundationTask = computed(() => latestAiTask(current.value?.path, ({ worldView: 'AI 起草世界观', characters: 'AI 生成人物', realms: 'AI 起草境界', systemTemplate: 'AI 起草模板' } as any)[foundationTaskSection.value]) as any)
  const foundationTaskDetail = computed(() => foundationTask.value?.progress?.message || '')
  watch(foundationSectionRunning, section => { if (section) foundationTaskSection.value = section })
  const FOUNDATION_TASK_TITLES: Record<string, string> = { worldView: 'AI 起草世界观', characters: 'AI 生成人物', realms: 'AI 起草境界', systemTemplate: 'AI 起草模板' }
  const foundationTaskTitle = computed(() => FOUNDATION_TASK_TITLES[foundationSectionRunning.value || foundationTaskSection.value] || 'AI 起草设定')
  const foundationTaskView = computed<AiTaskView>(() => {
    const error = foundationSectionError.value || ''
    const status = foundationSectionRunning.value ? 'running' : foundationTask.value?.status === 'cancelled' ? 'cancelled' : error ? 'failed' : 'completed'
    return { status, detail: error ? '起草未完成' : foundationTaskDetail.value, percent: null, error }
  })
  const foundationTaskDescription = computed(() => {
    const view = foundationTaskView.value
    if (view.status === 'running') return '任务正在运行；后台运行后可以从任务列表回来。'
    if (view.status === 'failed') return '起草未完成，现有设定未被覆盖。'
    if (view.status === 'cancelled') return '任务已取消。'
    if (foundationSectionDraft.value) return '核对候选后再填入编辑器。'
    return foundationTaskDetail.value.includes('没有新增人物') ? '没有新增人物，原有名单保持不变。' : '结果已写入编辑器。'
  })
  // 人物写入正式设定期间不能停止，否则可能留下半保存的名单。
  const foundationTaskCancelable = computed(() => !foundationTaskDetail.value.includes('正在保存人物'))
  const worldViewChoiceOptions: ChoiceOption<'replace' | 'append'>[] = [
    { value: 'replace', label: '直接覆盖', variant: 'danger', testId: 'replace-world-view' },
    { value: 'append', label: '根据现有世界观改写', variant: 'primary', testId: 'rewrite-world-view', autofocus: true }
  ]
  const characterChoiceOptions: ChoiceOption<'replace' | 'append'>[] = [
    { value: 'replace', label: '覆盖并重新生成', variant: 'danger', testId: 'replace-generated-characters' },
    { value: 'append', label: '保留并生成其他人物', variant: 'primary', testId: 'append-generated-characters', autofocus: true }
  ]
  function dismissFoundationTask() {
    const taskId = foundationTask.value?.taskId
    if (foundationSectionDraft.value?.section === foundationTaskSection.value) discardFoundationSection()
    else closeFoundationSectionProgress()
    if (taskId) dismissAiTask(taskId)
  }
  const volumePlanCloseError = ref('')
  async function closeVolumePlanDialog() {
    const job = planningJob.value
    if (!job || job.stage !== 'volumePlan' || planningRunning.value) {
      planningProgressVisible.value = false
      return
    }
    if (job.id !== 'volume-plan-starting') {
      try {
        await desktop.ai.dismissVolumePlanTask(job.id)
        await options.refreshTasks()
      } catch (error) {
        volumePlanCloseError.value = error instanceof Error ? error.message : '无法关闭任务，请重试'
        return
      }
    }
    if (planningJob.value?.id !== job.id) return
    volumePlanCloseError.value = ''
    planningProgressVisible.value = false
    planningJob.value = null
    planningStartError.value = ''
  }
  watch(() => planningJob.value?.id, () => { volumePlanCloseError.value = '' })

  return {
    volumeGenerationJob,
    volumeGenerationRunning,
    volumeGenerationTaskView,
    volumeGenerationDialogOpen,
    cancelVolumeGeneration,
    closeVolumeGeneration,
    backgroundVolumeGeneration,
    chapterDetailModalOpen,
    openChapterDetailTaskModal,
    chapterDetailTaskView,
    chapterDetailChoiceOptions,
    totalOutlineChoiceOptions,
    worldViewChoiceOpen,
    characterChoiceOpen,
    requestWorldViewDraft,
    chooseWorldViewDraft,
    chooseCharacterDraft,
    foundationTaskSection,
    foundationTask,
    foundationTaskDetail,
    foundationTaskTitle,
    foundationTaskView,
    foundationTaskDescription,
    foundationTaskCancelable,
    worldViewChoiceOptions,
    characterChoiceOptions,
    dismissFoundationTask,
    volumePlanCloseError,
    closeVolumePlanDialog
  }
}
