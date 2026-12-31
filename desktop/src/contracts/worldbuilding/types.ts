export type GenreCatalogItem = { id: string; name: string; aliases: string[]; substyles: string[] }

export type ResearchSettings = {
  baseUrl: string
  model: string
  apiKeyConfigured: boolean
}

export type ResearchSource = { title: string; url: string }

export type SourceType = 'manual' | 'web' | 'toutiao' | 'douyin-baike' | 'douyin-video' | 'other'

export type SourceCard = {
  id: string
  provider: string
  sourceType: SourceType
  externalId?: string
  url?: string
  title: string
  author?: string
  publishedAt?: string
  capturedAt: string
  updatedAt?: string
  excerpt: string
  userNotes: string
  /** Traceable pages cited by an aggregated web-research result. */
  references?: ResearchSource[]
  contentHash: string
}

export type SourceCardCreateInput = Pick<SourceCard, 'title' | 'excerpt' | 'userNotes'> &
  Partial<Pick<SourceCard, 'url' | 'author' | 'publishedAt' | 'sourceType' | 'provider' | 'references'>>

export type SourceCardUpdateInput = Pick<SourceCard, 'title'> &
  Partial<Pick<SourceCard, 'userNotes' | 'url' | 'excerpt' | 'author' | 'publishedAt'>>

export type ResearchResult = {
  query: string
  content: string
  sources: ResearchSource[]
  searchedQueries: string[]
  webSearchCalls: number
  model: string
}

export type ProseExpansionMode = 'web-serial' | 'balanced' | 'compact'

export type ReviewStrictness = 'balanced' | 'strict'

export type ChapterGenerationMode = 'fast' | 'reviewed'

export type BookProfile = {
  /** Main-issued compare-and-swap token; never a field-assistant editing target. */
  revision?: string
  /** Request-only references. Main resolves and verifies source metadata. */
  assistantCandidateIds?: string[]
  genre: string
  subgenre: string
  coreIdea: string
  plannedVolumes: number
  chaptersPerVolume: number
  targetWordsPerChapter: number
  /** Derived from the three length-plan factors; not an independently editable target. */
  targetWords: number
  audienceScale: string
  defaultPov: string
  narrativeDistance: string
  writingStyle: string
  proseExpansionMode: ProseExpansionMode
  reviewStrictness: ReviewStrictness
  /** Missing/fast on older projects; current projection and new saves use reviewed (full flow). */
  chapterGenerationMode?: ChapterGenerationMode
  autosaveEnabled: boolean
  autosaveDelayMs: number
  autosaveMergeWindowMs: number
}

export type FoundationDraftProposal = {
  worldView: string
  useRealms: boolean
  realms: RealmLevel[]
  useSystem: boolean
  systemTemplate: string
  rationale: string
}

export type RealmLevel = { id: string; name: string; description: string }

export type FoundationDraftSection = 'worldView' | 'characters' | 'realms' | 'systemTemplate'
export type FoundationCharacter = { id: string; name: string; introduction: string }

/** 按块起草：只填该块字段，其余留空；作者逐块接受后才进编辑器。 */
export type FoundationSectionDraft = {
  section: FoundationDraftSection
  rationale: string
  worldView: string
  useRealms: boolean
  realms: RealmLevel[]
  useSystem: boolean
  systemTemplate: string
  characters?: FoundationCharacter[]
}

/** 仅在进程内存在的 AI 生成预览；不会写入书稿或候选存储。 */
export type FoundationGenerationPreview = {
  operationId: string
  workItemId: string
  kind: 'text' | 'named-items' | 'structured'
  transport: 'stream' | 'staged'
  streamUnavailable: boolean
  phase: 'preparing' | 'generating' | 'parsing'
  message: string
  content: string
}

export type PowerSystemData = { overview: string }

export type CheatSystemData = { overview: string }

export type FoundationData = {
  creationPath: 'research' | 'materials'
  worldView: string
  useRealms: boolean
  useSystem: boolean
  characters?: FoundationCharacter[]
}

export type FoundationStatus = {
  readyForChapterOutline: boolean
  readyForProse: boolean
  missing: string[]
}
