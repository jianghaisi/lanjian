import { computed, ref, watch } from 'vue'

// Explicit live ports preserve the existing book/request scope and draft ownership.
export function createWorldbuildingState(ports) {
  const preparationMode = ref('automatic')

  const realms = ref([])

  const powerSystem = ref({ overview: '' })

  const cheatSystem = ref({ overview: '' })

  const systemTemplate = ref('')

  const foundation = ref({
    creationPath: 'materials',
    worldView: '',
    useRealms: false,
    useSystem: false,
    characters: []
  })

  const bookProfile = ref({
    genre: '玄幻',
    subgenre: '',
    coreIdea: '',
    plannedVolumes: 3,
    chaptersPerVolume: 40,
    targetWordsPerChapter: 3000,
    targetWords: 360_000,
    audienceScale: '',
    defaultPov: '',
    narrativeDistance: '',
    writingStyle: '',
    proseExpansionMode: 'web-serial',
    reviewStrictness: 'balanced',
    chapterGenerationMode: 'reviewed',
    autosaveEnabled: true,
    autosaveDelayMs: 1500,
    autosaveMergeWindowMs: 300000
  })

  const foundationDraft = ref(null)

  const foundationSectionDraft = ref(null)

  const foundationSectionRunning = ref('')
  const foundationSectionProgressVisible = ref(false)
  const foundationSectionError = ref('')
  const foundationGenerationPreview = ref(null)

  const researchSettings = ref({
    baseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
    model: 'doubao-seed-2-0-lite-260428',
    apiKey: '',
    apiKeyConfigured: false
  })

  const researchResult = ref(null)

  const researchProgress = ref({ visible: false, status: 'idle', percent: 0, detail: '' })
  const researchContinuation = ref('')

  const researchQuery = ref('')

  const sourceCards = ref([])

  const materialSection = ref('notes')

  const materialSearch = ref('')

  const creatingSource = ref(false)

  const sourceDraft = ref({ title: '', excerpt: '', userNotes: '' })
  const sourceDiscardOpen = ref(false)
  let sourceDiscardResolver = null
  let sourceDiscardPromise = null
  function requestSourceDiscard() {
    if (sourceDiscardPromise) return sourceDiscardPromise
    sourceDiscardOpen.value = true
    sourceDiscardPromise = new Promise((resolve) => {
      sourceDiscardResolver = resolve
    }).finally(() => {
      sourceDiscardOpen.value = false
      sourceDiscardResolver = null
      sourceDiscardPromise = null
    })
    return sourceDiscardPromise
  }
  function resolveSourceDiscard(shouldDiscard) {
    sourceDiscardResolver?.(Boolean(shouldDiscard))
  }
  const materialSections = {
    notes: { title: '灵感便签', description: '记录想法，供后续写作按需参考' },
    manual: { title: '我的资料', description: '只收藏参考资料，写作时可按需参考' },
    research: { title: '联网采风' }
  }
  const materialSectionInfo = computed(() => materialSections[materialSection.value] || materialSections.manual)

  // 事件提炼分段已取消：历史会话若仍停在旧分段，回落到自备资料。
  watch(materialSection, (section) => {
    if (!materialSections[section]) materialSection.value = 'manual'
  })

  const foundationMissing = computed(() => ports.workflowStatus.value?.missingForChapterOutline || ['正在核对创作前置'])

  const foundationReady = computed(() => Boolean(ports.workflowStatus.value?.readyForChapterOutline))

  const researchSourcesIssue = computed(
    () => ports.workspaceBootstrapIssues.value.find((item) => item.id === 'researchSourcesUnreadable') || null
  )

  const researchEventsIssue = computed(
    () => ports.workspaceBootstrapIssues.value.find((item) => item.id === 'researchEventsUnreadable') || null
  )

  const sourceDraftDirty = computed(() => {
    if (creatingSource.value) return Object.values(sourceDraft.value).some((value) => String(value || '').trim())
    const source = ports.selectedSource.value
    if (!source) return false
    return (
      sourceDraft.value.title !== source.title ||
      sourceDraft.value.excerpt !== source.excerpt ||
      sourceDraft.value.userNotes !== source.userNotes
    )
  })

  return {
    preparationMode,
    realms,
    powerSystem,
    cheatSystem,
    systemTemplate,
    foundation,
    bookProfile,
    foundationDraft,
    foundationSectionDraft,
    foundationSectionRunning,
    foundationSectionProgressVisible,
    foundationSectionError,
    researchSettings,
    researchResult,
    researchProgress,
    researchContinuation,
    researchQuery,
    sourceCards,
    materialSection,
    materialSearch,
    creatingSource,
    sourceDraft,
    sourceDiscardOpen,
    requestSourceDiscard,
    resolveSourceDiscard,
    materialSectionInfo,
    foundationMissing,
    foundationReady,
    researchSourcesIssue,
    researchEventsIssue,
    sourceDraftDirty,
    foundationGenerationPreview,
  }
}
