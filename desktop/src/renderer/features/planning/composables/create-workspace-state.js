import { computed, ref } from 'vue'
import { planningChapterCatalog } from '../services/planning-directory'

// Explicit live ports preserve the existing book/request scope and draft ownership.
export function createPlanningState(ports) {
  const totalOutline = ref('')

  const volumeOutline = ref('')

  const outlineMode = ref('total')

  const outlineInspectorOpen = ref(false)

  const selectedVolume = ref(null)

  const outlineEditor = ref(null)

  const outlineComposing = ref(false)

  const outlineLeaveDialog = ref(null)

  const outlineVolumeDialog = ref(null)

  const outlineLeavePending = ref(false)

  const outlineSaveRace = ref('')

  const planningStartState = ref('idle')

  const planningStartError = ref('')

  const planningConfigOpen = ref(false)

  const planningProgressVisible = ref(true)

  const outlineLoading = ref('')

  const outlineOpenError = ref('')

  const lastPlanningLeaf = ref('total-outline')

  const planningJob = ref(null)
  const planningRecoveryDraft = ref(null)

  const planningDraft = ref(null)

  const planningDraftSaveState = ref('saved')
  const planningOutlineChoiceOpen = ref(false)

  const planningAdoptionPreview = ref(null)

  const planningVolumeStructurePreview = ref(null)

  const planningVolumeOutlinePreview = ref(null)

  const planningChapterDetailPreview = ref(null)

  const planningCharacterSeedPreview = ref(null)

  const planningWorldSeedPreview = ref(null)

  const planningPowerSystemPreview = ref(null)

  const planningCheatSystemPreview = ref(null)

  const planningAdoptionBusy = ref(false)

  const planningDetailJob = ref(null)
/** 已有本卷章纲时等待作者选择“接着生成 / 覆盖生成”。 */
const chapterDetailChoice = ref(null)
  const planningGenerationPreview = ref(null)
  const planningDetailGenerationPreview = ref(null)

  const planningDetailStatuses = ref([])

  const ideas = ref([])

  const ideaGenerations = ref([])

  const ideaGenerationInstruction = ref('')

  const ideaSourceTask = ref(null)

  const ideaSourceIssue = ref('')

  const ideaGenerationRunning = computed(() =>
    ideaGenerations.value.some((task) => ['queued', 'preparing', 'running', 'streaming'].includes(task.status))
  )

  const creatingIdea = ref(false)

  const ideaDraft = ref({ title: '', content: '', targetType: '' })

  const ideaGenerationSource = ref(null)

  const outlinePlanning = ref({
    totalRevision: 0,
    totalOutlineExists: false,
    externalChangeDetected: false,
    assignedEventIds: [],
    unplacedEventIds: [],
    volumes: [],
    chapterPlacements: [],
    eventChapterPlacements: []
  })

  const volumeDraft = ref('')

  const lastSavedTotalOutline = ref('')

  const expansionOpen = ref(false)

  const expansionSource = ref(null)

  const expansionTasks = ref([])

  const expansionLoading = ref(false)

  const expansionBusy = ref(false)

  const expansionError = ref('')

  const standaloneOutlineEntries = ref([])

  const plannedChapter = ref(null)

  const plannedChapterTitle = ref('')

  const plannedChapterContent = ref('')

  const plannedChapterBusy = ref(false)

  const plannedChapterStarting = ref(false)

  const plannedOutlineRecovery = ref(null)

  const plannedOutlineRecoveryError = ref('')

  const outlineRecoveryDrafts = ref([])

  const outlineRecoveryShelfError = ref('')

  const plannedChapterError = ref('')

  const plannedChapterComposing = ref(false)

  const plannedChapterDirty = computed(() =>
    Boolean(
      plannedChapter.value &&
        (plannedChapterTitle.value !== plannedChapter.value.title ||
          plannedChapterContent.value !== plannedChapter.value.content)
    )
  )

  const expansionPreview = ref(null)

  const expansionNotice = ref('')

  const expansionParentKey = computed(() =>
    outlineMode.value === 'total'
      ? 'total'
      : outlineMode.value === 'volume' && selectedVolume.value
        ? `volume-${selectedVolume.value}`
        : null
  )

  const lastSavedVolumeOutline = ref('')

  const planningMaterialsReady = computed(
    () =>
      ports.workflowStatus.value?.steps.some((step) => step.id === 'materials' && step.state === 'complete') === true
  )

  const outlinePlanningIssue = computed(
    () => ports.workspaceBootstrapIssues.value.find((item) => item.id === 'outlinePlanningUnreadable') || null
  )

  const outlineDocumentLocked = computed(() =>
    Boolean(outlinePlanningIssue.value || (ports.chapterOrderIssue.value && outlineMode.value === 'chapter'))
  )

  const outlineStorageKey = computed(() =>
    outlineMode.value === 'total'
      ? 'total'
      : `${outlineMode.value}:${outlineMode.value === 'volume' ? selectedVolume.value : ports.selectedId.value}`
  )

  const outlineStorageDescription = computed(() => ports.outlineStorageFeedback.describe(outlineStorageKey.value))

  const planningRunning = computed(() => planningJob.value?.status === 'running')

  const planningDetailRunning = computed(() => planningDetailJob.value?.status === 'running')

  const planningTotalConfirmed = computed(() => outlinePlanning.value?.totalApproval?.status === 'confirmed')

  const planningVolumesConfirmed = computed(() =>
    Boolean(
      planningDraft.value?.volumes.length &&
        planningDraft.value.volumes.every(
          (volume) =>
            planningDraft.value?.adoption?.volumeOutlines?.some((item) => item.order === volume.order) &&
            outlinePlanning.value?.volumes?.find((item) => item.volume === volume.order)?.approval?.status ===
              'confirmed'
        )
    )
  )

  const planningDetailCandidates = computed(
    () => planningDraft.value?.chapterDetails?.flatMap((item) => item.chapters) || []
  )

  const planningFoundationAdoptedCount = computed(() => {
    const adoption = planningDraft.value?.adoption
    return (
      Number(Boolean(adoption?.characterSeeds)) +
      Number(Boolean(adoption?.worldSeed)) +
      Number(Boolean(adoption?.powerSystem)) +
      Number(Boolean(adoption?.cheatSystem))
    )
  })

  const planningFoundationReady = computed(() => planningFoundationAdoptedCount.value === 4)

  const planningAdoptionStageLabel = computed(() => {
    const adoption = planningDraft.value?.adoption
    if (!adoption?.characterSeeds) return '前置设定 0/4 · 先定人物'
    if (!adoption.worldSeed) return '前置设定 1/4 · 再定世界'
    if (!adoption.powerSystem) return '前置设定 2/4 · 再定力量'
    if (!adoption.cheatSystem) return '前置设定 3/4 · 再定特殊优势'
    if (!adoption.totalOutline) return '前置设定 4/4 · 总纲待采用'
    if (!adoption.volumeStructure) return `总纲已采用 · 正式版本 ${adoption.totalOutline.revision}`
    if (!planningTotalConfirmed.value) return '篇卷目录已建立 · 可继续生成卷纲'
    if (ports.nextPlanningVolumeCandidate.value)
      return `总纲已确认 · 已采用 ${ports.adoptedPlanningVolumeCount.value}/${planningDraft.value?.volumes.length || 0} 卷`
    if (!planningVolumesConfirmed.value) return '卷纲候选已采用 · 全部卷纲确认后生成章纲'
    if (ports.nextPlanningDetailVolume.value)
      return `卷纲已确认 · 第 ${ports.nextPlanningDetailVolume.value.order} 卷章纲待生成`
    if (ports.nextPlanningChapterDetailCandidate.value)
      return `详细章纲已齐 · 已写入 ${ports.adoptedPlanningChapterCount.value}/${planningDetailCandidates.value.length} 章`
    return `正式章纲已逐章写入 · ${ports.adoptedPlanningChapterCount.value} 章`
  })

  const planningAdoptionMarker = computed(() => {
    if (!planningFoundationReady.value) return ['人', '界', '势', '异'][planningFoundationAdoptedCount.value] || '人'
    if (!planningDraft.value?.adoption?.totalOutline) return '纲'
    if (!planningDraft.value?.adoption?.volumeStructure) return '卷'
    if (!planningVolumesConfirmed.value) return ports.adoptedPlanningVolumeCount.value ? '审' : '采'
    if (ports.nextPlanningDetailVolume.value) return '章'
    return ports.nextPlanningChapterDetailCandidate.value ? '采' : '审'
  })

  const planningAdoptionGuidance = computed(() => {
    const adoption = planningDraft.value?.adoption
    if (!adoption?.characterSeeds) return '先核对人物种子；只建立稳定锚点，不生成虚构的章节状态。'
    if (!adoption.worldSeed) return '人物锚点已建立；下一步核对世界种子，不覆盖其他本书设定。'
    if (!adoption.powerSystem) return '世界种子已采用；下一步核对力量体系总述，不自动拆成境界。'
    if (!adoption.cheatSystem) return '力量体系已采用；下一步核对金手指或特殊优势，不改系统模板。'
    if (!adoption.totalOutline) return '四项前置设定已经明确；现在再采用基于这些设定生成的总纲。'
    if (!adoption.volumeStructure) return '下一步只建立卷号与卷名，不写卷纲正文。'
    if (!planningTotalConfirmed.value) return '目录已建立；可直接到卷纲界面生成卷纲正文。'
    if (ports.nextPlanningVolumeCandidate.value)
      return `已采用 ${ports.adoptedPlanningVolumeCount.value}/${planningDraft.value?.volumes.length || 0} 卷。`
    if (!planningVolumesConfirmed.value) return '卷纲候选已进入正式编辑区；可继续分批生成章纲。'
    if (ports.nextPlanningDetailVolume.value) return '卷纲已准备好；直接按卷分批生成章纲。'
    if (ports.nextPlanningChapterDetailCandidate.value)
      return `详细章纲候选已齐备；下一步预览并写入第 ${ports.nextPlanningChapterDetailCandidate.value.chapter} 章。`
    return '详细章纲已逐章进入正式编辑区。'
  })

  const planningStageLabel = computed(
    () =>
      ({
        blueprint: '创作蓝图',
        totalOutline: '全书总纲',
        volumePlan: '分卷规划'
      })[planningJob.value?.stage] || '准备中'
  )

  const ideaDraftDirty = computed(() => {
    if (creatingIdea.value)
      return Boolean(ideaDraft.value.title.trim() || ideaDraft.value.content.trim() || ideaDraft.value.targetType)
    const idea = ports.selectedIdea.value
    if (!idea) return false
    return (
      ideaDraft.value.title !== idea.title ||
      ideaDraft.value.content !== idea.content ||
      (ideaDraft.value.targetType || '') !== (idea.targetType || '')
    )
  })

  const selectedVolumeMeta = computed(
    () => outlinePlanning.value.volumes.find((item) => item.volume === selectedVolume.value) || null
  )

  const outlineFullCatalog = computed(() => {
    // 谋篇回收站里的章纲只隐藏目录条目，磁盘上的章纲文件保持原样。
    const trashedChapters = new Set((outlinePlanning.value.deletedPlannedChapters || []).map((item) => item.chapterId))
    return planningChapterCatalog(
      ports.chapters.value,
      standaloneOutlineEntries.value.filter((entry) => !trashedChapters.has(entry.chapterId)),
      outlinePlanning.value.chapterPlacements || [],
      outlinePlanning.value.volumes
    )
  })

  const planningOutlineReview = computed(() =>
    outlineMode.value === 'total'
      ? outlinePlanning.value.totalReview || null
      : outlineMode.value === 'volume'
        ? selectedVolumeMeta.value?.review || null
        : null
  )

  const planningOutlineApproval = computed(() =>
    outlineMode.value === 'total'
      ? outlinePlanning.value.totalApproval || null
      : outlineMode.value === 'volume'
        ? selectedVolumeMeta.value?.approval || null
        : null
  )

  const planningOutlineDirty = computed(() =>
    outlineMode.value === 'total'
      ? totalOutline.value !== lastSavedTotalOutline.value
      : outlineMode.value === 'volume'
        ? volumeOutline.value !== lastSavedVolumeOutline.value
        : false
  )

  const planningReviewLabel = computed(
    () =>
      ({
        clear: '本地预审通过',
        attention: '有规划提示',
        acknowledged: '本版提示已知'
      })[planningOutlineReview.value?.status] || '等待预审'
  )

  const planningApprovalLabel = computed(
    () =>
      ({
        missing: '正文待写',
        'needs-review': '预审待处理',
        blocked: '等待总纲确认',
        ready: '可以正式确认',
        confirmed: '本版正式确认',
        stale: '正式确认已失效'
      })[planningOutlineApproval.value?.status] || '等待确认'
  )

  return {
    totalOutline,
    volumeOutline,
    outlineMode,
    outlineInspectorOpen,
    selectedVolume,
    outlineEditor,
    outlineComposing,
    outlineLeaveDialog,
    outlineVolumeDialog,
    outlineLeavePending,
    outlineSaveRace,
    planningStartState,
    planningStartError,
    planningConfigOpen,
    planningProgressVisible,
    outlineLoading,
    outlineOpenError,
    lastPlanningLeaf,
    planningJob,
    planningRecoveryDraft,
    planningDraft,
    planningDraftSaveState,
    planningAdoptionPreview,
    planningVolumeStructurePreview,
    planningVolumeOutlinePreview,
    planningChapterDetailPreview,
    planningCharacterSeedPreview,
    planningWorldSeedPreview,
    planningPowerSystemPreview,
    planningCheatSystemPreview,
    planningAdoptionBusy,
    planningOutlineChoiceOpen,
    planningGenerationPreview,
    chapterDetailChoice,
    planningDetailGenerationPreview,
    planningDetailJob,
    planningDetailStatuses,
    ideas,
    ideaGenerations,
    ideaGenerationInstruction,
    ideaSourceTask,
    ideaSourceIssue,
    ideaGenerationRunning,
    creatingIdea,
    ideaDraft,
    ideaGenerationSource,
    outlinePlanning,
    volumeDraft,
    lastSavedTotalOutline,
    expansionOpen,
    expansionSource,
    expansionTasks,
    expansionLoading,
    expansionBusy,
    expansionError,
    standaloneOutlineEntries,
    plannedChapter,
    plannedChapterTitle,
    plannedChapterContent,
    plannedChapterBusy,
    plannedChapterStarting,
    plannedOutlineRecovery,
    plannedOutlineRecoveryError,
    outlineRecoveryDrafts,
    outlineRecoveryShelfError,
    plannedChapterError,
    plannedChapterComposing,
    plannedChapterDirty,
    expansionPreview,
    expansionNotice,
    expansionParentKey,
    lastSavedVolumeOutline,
    planningMaterialsReady,
    outlinePlanningIssue,
    outlineDocumentLocked,
    outlineStorageKey,
    outlineStorageDescription,
    planningRunning,
    planningDetailRunning,
    planningTotalConfirmed,
    planningVolumesConfirmed,
    planningDetailCandidates,
    planningFoundationAdoptedCount,
    planningFoundationReady,
    planningAdoptionStageLabel,
    planningAdoptionMarker,
    planningAdoptionGuidance,
    planningStageLabel,
    ideaDraftDirty,
    selectedVolumeMeta,
    outlineFullCatalog,
    planningOutlineReview,
    planningOutlineApproval,
    planningOutlineDirty,
    planningReviewLabel,
    planningApprovalLabel
  }
}
