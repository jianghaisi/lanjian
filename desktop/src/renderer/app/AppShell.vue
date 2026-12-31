<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, provide, ref, watch } from 'vue'
import { provideUiStyle } from './composables/ui-style-preferences'
import { useWindowWorkspace } from './composables/use-window-workspace'
import {
  useAppearancePreferences,
  type BackdropFit,
  type BackdropMode,
  type MotionLevel
} from './composables/appearance-preferences'
import { useStudioNavigation } from './composables/use-studio-navigation'
import { useRootSoundFeedback } from './composables/useUiSounds'
import { useReviewNavigation } from '../features/document-review/use-review-navigation'
import { useHostedViewport } from './composables/use-hosted-viewport'
import { createDossierArrival, dossierArrivalKey } from '../features/library/composables/dossier-arrival'
import { aiTaskSummaries, aiTaskView, findAiSession } from '../features/assistant/services/ai-task-session'
import { useWorkspaceController } from './use-workspace-controller.js'
import { provideWorkspace } from './workspace-context'
import { useShellAiTaskDialogs } from './composables/use-shell-ai-task-dialogs'
import { useVscodeShell } from './composables/use-vscode-shell'
import { useWorkbenchTabs } from './composables/use-workbench-tabs'
import { useUnifiedMarkdownDocuments } from './composables/use-unified-markdown-documents'
import { useWorkbenchToolBridge } from './composables/use-workbench-tool-bridge'
import { useVoiceControl } from '../features/assistant/composables/use-voice-control'
import { createWorkbenchRegistry } from './registry/workbench-registry'
import { registerBuiltinWorkbenchContributions } from './registry/builtin-workbench-contributions'
import {
  MATERIAL_MARKDOWN_ITEMS,
  SETTING_MARKDOWN_ITEMS,
  formatChapterOutlineRelativePath,
  formatChapterProseRelativePath,
  formatVolumeOutlineFileName,
  formatVolumeOutlineRelativePath
} from './services/folder-markdown-routing'
import { normalizeSettingsSectionId } from './services/settings-navigation'
import { notificationStore } from '../ui/feedback/notification-store'
import { markToastBridgedToNotifications } from './composables/create-feedback-actions.js'

import AppTitleBar from './components/AppTitleBar.vue'
import WorkbenchFloatingWindow from '../ui/WorkbenchFloatingWindow.vue'
import WorkbenchBannerHost from './components/WorkbenchBannerHost.vue'
import WorkbenchStatusBar from './components/WorkbenchStatusBar.vue'
import UiToastRegion from '../ui/feedback/UiToastRegion.vue'
import UiNotificationCenter from '../ui/feedback/UiNotificationCenter.vue'
import SkydiveVoiceHud from '../features/assistant/components/SkydiveVoiceHud.vue'
import ProjectLibrary from '../features/library/components/ProjectLibrary.vue'
import ProjectLifecycleDialogs from '../features/library/components/ProjectLifecycleDialogs.vue'
import LibraryDialogTransition from '../features/library/components/LibraryDialogTransition.vue'

const WorkspaceActivityBar = defineAsyncComponent(() => import('./components/WorkspaceActivityBar.vue'))
const NovelFolderExplorer = defineAsyncComponent(() => import('./components/NovelFolderExplorer.vue'))
const WorkbenchEditorArea = defineAsyncComponent(() => import('./components/WorkbenchEditorArea.vue'))
const WorkbenchBottomPanel = defineAsyncComponent(() => import('./components/WorkbenchBottomPanel.vue'))
const AppAiTaskDialogs = defineAsyncComponent(() => import('./components/AppAiTaskDialogs.vue'))

const QuickChapterOpen = defineAsyncComponent(() => import('../features/manuscript/components/QuickChapterOpen.vue'))
const WorkspaceGuidancePopover = defineAsyncComponent(() => import('./components/workspace/WorkspaceGuidancePopover.vue'))
const GlobalAssistantHost = defineAsyncComponent(() => import('../features/assistant/components/GlobalAssistantHost.vue'))
const WritingAgentPanel = defineAsyncComponent(() => import('../features/assistant/components/WritingAgentPanel.vue'))
const OutlineHistoryDialog = defineAsyncComponent(() => import('../features/planning/components/OutlineHistoryDialog.vue'))
const RevisionHistoryDialog = defineAsyncComponent(() => import('../features/manuscript/components/RevisionHistoryDialog.vue'))
const ImportWorkspaceDialog = defineAsyncComponent(() => import('../features/library/components/ImportWorkspaceDialog.vue'))

const ModelConnectionDangerDialogs = defineAsyncComponent(() => import('../features/models/components/ModelConnectionDangerDialogs.vue'))
const StorageMigrationDialogs = defineAsyncComponent(() => import('../features/library/components/StorageMigrationDialogs.vue'))
const PlanningAdoptionDialogs = defineAsyncComponent(() => import('../features/planning/components/PlanningAdoptionDialogs.vue'))
const ContinuationReviewDialogs = defineAsyncComponent(() => import('../features/library/components/ContinuationReviewDialogs.vue'))
const PlanningSeedDialogs = defineAsyncComponent(() => import('../features/planning/components/PlanningSeedDialogs.vue'))
const ManuscriptConflictDialogs = defineAsyncComponent(() => import('../features/manuscript/components/ManuscriptConflictDialogs.vue'))
const ChapterCardDialogs = defineAsyncComponent(() => import('../features/manuscript/components/ChapterCardDialogs.vue'))
const CharacterConflictDialog = defineAsyncComponent(() => import('../features/review/components/CharacterConflictDialog.vue'))
const ChapterDeleteDialog = defineAsyncComponent(() => import('../features/manuscript/components/ChapterDeleteDialog.vue'))
const ChapterTrashWorkbench = defineAsyncComponent(() => import('./components/ChapterTrashWorkbench.vue'))
const WritingPluginSettings = defineAsyncComponent(() => import('../features/writing-plugins/components/WritingPluginSettings.vue'))
const InspirationLibrary = defineAsyncComponent(() => import('../features/inspiration/components/InspirationLibrary.vue'))
const SettingsWorkbench = defineAsyncComponent(() => import('./components/SettingsWorkbench.vue'))

import type VolumeGenerationControls from '../features/planning/components/VolumeGenerationControls.vue'
import type BookTabs from '../features/library/components/BookTabs.vue'

const uiStyle = provideUiStyle()
// Application-level appearance fields stay registered here so the assistant can
// tune theme, motion, accent, and custom wallpaper backdrop from any page.
const appearanceFields = useAppearancePreferences()

const dossierArrival = createDossierArrival()
provide(dossierArrivalKey, dossierArrival)
const uiSounds = useRootSoundFeedback()

const inspirationOpen = ref(false)
const pluginMarketOpen = ref(false)
const settingsWindowOpen = ref(false)
const settlementSourceComposing = ref(false)
const aiFloatingSlotReady = ref(false)

const workspace = provideWorkspace(useWorkspaceController() as Record<string, any>)
const {
  groupChatOpen,
  selectWorkspaceBook,
  showWorkspaceLibrary,
  quickChapterOpen,
  guidancePopover,
  outlineLeaveDialog,
  manuscriptEditor,
  embeddedWritingAgent,
  active,
  activeWorkspaceGroup,
  activeWorkspaceLeaf,
  activeWritingAgentTask,
  foundationSectionProgressVisible,
  applyWritingAgentPartial,
  applyWritingAgentTurn,
  assistantAvailable,
  assistantMode,
  assistantOpen,
  assistantWidth,
  beginAssistantResize,
  beginExplorerResize,
  bootError,
  busy,
  cancelWritingAgentTask,
  chapterContent,
  chapterOrderIssue,
  characterStateIssue,
  chapters,
  chapterTrashOpen,
  chapterTrashEntries,
  formatChapterTrashTime,
  restoreDeletedChapter,
  consistencyOverview,
  contextBudgetPreferences,
  continueProjectId,
  current,
  desktop,
  discardWritingAgentPartial,
  discardWritingAgentTurn,
  dismissWritingAgentTask,
  draftChapterDirectly,
  editorFocusMode,
  editorGuideStyle,
  explorerWidth,
  forgetProject,
  renameProject,
  globalAssistantHost,
  goToWorkflowStep,
  importProject,
  retryLibrary,
  interfaceFontSize,
  libraryBackgroundSurface,
  libraryModelsOpen,
  librarySceneSurface,
  libraryStageSurface,
  loading,
  manuscriptInsertionAnchor,
  manuscriptSelection,
  modelSettingsDirty,
  navigateAssistantWorkspace,
  notice,
  openAppearanceSettings,
  selectSettingsSection,
  openChapterCardAdoption,
  openChapterFromOutlineCatalog,
  openConsistencyItem,
  openCreateProject,
  openLibraryChapter,
  openLibraryModels,
  bookDraftConflicts,
  resolveBookDraftConflict,
  selectBookTab,
  openBackgroundTask,
  openProject,
  openQuickChapter,
  openSystemTrash,
  openVolumeOutline,
  outlineFullCatalog,
  outlineMode,
  outlinePlanningIssue,
  outlineVolumeDialog,
  pauseWritingAgentTask,
  planningDetailJob,
  pollPlanningChapterDetail,
  polishReviewFindings,
  previewWritingAgentContext,
  primaryDestination,
  projects,
  projectsLoaded,
  quickChapterItems,
  recentlyTrashedProject,
  recoverableWritingAgentTasks,
  refreshWorkflow,
  requestTrashProject,
  researchProgress,
  resizeAssistantByKeyboard,
  resizeExplorerByKeyboard,
  resolveOutlineLeaveChoice,
  resumeWritingAgentTask,
  retryWritingAgentTask,
  returnToManuscript,
  runWritingAgent,
  outlineHistoryOpen,
  outlineHistoryEntries,
  outlineHistoryLoading,
  outlineHistoryBusy,
  outlineHistoryError,
  restoreOutlineHistory,
  selectChapter,
  selectWorkspaceLeaf,
  selectWorkspaceParent,
  selectedChapterPosition,
  selectedId,
  selectedVolume,
  sendAssistantProse,
  settingsSection,
  showRevisions,
  showTxtImport,
  studioStyle,
  submitPlanningVolume,
  toast,
  visibleWritingAgentTurns,
  volumeDraft,
  workflowStatus,
  workspaceOpening,
  writingAgentApplyingTurnId,
  writingAgentContextPreview,
  writingAgentContextPreviewBusy,
  writingAgentQuickAction,
  writingAgentRunning
} = workspace

// 彻底停用旧版多虚拟角色群聊状态
groupChatOpen.value = false

const bookTabs = ref<InstanceType<typeof BookTabs> | null>(null)
const materialsWorkbenchRef = ref<any>(null)
const assistantPresented = assistantOpen

const shellAiTasks = useShellAiTaskDialogs(workspace, { refreshTasks: () => bookTabs.value?.refreshTasks() })
Object.assign(workspace, shellAiTasks)
const { chapterDetailModalOpen, foundationTaskSection } = shellAiTasks

const setInterfaceFontSize = (value: number) => { interfaceFontSize.value = value }
const windowWorkspace = useWindowWorkspace({
  current,
  style: uiStyle.choice,
  active,
  leaf: activeWorkspaceLeaf,
  settingsSection,
  assistantOpen,
  focus: editorFocusMode,
  groupVisible: groupChatOpen,
  libraryVisible: inspirationOpen,
  marketVisible: pluginMarketOpen
})

function closePluginMarket() {
  pluginMarketOpen.value = false
}

async function togglePluginMarket() {
  if (pluginMarketOpen.value) {
    closePluginMarket()
    return
  }
  inspirationOpen.value = false
  pluginMarketOpen.value = true
}

async function closeInspiration() {
  inspirationOpen.value = false
}

async function toggleInspiration() {
  if (inspirationOpen.value) {
    await closeInspiration()
    return
  }
  pluginMarketOpen.value = false
  inspirationOpen.value = true
}

const settingsOrigin = ref<{ active: string; leaf?: string } | null>(null)
const studioNavigation = useStudioNavigation({ current, active, leaf: activeWorkspaceLeaf, navigate: selectWorkspaceLeaf })

function openSettingsWindow(section?: string) {
  const targetSection = normalizeSettingsSectionId(section || settingsSection.value || 'appearance')
  pluginMarketOpen.value = false
  inspirationOpen.value = false
  settingsWindowOpen.value = true
  void selectSettingsSection(targetSection)
}

function closeSettingsWindow() {
  if (modelSettingsDirty.value) {
    notice('模型设置还有未保存的输入，请先保存或放弃修改。')
    return
  }
  settingsWindowOpen.value = false
}

async function toggleSettings() {
  if (settingsWindowOpen.value) {
    closeSettingsWindow()
    return
  }
  openSettingsWindow()
}

watch(
  () => active.value,
  (next, prev) => {
    if (current.value && next === 'settings') {
      settingsWindowOpen.value = true
      const fallback =
        prev && prev !== 'settings' && prev !== 'ai-chat'
          ? prev
          : (chapters.value?.length ?? 0) > 0
            ? 'desk'
            : 'profile'
      active.value = fallback
    }
  },
  { flush: 'sync' }
)

async function inspirationSelectBook(book: { path?: string } | null) {
  await selectWorkspaceBook(book)
  if (current.value?.path === book?.path) inspirationOpen.value = false
}

async function inspirationShowWorks() {
  await showWorkspaceLibrary()
  if (!current.value) inspirationOpen.value = false
}

async function selectCreationParent(id: string) {
  inspirationOpen.value = false
  pluginMarketOpen.value = false
  await selectWorkspaceParent(id)
}

async function openStudioProject(project: { path?: string } | null) {
  await openProject(project)
}

const chapterSequenceDialog = ref<HTMLDialogElement | null>(null)
const chapterSequenceChoices = [2, 3, 5, 10]
const chapterSequenceMode = ref('3')
const chapterSequenceRemaining = computed(() => {
  const index = chapters.value.findIndex((item: { id: string }) => item.id === selectedId.value)
  return index < 0 ? 0 : chapters.value.length - index
})
function openChapterSequenceDialog() {
  if (!selectedId.value || writingAgentRunning.value) return
  chapterSequenceMode.value = '3'
  chapterSequenceDialog.value?.showModal()
}
function confirmChapterSequence() {
  const mode = chapterSequenceMode.value
  chapterSequenceDialog.value?.close()
  if (mode === 'all') void draftChapterDirectly(chapterSequenceRemaining.value, { untilEnd: true, skipConfirm: true })
  else void draftChapterDirectly(Number(mode) || 1, { skipConfirm: true })
}

async function locateReviewQuote(quote: string) {
  const located = await manuscriptEditor.value?.locateText?.(quote)
  if (!located) toast.value = '这条批注引用的文字还不在正文中；先采用候选，或手动选中后再定位'
}

watch(current, () => uiSounds.cancelResults(), { flush: 'sync' })

useReviewNavigation({
  desktop,
  current,
  activeWorkspaceLeaf,
  selectWorkspaceLeaf,
  selectChapter,
  openVolumeOutline,
  outlineFullCatalog,
  openChapterFromOutlineCatalog,
  notice: (message: any) => { toast.value = message }
})

const chapterPanelSnapshot: any = ref(null)
const chapterPanelLoading = ref(false)
const chapterPanelError = ref('')
let chapterPanelRequest = 0
async function loadChapterPanel() {
  if (!current.value) return
  const bookPath = current.value.path
  const request = ++chapterPanelRequest
  chapterPanelSnapshot.value = null
  chapterPanelLoading.value = true
  chapterPanelError.value = ''
  try {
    const result = await desktop.workspace.getChapterPanel()
    if (current.value?.path !== bookPath || request !== chapterPanelRequest) return
    chapterPanelSnapshot.value = result
  } catch (error) {
    if (current.value?.path !== bookPath || request !== chapterPanelRequest) return
    chapterPanelSnapshot.value = null
    chapterPanelError.value = (error as { message?: string } | null)?.message || '面板数据暂时无法读取，请重试。'
  } finally {
    if (current.value?.path === bookPath && request === chapterPanelRequest) chapterPanelLoading.value = false
  }
}

async function readAllTasks() {
  return [...await desktop.ai.backgroundTasks(), ...aiTaskSummaries()]
}

async function openAiBackgroundTask(task: any) {
  const view = aiTaskView(task.taskId)
  if (task.kind === '详细章纲') {
    if (current.value?.path !== task.bookPath) {
      const project = projects.value.find((item: any) => item.path === task.bookPath)
      if (project) await selectBookTab(project)
    }
    if (current.value?.path !== task.bookPath) return
    await selectWorkspaceLeaf('chapter-outline')
    if (current.value?.path !== task.bookPath) return
    planningDetailJob.value = {
      id: task.taskId, workItemId: task.bookPath, proposalId: '', volume: 0,
      stage: 'chapterDetail', status: task.status,
      progress: task.progress || { completed: 0, total: 1, message: '正在读取详细章纲任务' },
      ...(task.errorMessage ? { error: { code: 'GENERATION_FAILED', stage: 'chapterDetail', message: task.errorMessage } } : {})
    }
    chapterDetailModalOpen.value = true
    void desktop.planning.chapterDetailJob(task.taskId).then((job: any) => {
      if (current.value?.path !== task.bookPath || planningDetailJob.value?.id !== task.taskId) return
      planningDetailJob.value = job
      if (job.status === 'running') pollPlanningChapterDetail()
    }).catch((error: any) => {
      if (current.value?.path !== task.bookPath || planningDetailJob.value?.id !== task.taskId) return
      if (!planningDetailJob.value.error) planningDetailJob.value = {
        ...planningDetailJob.value, status: 'failed',
        error: { code: 'GENERATION_FAILED', stage: 'chapterDetail', message: error?.message || '详细章纲任务状态已过期，无法读取失败原因。' }
      }
    })
    return
  }
  if (!view) return openBackgroundTask(task)
  if (current.value?.path !== task.bookPath) {
    const project = projects.value.find((item: any) => item.path === task.bookPath)
    if (project) await selectBookTab(project)
  }
  if (current.value?.path !== task.bookPath) return
  if (view === 'find') {
    await selectWorkspaceLeaf('manual-sources')
    await nextTick()
    if (materialsWorkbenchRef.value) materialsWorkbenchRef.value.openFindDialog()
    else findAiSession(task.bookId).open.value = true
  } else if (view === 'research') {
    await selectWorkspaceLeaf('web-research')
    researchProgress.value = { ...researchProgress.value, visible: true }
  } else {
    foundationTaskSection.value = view
    await selectWorkspaceLeaf(view === 'characters' ? 'characters-foundation' : view === 'worldView' ? 'world' : view === 'realms' ? 'realms' : 'system-template')
    foundationSectionProgressVisible.value = true
  }
}
const volumeGenerationControls = ref<InstanceType<typeof VolumeGenerationControls> | null>(null)
workspace.volumeGenerationControls = volumeGenerationControls

const hostedNarrow = useHostedViewport()
const hostedNavigationOpen = ref(false)

Object.assign(workspace, {
  windowWorkspace,
  assistantPresented,
  settlementSourceComposing,
  openChapterSequenceDialog,
  chapterPanelError,
  chapterPanelLoading,
  chapterPanelSnapshot,
  loadChapterPanel,
  uiStyle,
  readAllTasks,
  openAiBackgroundTask,
  inspirationSelectBook,
  inspirationShowWorks,
  inspirationOpen,
  closeInspiration,
  settingsWindowOpen,
  openSettingsWindow,
  closeSettingsWindow,
  toggleSettings,
  hostedNarrow,
  hostedNavigationOpen,
  toggleInspiration,
  pluginMarketOpen,
  togglePluginMarket,
  bookTabs,
  materialsWorkbenchRef,
  setInterfaceFontSize,
  selectCreationParent
})

const vscodeShell = useVscodeShell(workspace)
Object.assign(workspace, vscodeShell)

const workbenchTabs = useWorkbenchTabs(workspace)
Object.assign(workspace, workbenchTabs)

const unifiedMarkdownDocs = useUnifiedMarkdownDocuments(workspace)
Object.assign(workspace, unifiedMarkdownDocs)

async function askAiForActiveDocument(customPrompt?: string) {
  assistantOpen.value = true
  await nextTick()
  const tab = workbenchTabs.activeTab.value
  let prompt = customPrompt || ''
  if (!prompt && tab) {
    if (tab.kind === 'total-outline-md') {
      prompt = String(workspace.totalOutline?.value || '').trim()
        ? '请审阅当前《总纲.md》的故事主线、阶段冲突与终局落点，并给出可直接采用的优化草稿：'
        : '请结合本书作品定义与已有设定，起草一份主线清晰、阶段推进明确的《总纲.md》：'
    } else if (tab.kind === 'volume-outline-md') {
      const volNo = tab.payload?.volume || workspace.selectedVolume?.value || 1
      prompt = `请结合本书总纲与作品定义，起草或深化第 ${volNo} 卷的详细卷纲（包含核心目标、阶段冲突与卷末高潮）：`
    } else if (tab.kind === 'chapter-outline-md') {
      prompt = '请结合当前卷纲、设定与前文脉络，起草或完善本章章纲（明确开场处境、关键剧情推进与章末悬念）：'
    } else if (tab.kind === 'manuscript-prose-md') {
      prompt = '请结合本章章纲、人物设定与上下文，继续创作或润色当前章节正文：'
    } else if (tab.kind === 'setting-md') {
      const leaf = tab.payload?.leafId
      if (leaf === 'characters-foundation') prompt = '请按 `## 人物名` 的 Markdown 结构，为本书起草或深化核心人物设定：'
      else if (leaf === 'realms') prompt = '请按 `# 力量体系总述` 与 `# 境界等级`（`## 境界名`）的 Markdown 结构，起草或完善本书力量与境界设定：'
      else if (leaf === 'system-template') prompt = '请按 `# 金手指与特殊优势` 与 `# 系统界面固定模板` 的 Markdown 结构，起草或完善主角特殊优势与固定模板：'
      else if (leaf === 'foreshadow-relations') prompt = '请按 `# 伏笔追踪` 与 `# 人物与势力关系` 的 Markdown 结构，梳理或增补本书伏笔线索与阵营关系：'
      else if (leaf === 'world') prompt = '请结合作品定义，起草或扩充本书《世界观.md》的时代背景、空间格局与核心规则：'
      else prompt = '请帮我推敲并完善本书的作品定义与核心设想：'
    } else if (tab.kind === 'material-md') {
      prompt = `请针对当前《${tab.label}》发散或提炼可直接用于本书创作的灵感与考据要点：`
    }
  }
  if (prompt) {
    await (globalAssistantHost.value as { compose?: (text: string) => Promise<void> } | null)?.compose?.(prompt)
  }
}
Object.assign(workspace, { askAiForActiveDocument })

const workbenchRegistry = createWorkbenchRegistry()
function openCommandPalette() {
  void (quickChapterOpen.value as { openCommands?: () => Promise<void> } | null)?.openCommands?.()
}
Object.assign(workspace, {
  workbenchRegistry,
  notifications: notificationStore,
  openCommandPalette,
  openSettingsWindow,
  closeSettingsWindow,
  toggleSettings,
  openAppearanceSettings: () => openSettingsWindow('appearance'),
  openLibraryModels: () => openSettingsWindow('connection')
})
const disposeBuiltinContributions = registerBuiltinWorkbenchContributions(workbenchRegistry, workspace)

const workbenchToolBridge = useWorkbenchToolBridge(workspace)
Object.assign(workspace, workbenchToolBridge)

const voiceControl = useVoiceControl(workspace)
Object.assign(workspace, voiceControl)

const { leftSidebarOpen, toggleLeftSidebar, toggleBottomPanel, mirrorLayoutPreview, openMirrorLayoutMigrationDialog } = vscodeShell
const {
  activeTab,
  activeTabUri,
  closeTab,
  aiInFloatingWindow,
  popoutAiWindow,
  dockAiChatToSidebar,
  openExplorerTotalOutline,
  openExplorerVolumeOutline,
  openExplorerChapterOutline,
  openExplorerProseChapter,
  openExplorerSettingMarkdown,
  openExplorerMaterialMarkdown
} = workbenchTabs

// Bridge legacy direct assignments `toast.value = '...'` into the unified stackable Toast/Notification Center
markToastBridgedToNotifications(toast)
watch(
  toast,
  value => {
    const text = String(value || '').trim()
    if (!text) return
    notificationStore.notify(text)
    toast.value = ''
  },
  { flush: 'sync' }
)

watch(
  () => current.value?.path,
  () => {
    workbenchRegistry.resetDismissedBanners()
  }
)

const quickPaletteDocuments = computed(() => {
  if (!current.value) return []
  const docs: Array<{
    key: string
    label: string
    relativePath: string
    badge: string
    icon: string
    chapterId?: number
    canSplit: boolean
    open: (inSplit?: boolean) => Promise<void> | void
  }> = []

  docs.push({
    key: 'total-outline',
    label: '总纲.md',
    relativePath: '总纲.md',
    badge: workspace.totalOutline?.value?.trim() ? '全书总纲' : '待生成',
    icon: 'file-md',
    canSplit: true,
    open: (inSplit = false) => openExplorerTotalOutline(inSplit)
  })

  for (const item of SETTING_MARKDOWN_ITEMS) {
    docs.push({
      key: `setting-${item.leafId}`,
      label: item.fileName,
      relativePath: item.relativePath,
      badge: '设定 .md',
      icon: 'database',
      canSplit: true,
      open: (inSplit = false) => openExplorerSettingMarkdown(item.leafId, inSplit)
    })
  }

  for (const item of MATERIAL_MARKDOWN_ITEMS) {
    docs.push({
      key: `material-${item.leafId}`,
      label: item.fileName,
      relativePath: item.relativePath,
      badge: '素材 .md',
      icon: 'globe',
      canSplit: true,
      open: (inSplit = false) => openExplorerMaterialMarkdown(item.leafId, inSplit)
    })
  }

  const volumes: Array<{ volume: number; title: string }> = (workspace.outlinePlanning?.value?.volumes ?? []).map(
    (v: any) => ({ volume: Number(v.volume), title: String(v.title || '') })
  )
  const volumeTitleByNo = new Map<number, string>(volumes.map(v => [v.volume, v.title]))
  for (const vol of volumes) {
    docs.push({
      key: `vol-outline-${vol.volume}`,
      label: formatVolumeOutlineFileName(vol.volume, vol.title),
      relativePath: formatVolumeOutlineRelativePath(vol.volume, vol.title),
      badge: `第 ${vol.volume} 卷卷纲`,
      icon: 'layers',
      canSplit: true,
      open: (inSplit = false) => openExplorerVolumeOutline(vol.volume, vol.title, inSplit)
    })
  }

  for (const co of outlineFullCatalog.value ?? []) {
    const volNo = co.volume ? Number(co.volume) : null
    const volTitle = volNo ? volumeTitleByNo.get(volNo) : undefined
    const rel = formatChapterOutlineRelativePath(volNo, volTitle, co.position ?? co.id, co.title)
    docs.push({
      key: `ch-outline-${co.plannedOnly ? 'p' : 'c'}-${co.id}`,
      label: rel.split('/').at(-1) || '章纲.md',
      relativePath: rel,
      badge: '章纲 + 纪事计划',
      icon: 'file-code',
      canSplit: true,
      open: (inSplit = false) => openExplorerChapterOutline(co, inSplit)
    })
  }

  const placementByChapter = new Map<number, number>()
  for (const p of workspace.outlinePlanning?.value?.chapterPlacements ?? []) {
    if (p?.chapterId && p?.volume) placementByChapter.set(Number(p.chapterId), Number(p.volume))
  }
  for (const ch of quickChapterItems.value ?? []) {
    const placedVol = placementByChapter.get(Number(ch.id)) ?? null
    const volTitle = placedVol ? volumeTitleByNo.get(placedVol) : undefined
    const rel = formatChapterProseRelativePath(placedVol, volTitle, ch.position, ch.title)
    docs.push({
      key: `prose-${ch.id}`,
      label: `第 ${ch.position} 章 · ${ch.title || '未命名'}`,
      relativePath: rel,
      badge: `${ch.wordCount.toLocaleString()} 字`,
      icon: 'file-md',
      chapterId: ch.id,
      canSplit: true,
      open: (inSplit = false) => openExplorerProseChapter(ch, inSplit)
    })
  }

  return docs
})

const quickPaletteCommands = computed(() =>
  workbenchRegistry.availableCommands.value.map(cmd => ({
    id: cmd.id,
    category: cmd.category,
    title: cmd.title,
    shortcut: cmd.shortcut,
    keywords: cmd.keywords,
    run: () => cmd.handler()
  }))
)

async function readMarkdownSnapshotByRelativePath(relativePath: string): Promise<string> {
  const norm = String(relativePath || '').replace(/\\/g, '/').trim()
  if (!norm) return ''
  if (norm === '总纲.md') return String(workspace.totalOutline?.value || '')
  if (norm === '设定/作品定义') {
    const bp = workspace.bookProfile?.value ?? {}
    return `# 作品定义\n- 题材：${bp.genre || '未设'} ${bp.subgenre ? `/ ${bp.subgenre}` : ''}\n- 规格：${bp.plannedVolumes || 1} 卷 × 每卷 ${bp.chaptersPerVolume || 30} 章\n\n## 核心设想\n${bp.coreIdea || ''}`
  }
  if (norm === '设定/世界观.md') return String(workspace.foundation?.value?.worldView || '')
  if (norm === '设定/人物设定.md') return String(unifiedMarkdownDocs.unifiedMdDrafts.characters || '')
  if (norm === '设定/境界与力量.md') return String(unifiedMarkdownDocs.unifiedMdDrafts.realms || '')
  if (norm === '设定/金手指与系统模板.md') return String(unifiedMarkdownDocs.unifiedMdDrafts.system || '')
  if (norm === '设定/伏笔与关系.md') return String(unifiedMarkdownDocs.unifiedMdDrafts.foreshadows || '')
  if (norm === '素材/灵感便签.md') return String(unifiedMarkdownDocs.unifiedMdDrafts.ideas || '')
  if (norm === '素材/自备资料.md') return String(unifiedMarkdownDocs.unifiedMdDrafts['manual-sources'] || '')
  if (norm === '素材/联网采风.md') return String(unifiedMarkdownDocs.unifiedMdDrafts['web-research'] || '')

  if (norm.startsWith('卷纲/')) {
    const volMatch = /^卷纲\/第(\d+)卷/.exec(norm)
    const volNo = volMatch ? Number(volMatch[1]) : 0
    if (volNo > 0) {
      if (workspace.selectedVolume?.value === volNo) return String(workspace.volumeOutline?.value || '')
      const res = await desktop.outlines?.getVolume?.(volNo).catch(() => null)
      return String(res?.content ?? res ?? '')
    }
  }

  const matchedPalette = quickPaletteDocuments.value.find(d => d.relativePath === norm)
  if (matchedPalette?.chapterId) {
    if (norm.startsWith('正文/')) {
      if (selectedId.value === matchedPalette.chapterId) return String(chapterContent.value || '')
      const ch = await desktop.chapters?.get?.(matchedPalette.chapterId).catch(() => null)
      return String(ch?.content ?? '')
    }
    if (norm.startsWith('章纲/')) {
      if (selectedId.value === matchedPalette.chapterId) return String(workspace.chapterOutline?.value || '')
      const co = await desktop.outlines?.getChapter?.(matchedPalette.chapterId).catch(() => null)
      return String(co?.content ?? co ?? '')
    }
  }

  if (norm.startsWith('章纲/')) {
    const chMatch = /\/第(\d+)章/.exec(norm)
    const chPos = chMatch ? Number(chMatch[1]) : 0
    const cat = (outlineFullCatalog.value ?? []).find((c: any) => (c.position ?? c.id) === chPos)
    if (cat?.id) {
      if (cat.plannedOnly) {
        const doc = await desktop.outlines?.getPlannedChapter?.(cat.id).catch(() => null)
        return String(doc?.content ?? '')
      }
      const doc = await desktop.outlines?.getChapter?.(cat.id).catch(() => null)
      return String(doc?.content ?? doc ?? '')
    }
  }

  return ''
}

const harnessBookDocuments = computed(() =>
  quickPaletteDocuments.value.map(doc => ({
    key: doc.key,
    label: doc.relativePath.split('/').at(-1) || doc.label,
    relativePath: doc.relativePath,
    badge: doc.badge,
    readContent: () => readMarkdownSnapshotByRelativePath(doc.relativePath),
    open: () => doc.open(false)
  }))
)

const activeHarnessDoc = computed(() => {
  const tab = activeTab.value
  if (!tab?.relativePath) return null
  const rel = tab.relativePath
  let liveContent = ''
  if (tab.kind === 'total-outline-md') liveContent = String(workspace.totalOutline?.value || '')
  else if (tab.kind === 'volume-outline-md') liveContent = String(workspace.volumeOutline?.value || '')
  else if (tab.kind === 'chapter-outline-md') {
    liveContent =
      outlineMode.value === 'plannedChapter'
        ? String(workspace.plannedChapterContent?.value || '')
        : String(workspace.chapterOutline?.value || '')
  } else if (tab.kind === 'manuscript-prose-md') liveContent = String(chapterContent.value || '')
  else if (rel === '设定/世界观.md') liveContent = String(workspace.foundation?.value?.worldView || '')
  else if (rel === '设定/人物设定.md') liveContent = String(unifiedMarkdownDocs.unifiedMdDrafts.characters || '')
  else if (rel === '设定/境界与力量.md') liveContent = String(unifiedMarkdownDocs.unifiedMdDrafts.realms || '')
  else if (rel === '设定/金手指与系统模板.md') liveContent = String(unifiedMarkdownDocs.unifiedMdDrafts.system || '')
  else if (rel === '设定/伏笔与关系.md') liveContent = String(unifiedMarkdownDocs.unifiedMdDrafts.foreshadows || '')
  else if (rel === '素材/灵感便签.md') liveContent = String(unifiedMarkdownDocs.unifiedMdDrafts.ideas || '')
  else if (rel === '素材/自备资料.md') liveContent = String(unifiedMarkdownDocs.unifiedMdDrafts['manual-sources'] || '')
  else if (rel === '素材/联网采风.md') liveContent = String(unifiedMarkdownDocs.unifiedMdDrafts['web-research'] || '')
  return {
    relativePath: rel,
    label: tab.label,
    content: liveContent
  }
})

const harnessModelChoices = computed(() => {
  const effModel = String(workspace.effectiveModel?.value || '').trim()
  const choices: Array<{ key: string; label: string; connectionId: string; model: string }> = [
    {
      key: 'default',
      label: effModel ? `默认 · ${effModel}` : '默认模型',
      connectionId: '',
      model: ''
    }
  ]
  const seen = new Set<string>([':'])
  const sharedModel = String(workspace.ai?.value?.shared?.model || effModel || '').trim()
  for (const conn of workspace.oneOffConnections?.value ?? []) {
    if (!conn?.id || conn.enabled === false) continue
    const connModel = conn.id === 'local:llama-cpp' ? String(workspace.localModelId?.value || sharedModel || 'local') : sharedModel
    if (!connModel) continue
    const sig = `${conn.id}:${connModel}`
    if (seen.has(sig)) continue
    seen.add(sig)
    choices.push({
      key: sig,
      label: `${conn.name || conn.id} · ${connModel}`,
      connectionId: conn.id,
      model: connModel
    })
  }
  return choices
})

async function openMarkdownByRelativePath(relativePath: string) {
  const norm = String(relativePath || '').replace(/\\/g, '/').trim()
  const exact = quickPaletteDocuments.value.find(d => d.relativePath === norm)
  if (exact) {
    await exact.open(false)
    return
  }
  const bySuffix = quickPaletteDocuments.value.find(
    d => d.relativePath.endsWith(`/${norm}`) || d.label === norm
  )
  if (bySuffix) {
    await bySuffix.open(false)
  }
}

function handleWorkbenchGlobalKeydown(event: KeyboardEvent) {
  if (event.isComposing) return
  const mod = event.ctrlKey || event.metaKey
  if ((mod && event.shiftKey && event.key.toLowerCase() === 'p') || event.key === 'F1') {
    event.preventDefault()
    openCommandPalette()
    return
  }
  if (mod && !event.shiftKey && !event.altKey && event.key === ',') {
    event.preventDefault()
    void toggleSettings()
    return
  }
  if (
    mod &&
    !event.shiftKey &&
    !event.altKey &&
    event.key.toLowerCase() === 'w' &&
    current.value &&
    activeTabUri.value &&
    !settingsWindowOpen.value &&
    !pluginMarketOpen.value &&
    !inspirationOpen.value &&
    !document.querySelector('dialog[open]')
  ) {
    event.preventDefault()
    void closeTab(activeTabUri.value)
  }
}

onMounted(() => {
  window.lanjianWorkbench = {
    registry: workbenchRegistry,
    notifications: notificationStore
  }
  window.addEventListener('keydown', handleWorkbenchGlobalKeydown)
})

onBeforeUnmount(() => {
  if (window.lanjianWorkbench?.registry === workbenchRegistry) {
    delete window.lanjianWorkbench
  }
  window.removeEventListener('keydown', handleWorkbenchGlobalKeydown)
  disposeBuiltinContributions()
})

watch(
  [() => current.value?.path, aiInFloatingWindow, assistantPresented],
  async ([, floating, open]) => {
    if (!floating || !open) {
      aiFloatingSlotReady.value = false
      return
    }
    await nextTick()
    aiFloatingSlotReady.value = Boolean(document.getElementById('vsc-ai-floating-window-slot'))
  },
  { immediate: true }
)
</script>

<template>
  <!-- Custom Wallpaper Backdrop Layer (active when html[data-backdrop="image"]) -->
  <div class="vsc-wallpaper-backdrop" aria-hidden="true" />

  <main class="app-frame vsc-app-frame" :class="{ 'has-book-tabs': Boolean(desktop) }">
    <AppTitleBar />
    <WorkbenchBannerHost v-if="desktop" />

    <UiToastRegion v-if="desktop" />
    <UiNotificationCenter v-if="desktop" />
    <SkydiveVoiceHud v-if="desktop" />

    <section v-if="!desktop" class="unsupported">
      <p class="eyebrow">桌面运行环境未连接</p>
      <h1>岚笺需要从 Electron 启动</h1>
      <p>请重新启动桌面开发进程。</p>
    </section>

    <section
      v-if="desktop"
      class="studio vsc-workbench-shell"
      :style="studioStyle"
      :data-page="active"
      :data-destination="primaryDestination"
      :data-guide-style="editorGuideStyle"
      :data-assistant-layout="aiInFloatingWindow ? 'floating' : 'sidebar'"
      :data-assistant-open="current && assistantAvailable && assistantPresented && !aiInFloatingWindow ? 'true' : 'false'"
      :class="{
        'library-mode': !current,
        'assistant-collapsed': !current || !assistantAvailable || !assistantPresented || aiInFloatingWindow,
        'writing-focus': editorFocusMode && (active === 'desk' || active === 'outline'),
        'editor-guides-hidden': editorGuideStyle === 'off'
      }"
    >
      <!-- Project Library Shelf (when no book is active) -->
      <ProjectLibrary
        v-if="!current"
        :presented="true"
        :projects="projects"
        :load-error="bootError"
        :continue-project-id="continueProjectId"
        :loading="loading"
        :loaded="projectsLoaded"
        :recently-trashed-project="recentlyTrashedProject"
        :background="libraryBackgroundSurface"
        :stage="libraryStageSurface"
        :scene="librarySceneSurface"
        @open="openStudioProject"
        @open-chapter="openLibraryChapter"
        @create="openCreateProject"
        @import-project="importProject"
        @forget="forgetProject"
        @trash="requestTrashProject"
        @rename="renameProject"
        @open-trash="openSystemTrash"
        @settings="openSettingsWindow()"
        @dismiss-trash="recentlyTrashedProject = null"
        @retry="retryLibrary"
      />

      <!-- Dual-Mode Command Center (Ctrl+P Files/Chapters & > / Ctrl+Shift+P Global Commands) & Guidance Popover -->
      <QuickChapterOpen
        v-if="desktop"
        :key="current?.path || 'library'"
        ref="quickChapterOpen"
        :chapters="quickChapterItems"
        :selected-id="selectedId"
        :open-chapter="openQuickChapter"
        :documents="quickPaletteDocuments"
        :commands="quickPaletteCommands"
      />
      <WorkspaceGuidancePopover
        v-if="current"
        ref="guidancePopover"
        :workflow="workflowStatus"
        :overview="consistencyOverview"
        :busy="busy"
        :scope="`${current.id}:${active}:${editorFocusMode}`"
        @navigate="goToWorkflowStep"
        @navigate-leaf="studioNavigation.navigate"
        @select-item="openConsistencyItem"
        @write="returnToManuscript"
        @refresh="refreshWorkflow()"
      />

      <!-- 1. Left 48px Linear SVG Activity Bar -->
      <WorkspaceActivityBar />

      <!-- 2. Left Primary Sidebar (1:1 Volume .md Explorer / Search / Chronicle) + Resizer -->
      <NovelFolderExplorer
        v-if="current && leftSidebarOpen"
        :style="{ width: `${Math.round(explorerWidth)}px` }"
      />
      <div
        v-if="current && leftSidebarOpen"
        class="explorer-resizer"
        role="separator"
        aria-label="调整左侧边栏宽度"
        aria-orientation="vertical"
        aria-valuemin="200"
        aria-valuemax="420"
        :aria-valuenow="Math.round(explorerWidth)"
        tabindex="0"
        @pointerdown="beginExplorerResize"
        @keydown="resizeExplorerByKeyboard"
      >
        <span>拖动调整边栏宽度</span>
      </div>

      <!-- 3. Center Column: Multi-Tab / Split-Right Differential .md Loaders + Collapsible Bottom 3-Tab Panel -->
      <div v-if="current" class="vsc-center-column">
        <WorkbenchEditorArea />
        <WorkbenchBottomPanel />
      </div>

      <!-- 4. Right Secondary Sidebar Resizer & Independent AI Agent Host (Docked Right or Floating Popup Window — NEVER in .md tabs!) -->
      <div
        v-if="current && assistantAvailable && assistantPresented"
        v-show="!aiInFloatingWindow"
        class="assistant-resizer"
        role="separator"
        aria-label="调整 AI 创作对话侧栏宽度"
        aria-orientation="vertical"
        aria-valuemin="280"
        aria-valuemax="720"
        :aria-valuenow="Math.round(assistantWidth)"
        tabindex="0"
        @pointerdown="beginAssistantResize"
        @keydown="resizeAssistantByKeyboard"
      >
        <span>拖动调整对话栏宽度</span>
      </div>

      <aside
        v-if="current"
        v-show="assistantAvailable && assistantPresented && !aiInFloatingWindow"
        id="hosted-assistant-panel"
        class="vsc-right-sidebar"
        :style="{ width: `${Math.round(assistantWidth)}px` }"
        aria-label="AI 创作对话独立侧窗"
      >
        <GlobalAssistantHost
          v-if="desktop && current"
          :visible="assistantPresented"
          ref="globalAssistantHost"
          v-model:open="assistantPresented"
          v-model:mode="assistantMode"
          :api="desktop.fieldAssistant"
          :placement="aiInFloatingWindow ? 'floating' : 'sidebar'"
          :host-target="aiInFloatingWindow && aiFloatingSlotReady ? '#vsc-ai-floating-window-slot' : null"
          :always-confirm-before-send="Boolean(contextBudgetPreferences.alwaysConfirmBeforeSend)"
          :page="activeWorkspaceLeaf?.id || active"
          :page-label="activeWorkspaceLeaf?.label || '作品'"
          :has-book="true"
          :has-chapter="Boolean(selectedId)"
          :chapter-id="selectedId || null"
          :selected-characters="manuscriptSelection?.text?.length || 0"
          :selection-text="manuscriptSelection?.text || ''"
          :active-doc="activeHarnessDoc"
          :book-documents="harnessBookDocuments"
          :model-choices="harnessModelChoices"
          :prose-snapshot="JSON.stringify({ chapter: selectedId, content: chapterContent, selection: manuscriptSelection, anchor: manuscriptInsertionAnchor })"
          :prose-handler="sendAssistantProse"
          :navigate-handler="navigateAssistantWorkspace"
          :task-active="writingAgentRunning"
          @open-tab="popoutAiWindow"
          @dock-sidebar="dockAiChatToSidebar"
          @open-markdown-path="openMarkdownByRelativePath"
        >
          <template #prose>
            <WritingAgentPanel
              v-show="visibleWritingAgentTurns.length > 0 || Boolean(activeWritingAgentTask) || recoverableWritingAgentTasks.length > 0 || writingAgentRunning"
              ref="embeddedWritingAgent"
              embedded
              @compose="globalAssistantHost?.compose($event)"
              :turns="visibleWritingAgentTurns"
              :busy="writingAgentRunning"
              :applying-turn-id="writingAgentApplyingTurnId"
              :active-task="activeWritingAgentTask"
              :recoverable-tasks="recoverableWritingAgentTasks"
              :context-preview="writingAgentContextPreview"
              :context-preview-busy="writingAgentContextPreviewBusy"
              :always-confirm-before-send="Boolean(contextBudgetPreferences.alwaysConfirmBeforeSend)"
              :quick-action="writingAgentQuickAction"
              :disabled="busy || !selectedId || Boolean(chapterOrderIssue) || Boolean(characterStateIssue) || Boolean(outlinePlanningIssue)"
              :selected-characters="manuscriptSelection?.text?.length || 0"
              :insertion-anchor-offset="manuscriptInsertionAnchor?.offset ?? null"
              @send="runWritingAgent"
              @preview-context="previewWritingAgentContext"
              @pause="pauseWritingAgentTask"
              @cancel="cancelWritingAgentTask"
              @resume="resumeWritingAgentTask"
              @retry="retryWritingAgentTask"
              @dismiss="dismissWritingAgentTask"
              @apply-partial="applyWritingAgentPartial"
              @discard-partial="discardWritingAgentPartial"
              @apply="applyWritingAgentTurn"
              @discard="discardWritingAgentTurn"
              @adopt-card="openChapterCardAdoption"
              @locate-quote="locateReviewQuote"
              @polish-findings="polishReviewFindings"
            />
          </template>
        </GlobalAssistantHost>
      </aside>

      <!-- Shared App & Planning Dialogs -->
      <AppAiTaskDialogs />

      <dialog v-if="current" ref="outlineLeaveDialog" class="planning-dialog" aria-labelledby="outline-leave-title" @cancel.prevent="resolveOutlineLeaveChoice('cancel')">
        <h2 id="outline-leave-title">这份大纲还有修改</h2>
        <p>保存后再离开，或放弃本次未保存的修改。</p>
        <footer>
          <button type="button" class="control-button secondary compact" @click="resolveOutlineLeaveChoice('cancel')">继续编辑</button>
          <button type="button" class="control-button secondary compact" @click="resolveOutlineLeaveChoice('discard')">放弃修改</button>
          <button type="button" class="control-button primary compact" @click="resolveOutlineLeaveChoice('save')">保存后继续</button>
        </footer>
      </dialog>

      <dialog v-if="current" ref="outlineVolumeDialog" class="planning-dialog" aria-labelledby="planning-volume-title">
        <form @submit.prevent="submitPlanningVolume">
          <h2 id="planning-volume-title">新建卷</h2>
          <label>
            卷名
            <input
              v-assist-field="{ id: 'AppShell.volumeDraft', read: () => volumeDraft, write: (value: string) => { volumeDraft = String(value) } }"
              v-model="volumeDraft"
              aria-label="新卷名称"
              maxlength="120"
              placeholder="例如：初入雾港"
              autofocus
              required
            >
          </label>
          <p>先给这一段故事取名，再写下本卷目标和结尾。</p>
          <footer>
            <button type="button" class="control-button secondary compact" :disabled="busy" @click="outlineVolumeDialog.close()">取消</button>
            <button type="submit" class="control-button primary compact" :disabled="busy || !volumeDraft.trim()">建立卷</button>
          </footer>
        </form>
      </dialog>

      <dialog v-if="current" ref="chapterSequenceDialog" class="planning-dialog" aria-labelledby="chapter-sequence-title">
        <form @submit.prevent="confirmChapterSequence">
          <h2 id="chapter-sequence-title">连续生成几章正文？</h2>
          <div class="chapter-sequence-options" role="radiogroup" aria-label="连续生成范围">
            <button
              v-for="count in chapterSequenceChoices"
              :key="count"
              type="button"
              role="radio"
              :aria-checked="chapterSequenceMode === String(count)"
              :class="{ selected: chapterSequenceMode === String(count) }"
              :data-testid="`chapter-sequence-count-${count}`"
              @click="chapterSequenceMode = String(count)"
            >
              {{ count }} 章
            </button>
            <button
              type="button"
              role="radio"
              :aria-checked="chapterSequenceMode === 'all'"
              :class="{ selected: chapterSequenceMode === 'all' }"
              data-testid="chapter-sequence-all"
              @click="chapterSequenceMode = 'all'"
            >
              一直到这本书写完
            </button>
          </div>
          <p class="chapter-sequence-hint">
            {{
              chapterSequenceMode === 'all'
                ? `将从第 ${selectedChapterPosition} 章一直生成到全书最后一章，共 ${chapterSequenceRemaining} 章。`
                : `将从第 ${selectedChapterPosition} 章开始连续生成 ${chapterSequenceMode} 章正文。`
            }}每章完成后自动采用并保存为新的正文版本，可在历史版本回退。
          </p>
          <footer>
            <button type="button" class="control-button secondary compact" :disabled="writingAgentRunning" @click="chapterSequenceDialog?.close()">取消</button>
            <button type="submit" class="control-button primary compact" :disabled="writingAgentRunning || !chapterSequenceRemaining" data-testid="chapter-sequence-start">
              {{ writingAgentRunning ? '正在生成…' : '开始连续生成' }}
            </button>
          </footer>
        </form>
      </dialog>

      <ModelConnectionDangerDialogs v-if="current || settingsWindowOpen || libraryModelsOpen" />
      <StorageMigrationDialogs v-if="current" />
      <ProjectLifecycleDialogs />
      <PlanningAdoptionDialogs v-if="current" />
      <ContinuationReviewDialogs v-if="current" />
      <PlanningSeedDialogs v-if="current" />
      <ManuscriptConflictDialogs v-if="current" />
      <ChapterCardDialogs v-if="current" />

      <Transition name="revision-overlay" @before-leave="element => { (element as HTMLElement).inert = true; element.setAttribute('aria-hidden', 'true') }">
        <RevisionHistoryDialog v-if="showRevisions" />
      </Transition>
      <OutlineHistoryDialog
        v-if="outlineHistoryOpen"
        :open="outlineHistoryOpen"
        :title="outlineMode === 'total' ? '总纲' : outlineMode === 'volume' ? `第 ${selectedVolume} 卷卷纲` : '章纲'"
        :entries="outlineHistoryEntries"
        :loading="outlineHistoryLoading"
        :error="outlineHistoryError"
        :busy="outlineHistoryBusy"
        @close="outlineHistoryOpen = false"
        @restore="restoreOutlineHistory"
      />

      <CharacterConflictDialog v-if="current" />
      <ChapterDeleteDialog v-if="current" />
      <ChapterTrashWorkbench
        v-if="current && chapterTrashOpen && activeTab?.kind !== 'manuscript-prose-md'"
        :entries="chapterTrashEntries"
        :busy="busy"
        :order-locked="Boolean(chapterOrderIssue)"
        :format-time="formatChapterTrashTime"
        @close="chapterTrashOpen = false"
        @restore="restoreDeletedChapter"
      />

      <Teleport to="body">
        <LibraryDialogTransition @escape="!busy && (showTxtImport = false)">
          <ImportWorkspaceDialog v-if="showTxtImport" />
        </LibraryDialogTransition>
      </Teleport>
    </section>

    <!-- Independent VS Code Floating Popup Windows (Unified across Bookshelf & Active Novel!) -->
    <WorkbenchFloatingWindow
      v-if="desktop"
      :open="settingsWindowOpen"
      title="设置"
      :subtitle="current ? `通用设置与《${current.title}》作品专属设置 · 按 Esc 关闭` : '通用设置（对所有作品生效） · 按 Esc 关闭'"
      icon="settings"
      :default-width="1100"
      :default-height="720"
      test-id="floating-settings-window"
      @close="closeSettingsWindow"
    >
      <div class="vsc-floating-settings-scroll" data-testid="settings-workbench-loader">
        <div v-if="settingsSection === 'project' && mirrorLayoutPreview?.required" class="vsc-settings-migration-banner">
          <div>
            <b>分卷 .md 可读镜像目录升级</b>
            <small>检测到 {{ mirrorLayoutPreview.items?.length ?? 0 }} 份旧版平铺镜像，可备份后原子迁移至 V3 分卷目录。</small>
          </div>
          <button type="button" class="vsc-inline-btn primary" @click="openMirrorLayoutMigrationDialog">预览并迁移</button>
        </div>
        <SettingsWorkbench />
      </div>
    </WorkbenchFloatingWindow>

    <WorkbenchFloatingWindow
      v-if="desktop"
      :open="pluginMarketOpen"
      title="写作插件扩展"
      :subtitle="current ? `当前作品：${current.title}` : '全局扩展中心'"
      icon="plugins"
      :default-width="1080"
      :default-height="710"
      test-id="floating-plugins-window"
      @close="closePluginMarket"
    >
      <div class="vsc-floating-plugins-scroll" data-testid="plugin-market-page">
        <WritingPluginSettings
          :api="desktop.writingPlugins"
          :book-scope-key="current?.path || null"
          initial-section="discover"
        />
      </div>
    </WorkbenchFloatingWindow>

    <WorkbenchFloatingWindow
      v-if="desktop"
      :open="inspirationOpen"
      title="灵感知识库"
      :subtitle="current ? `可一键收入《${current.title}》` : '本地小说与视频剧情库'"
      icon="library"
      :default-width="1120"
      :default-height="730"
      test-id="floating-inspiration-window"
      @close="closeInspiration"
    >
      <InspirationLibrary
        :api="desktop"
        :visible="inspirationOpen"
        :book="current"
        :projects="projects"
        @close="closeInspiration"
        @models="openSettingsWindow('connection')"
      />
    </WorkbenchFloatingWindow>

    <WorkbenchFloatingWindow
      v-if="desktop"
      :open="Boolean(current && assistantPresented && aiInFloatingWindow)"
      :modal="false"
      title="AI 助手"
      :subtitle="current ? `${current.title} · 独立浮动对话窗` : ''"
      icon="ai-chat"
      :default-width="460"
      :default-height="640"
      test-id="floating-ai-window"
      @close="assistantPresented = false"
    >
      <div id="vsc-ai-floating-window-slot" class="vsc-ai-floating-slot" data-testid="ai-floating-window-slot" />
    </WorkbenchFloatingWindow>

    <!-- 5. 24px Bottom VS Code Status Bar -->
    <WorkbenchStatusBar v-if="desktop" />

    <div class="assistant-field-registrar" aria-hidden="true">
      <span v-assist-field="{ id: 'Appearance.motion', read: () => appearanceFields.motion.value, write: value => appearanceFields.setMotion(value as MotionLevel) }"></span>
      <span v-assist-field="{ id: 'Appearance.accent', read: () => appearanceFields.accent.value ?? '', write: value => appearanceFields.setAccent(value === '' ? null : String(value)) }"></span>
      <span v-assist-field="{ id: 'Appearance.brightness', read: () => appearanceFields.brightness.value, write: value => appearanceFields.setBrightness(Number(value)) }"></span>
      <span v-assist-field="{ id: 'Appearance.backdropMode', read: () => appearanceFields.backdrop.value.mode, write: value => appearanceFields.setBackdrop({ mode: value as BackdropMode }) }"></span>
      <span v-assist-field="{ id: 'Appearance.backdropFit', read: () => appearanceFields.backdrop.value.fit, write: value => appearanceFields.setBackdrop({ fit: value as BackdropFit }) }"></span>
    </div>
  </main>
</template>

<style>
.local-appearance-dialog.global-models-dialog { background: var(--surface); }
.vsc-floating-settings-scroll {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  padding: 0;
}
.vsc-floating-plugins-scroll {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  padding: 12px 16px 24px;
}
.vsc-settings-migration-banner {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin: 10px 20px 0;
  padding: 10px 14px;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: 6px;
  background: var(--vsc-bg-sidebar, var(--surface-raised));
}
.vsc-settings-migration-banner b { display: block; font-size: 13px; margin-bottom: 2px; }
.vsc-settings-migration-banner small { color: var(--vsc-fg-muted, var(--muted)); font-size: 12px; }
.vsc-ai-floating-slot {
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
}
.vsc-ai-floating-slot > .assistant-panel {
  flex: 1 1 auto;
  height: 100%;
  border: 0 !important;
}
.writing-preference-group > .writing-full-flow-note { grid-column: 1 / -1; }
.foundation-save-state { align-self: center; color: var(--color-muted); font-size: var(--type-meta, 12px); white-space: nowrap; }
.foundation-save-state[data-state='error'] { color: var(--danger); }

.structured-editor.character-atlas-workbench {
  min-inline-size: 0;
  min-block-size: 0;
  padding: var(--archive-gutter, 1rem);
  gap: 1rem;
  grid-template-rows: auto minmax(0, 1fr);
}
.character-atlas-workbench > .timeline-workbench-header {
  gap: 1rem;
  min-block-size: 0;
  padding-block-end: .875rem;
  flex-direction: row;
  align-items: center;
}
.character-atlas-workbench > .timeline-workbench-header h2 {
  font: 600 var(--archive-heading-size, 1.5rem)/1.3 var(--serif);
}
.character-atlas-workbench > .timeline-workbench-header p:not(.eyebrow) {
  font-size: var(--archive-text-small, .75rem);
  max-inline-size: 48em;
}
.character-atlas-view-switch { display: flex; gap: .25rem; flex-shrink: 0; }
.character-atlas-view-switch button {
  min-block-size: 2.5em;
  padding: .5em .75em;
  border: 1px solid var(--color-line);
  background: var(--color-surface);
  color: var(--color-ink);
  font: 500 var(--archive-text-control, .875rem)/1.4 var(--sans);
  cursor: pointer;
}
.character-atlas-view-switch button[aria-pressed=true] {
  color: var(--color-surface);
  background: var(--color-ink);
  border-color: var(--color-ink);
}
.character-atlas-view-switch button:focus-visible {
  outline: 2px solid var(--color-jade);
  outline-offset: 2px;
}

.settings-page .settings-page-section > header > div:first-child > small,
.settings-page .ai-connection-card > header small { display: block; }
.settings-page .settings-page-section > header > div:first-child > small {
  max-width: 660px;
  margin-top: 4px;
  font-size: 12px !important;
  line-height: 1.6;
}
.settings-page .ai-connection-card > header small {
  overflow: hidden;
  color: var(--muted);
  font-size: 11px !important;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.ai-connection-fields label > small {
  color: var(--muted);
  font-size: 11px !important;
  font-weight: 400;
  line-height: 1.5;
}
.ai-connection-fields label > small.ai-field-error,
.ai-connection-fields label > small.ai-field-warning { color: var(--cinnabar); }

.ai-settings-danger-dialog {
  width: min(620px, calc(100vw - 48px));
  max-height: calc(100vh - 48px);
  overflow: auto;
  border: 1px solid var(--line-strong);
  background: var(--surface-raised);
  box-shadow: 0 24px 70px rgba(31, 34, 29, .24);
}
.ai-settings-danger-dialog.compact { width: min(540px, calc(100vw - 48px)); }
.ai-settings-danger-dialog > header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 20px;
  padding: 24px 26px 18px;
  border-bottom: 1px solid var(--line);
}
.ai-settings-danger-dialog > header h2 { margin: 5px 0 0; font-size: 22px; }
.ai-settings-danger-dialog > header > button {
  width: 40px;
  height: 40px;
  display: grid;
  flex: 0 0 auto;
  place-items: center;
  border: 0;
  background: transparent;
}
.ai-settings-danger-dialog > p { margin: 0; padding: 18px 26px 0; color: var(--ink-2); line-height: 1.7; }
.ai-settings-impact {
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
  margin: 18px 26px 0;
  padding: 14px;
  border-left: 3px solid var(--cinnabar);
  background: rgba(161, 61, 47, .06);
}
.ai-settings-impact b { flex-basis: 100%; font-size: 13px; }
.ai-settings-impact span { padding: 5px 8px; border: 1px solid var(--line); background: var(--surface); font-size: 12px; }
.ai-settings-impact.quiet { border-left-color: var(--jade); background: var(--jade-wash); }
.ai-settings-danger-dialog > label { display: grid; gap: 7px; padding: 18px 26px 0; color: var(--muted); font-size: 12px; }
.ai-settings-danger-dialog > label select { width: 100%; min-height: 40px; padding: 0 10px; border: 1px solid var(--line-strong); background: var(--surface); }
.ai-settings-danger-dialog > footer { display: flex; justify-content: flex-end; gap: 9px; margin-top: 22px; padding: 16px 26px; border-top: 1px solid var(--line); }
.ai-settings-danger-dialog .trash-confirm { color: var(--cinnabar); border-color: var(--cinnabar); }
</style>
