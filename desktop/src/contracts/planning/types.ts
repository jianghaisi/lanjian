import type { Chapter } from '../manuscript/types'
import type { CreativePolicyRecord } from '@lanjian/writing-plugin-contracts'
import type { ChapterContractVersionRef } from '../assistant/types'
import type { CharacterStateView } from '../characters/types'
import type { CheatSystemData, FoundationData, PowerSystemData } from '../worldbuilding/types'

export const ideaTargetTypes = ['character', 'location', 'item', 'organization', 'world_rule', 'event', 'outline'] as const
/** 与 main/core/ports 的 WorkspaceIdeaTargetType 保持一致；只影响分组与提升通道。 */
export type IdeaTargetType = (typeof ideaTargetTypes)[number]
/** 便签可提升成的正式目标：设定类实体或全书总纲。 */
export type IdeaView = {
  generationSource?: { taskId: string; optionIndex: number }
  id: string
  title: string
  content: string
  targetType: IdeaTargetType | null
  createdAt: string
  updatedAt: string
}

export type IdeaGenerationInput = {
  operationId: string
  ideaId: string
  expectedUpdatedAt: string
  mode: 'diverge' | 'synopsis'
  instruction: string
}

export type VolumeGenerationJob = {
  id: string; workItemId: string; proposalId: string
  status: 'running' | 'completed' | 'cancelled' | 'failed'
  orders: number[]; completed: number[]; skipped: number[]; current: number | null; error?: string
  /** 当前正在生成卷的只读流式预览；换卷或任务结束时清空，不进入持久化。 */
  preview?: { transport: 'stream' | 'staged'; streamUnavailable: boolean; message: string; content: string } | null
}

export type PlanningOutlineSource = {
  projectFingerprint: string
  key: string
  kind: 'summary' | 'volume' | 'chapter'
  title: string
  content: string
  revision: string
}

export type OutlineExpansionInput = {
  parentKey: string
  expectedRevision: string
  count: number
  instruction: string
}

export type OutlineExpansionTaskInput = OutlineExpansionInput & { operationId: string }

export type OutlineExpansionTask = {
  id: string
  status: IdeaGenerationTask['status']
  createdAt: string
  model: string
  request: OutlineExpansionTaskInput
  sourceStale: boolean
  proposal: OutlineExpansionProposal | null
  error: string | null
  rawResult?: string
  adoptedKeys?: string[]
}

export type OutlineExpansionAdoptionPreview = {
  token: string
  taskId: string
  parentTitle: string
  children: Array<{ key: string; title: string; content: string }>
}

export type OutlineExpansionAdoptionResult = { keys: string[]; mirrorPending: boolean }

export type OutlineExpansionProposal = {
  creativePolicy?: CreativePolicyRecord[]
  methodVersion?: 'story-v1'
  id: string
  createdAt: string
  source: PlanningOutlineSource
  sourceStale: boolean
  childType: 'volume' | 'chapter'
  children: Array<{
    title: string
    content: string
    events: Array<{ time: string; characters: string[]; location: string; event: string }>
  }>
}

export type IdeaGenerationProposal = {
  options: Array<{ title: string; content: string; rationale: string }>
}

export type IdeaGenerationTask = {
  id: string
  ideaId: string
  mode: IdeaGenerationInput['mode']
  status: 'queued' | 'preparing' | 'running' | 'streaming' | 'succeeded' | 'cancelled' | 'failed' | 'interrupted'
  model: string
  createdAt: string
  sourceStale: boolean
  proposal: IdeaGenerationProposal | null
  error: string | null
  rawResult?: string
}

export type IdeaSaveInput = {
  generationSource?: { taskId: string; optionIndex: number }
  id?: string
  title: string
  content: string
  targetType?: IdeaTargetType | null
}

export type OutlineMirrorRecoveryPreview = {
  token: string
  chapterId: number
  sqliteContent: string
  externalContent: string
  expiresAt: string
}

export type OutlineMirrorRecoveryResult = {
  outline: PlannedChapterOutline
  previousOutlineVersionId: string
  importedExternalHash: string
  mirrorPending: boolean
}

export type OutlineVolume = number | 'total'

export type VolumeOutline = { volume: number; title: string; content: string; currentVersionId?: string }

export type ChapterOutlineEntry = {
  chapterId: number
  title: string
  revision: string
  volume: number | null
  hasManuscript: boolean
  mirrorStatus: 'pending' | 'synced' | 'conflict' | 'failed'
}

export type PlannedChapterOutline = ChapterOutlineEntry & { content: string; currentVersionId?: string }

export type PlannedChapterOutlineUpdate = {
  chapterId: number
  title: string
  content: string
  expectedRevision: string
}

export type PlannedChapterStartInput = { chapterId: number; expectedRevision: string }

export type PlannedChapterStartResult = { chapter: Chapter; created: boolean; mirrorPending: boolean }

export type OutlineList = {
  total: { content: string; currentVersionId?: string } | null
  volumes: VolumeOutline[]
  chapterOutlines?: ChapterOutlineEntry[]
}

export type OutlineDocument = { volume?: number; title?: string; content: string; currentVersionId?: string }

export type OutlineUpdateResult = {
  success: true
  volume: OutlineVolume
  content: string
  storageMode?: 'files' | 'sqlite'
  mirrorStatus?: 'pending' | 'synced' | 'conflict' | 'failed'
}

export type ChapterOutlineDocument = {
  chapterId: number
  content: string
  title?: string
  currentVersionId?: string
  storageMode?: 'files' | 'sqlite'
  mirrorStatus?: 'pending' | 'synced' | 'conflict' | 'failed'
}

export type OutlineReviewIssue = {
  code: string
  level: 'error' | 'warning'
  message: string
}

export type ChapterOutlineReview = {
  upstream?: import('./upstream-review-contracts').ChapterUpstreamReview
  status: 'missing' | 'needs-changes' | 'ready' | 'confirmed' | 'stale'
  canConfirm: boolean
  issues: OutlineReviewIssue[]
  metrics: {
    beatCount: number
    forbiddenCount: number
    formalEventCount: number
    boundaryCount: number
    foreshadowCount: number
  }
  confirmedAt?: string
}

export type PlanningOutlineReviewIssue = {
  code: string
  level: 'warning' | 'info'
  message: string
  suggestion: string
}

export type PlanningOutlineReview = {
  scope: OutlineVolume
  status: 'clear' | 'attention' | 'acknowledged'
  issues: PlanningOutlineReviewIssue[]
  metrics: {
    characterCount: number
    sectionCount: number
    causalCueCount: number
    eventCount: number
    chapterCount: number
  }
  fingerprint: string
  acknowledgedAt?: string
}

export type PlanningOutlineApproval = {
  scope: OutlineVolume
  status: 'missing' | 'needs-review' | 'blocked' | 'ready' | 'confirmed' | 'stale'
  canConfirm: boolean
  reason: string
  fingerprint: string
  confirmedAt?: string
}

export type ChapterOutlinePlanningStatus = {
  chapterId: number
  hasContent: boolean
  volume?: number
  basedOnTotalRevision?: number
  basedOnVolumeRevision?: number
  volumeRevision?: number
  stale: boolean
  reason: 'missing' | 'untracked' | 'current' | 'upstream-changed'
  review: ChapterOutlineReview
  contractVersion?: ChapterContractVersionRef
}

export type OutlinePlanningVolume = {
  volume: number
  title: string
  eventIds: string[]
  origin: 'planned' | 'existing-outline'
  revision: number
  outlineExists: boolean
  externalChangeDetected: boolean
  review: PlanningOutlineReview
  approval: PlanningOutlineApproval
}

/** 谋篇目录的回收站记录：只做可逆隐藏，磁盘上的大纲文件保持原样。 */
export type DeletedOutlineVolume = {
  volume: number
  title: string
  deletedAt: string
}

export type DeletedPlannedChapter = {
  chapterId: number
  volume: number | null
  title: string
  deletedAt: string
}

export type OutlinePlanningStatus = {
  totalRevision: number
  totalOutlineExists: boolean
  externalChangeDetected: boolean
  totalReview: PlanningOutlineReview
  totalApproval: PlanningOutlineApproval
  assignedEventIds: string[]
  unplacedEventIds: string[]
  volumes: OutlinePlanningVolume[]
  chapterPlacements: Array<{ chapterId: number; volume: number }>
  eventChapterPlacements: Array<{ eventId: string; chapterId: number }>
  deletedVolumes: DeletedOutlineVolume[]
  deletedPlannedChapters: DeletedPlannedChapter[]
  chapter?: ChapterOutlinePlanningStatus
}

export type PlanningStage = 'blueprint' | 'totalOutline' | 'volumePlan'

export type PlanningChapterDetailStage = 'chapterDetail'

export type PlanningJobStatus = 'running' | 'completed' | 'cancelled' | 'failed'

export type PlanningCharacterSeed = {
  name: string
  role: string
  arcSeed: string
}

export type PlanningBlueprintProposal = {
  premise: string
  worldView: string
  characters: PlanningCharacterSeed[]
  powerSystem: string
  cheatSystem: string
  rationale: string
}

export type PlanningTotalOutlineProposal = {
  title: string
  summary: string
  content: string
}

export type PlanningVolumeProposal = {
  storyContent?: string
  /** Legacy flag accepted while reading old planning drafts. */
  outlinePending?: true
  order: number
  title: string
  goal: string
  summary: string
  ending: string
}

export type PlanningPlannedEvent = {
  title?: string
  time: string
  characters: string[]
  location: string
  event: string
  result?: string
  /** 随章纲生成的写作计划，不表示正文中已经发生。 */
  phase: 'planned'
}

export type PlanningChapterDetailEntry = {
  storyContent?: string
  /** 与本章章纲同次生成；保存章纲后在纪事中按章节展示，不复制为另一套事件。 */
  plannedEvents?: PlanningPlannedEvent[]
  chapter: number
  volume: number
  volumeChapter: number
  title: string
  entryState: string
  beats: string[]
  exitState: string
  allowedFacts: string[]
  forbiddenEvents: string[]
  foreshadowActions: Array<{
    action: 'plant' | 'advance' | 'misdirect' | 'resolve' | 'hold' | 'discard'
    description: string
  }>
}

export type PlanningChapterDetailVolumeProposal = {
  creativePolicy?: CreativePolicyRecord[]
  volume: number
  generatedAt: string
  basedOn: {
    totalOutlineFingerprint: string
    volumeOutlineFingerprint: string
    bookProfileFingerprint?: string
  }
  chapters: PlanningChapterDetailEntry[]
}

export type PlanningChapterDetailStatus = {
  volume: number
  exists: boolean
  stale: boolean
  chapterCount: number
  reason?: string
}

export type PlanningTotalOutlineAdoption = {
  fingerprint: string
  adoptedAt: string
  revision: number
}

export type PlanningVolumeStructureAdoption = {
  fingerprint: string
  initializedAt: string
  totalRevision: number
}

export type PlanningVolumeOutlineAdoption = {
  order: number
  fingerprint: string
  adoptedAt: string
  revision: number
  totalFingerprint: string
}

export type PlanningChapterDetailAdoption = {
  chapter: number
  candidateFingerprint: string
  adoptedAt: string
  totalFingerprint: string
  volumeFingerprint: string
}

export type PlanningCharacterSeedAdoption = {
  fingerprint: string
  adoptedAt: string
  anchorFingerprint: string
}

export type PlanningWorldSeedAdoption = {
  fingerprint: string
  adoptedAt: string
  foundationFingerprint: string
}

export type PlanningPowerSystemAdoption = {
  fingerprint: string
  adoptedAt: string
  powerSystemFingerprint: string
}

export type PlanningCheatSystemAdoption = {
  fingerprint: string
  adoptedAt: string
  cheatSystemFingerprint: string
}

export type PlanningPackageProposal = {
  creativePolicy?: CreativePolicyRecord[]
  id: string
  workItemId: string
  createdAt: string
  basedOn: {
    inputFingerprint: string
    blueprintFingerprint: string
    totalOutlineFingerprint: string
  }
  blueprint: PlanningBlueprintProposal
  totalOutline: PlanningTotalOutlineProposal
  volumes: PlanningVolumeProposal[]
  chapterDetails?: PlanningChapterDetailVolumeProposal[]
  adoption?: {
    totalOutline?: PlanningTotalOutlineAdoption
    volumeStructure?: PlanningVolumeStructureAdoption
    volumeOutlines?: PlanningVolumeOutlineAdoption[]
    chapterOutlines?: PlanningChapterDetailAdoption[]
    characterSeeds?: PlanningCharacterSeedAdoption
    worldSeed?: PlanningWorldSeedAdoption
    powerSystem?: PlanningPowerSystemAdoption
    cheatSystem?: PlanningCheatSystemAdoption
  }
}

export type PlanningTotalAdoptionPreview = {
  proposalId: string
  candidateFingerprint: string
  currentFingerprint: string
  changes: boolean
  current: { exists: boolean; excerpt: string; characterCount: number; revision: number; confirmed: boolean }
  candidate: { title: string; excerpt: string; characterCount: number }
  affected: { chapterOutlines: number; confirmedVolumes: number; totalConfirmation: boolean }
}

export type PlanningTotalAdoptionResult = {
  proposal: PlanningPackageProposal
  planning: OutlinePlanningStatus
}

export type PlanningVolumeStructurePreview = {
  proposalId: string
  candidateFingerprint: string
  currentFingerprint: string
  totalFingerprint: string
  changes: boolean
  actions: Array<{
    order: number
    action: 'create' | 'rename' | 'keep'
    fromTitle?: string
    toTitle: string
    outlineExists: boolean
  }>
  preservedExtraVolumes: Array<{ order: number; title: string }>
  conflicts: string[]
  affected: { placedChapters: number; confirmedVolumes: number; totalConfirmation: boolean }
}

export type PlanningVolumeStructureResult = {
  proposal: PlanningPackageProposal
  planning: OutlinePlanningStatus
}

export type PlanningVolumeOutlinePreview = {
  proposalId: string
  order: number
  parentFingerprint: string
  candidateFingerprint: string
  currentFingerprint: string
  changes: boolean
  current: { exists: boolean; excerpt: string; characterCount: number; revision: number; confirmed: boolean }
  candidate: { title: string; excerpt: string; characterCount: number }
  affected: { chapterOutlines: number; volumeConfirmation: boolean }
}

export type PlanningVolumeOutlineResult = {
  proposal: PlanningPackageProposal
  planning: OutlinePlanningStatus
}

export type PlanningChapterDetailAdoptionPreview = {
  proposalId: string
  chapterId: number
  volume: number
  upstreamFingerprint: string
  candidateFingerprint: string
  currentFingerprint: string
  changes: boolean
  current: { exists: boolean; excerpt: string; characterCount: number; confirmed: boolean }
  candidate: { title: string; excerpt: string; characterCount: number; beatCount: number }
  affected: { confirmation: boolean }
}

export type PlanningChapterDetailAdoptionResult = {
  proposal: PlanningPackageProposal
  planning: OutlinePlanningStatus
}

export type PlanningCharacterSeedPreview = {
  proposalId: string
  candidateFingerprint: string
  currentFingerprint: string
  changes: boolean
  conflicts: string[]
  actions: Array<{
    name: string
    action: 'create' | 'enrich' | 'update' | 'keep'
    candidate: { role: string; arcSeed: string }
    current?: { role?: string; arcSeed?: string }
  }>
  affected: { existingAnchors: number; dynamicSnapshots: number; pendingConflicts: number }
}

export type PlanningCharacterSeedResult = {
  proposal: PlanningPackageProposal
  characters: CharacterStateView
}

export type PlanningWorldSeedPreview = {
  proposalId: string
  candidateFingerprint: string
  currentFingerprint: string
  changes: boolean
  current: { exists: boolean; excerpt: string; characterCount: number }
  candidate: { excerpt: string; characterCount: number }
  preserved: { useRealms: boolean; useSystem: boolean }
}

export type PlanningWorldSeedResult = {
  proposal: PlanningPackageProposal
  foundation: FoundationData
}

export type PlanningPowerSystemPreview = {
  proposalId: string
  candidateFingerprint: string
  currentFingerprint: string
  changes: boolean
  current: { exists: boolean; excerpt: string; characterCount: number }
  candidate: { exists: boolean; excerpt: string; characterCount: number }
  preserved: { realmLevels: number; realmsEnabled: boolean }
}

export type PlanningPowerSystemResult = {
  proposal: PlanningPackageProposal
  powerSystem: PowerSystemData
}

export type PlanningCheatSystemPreview = {
  proposalId: string
  candidateFingerprint: string
  currentFingerprint: string
  changes: boolean
  current: { exists: boolean; excerpt: string; characterCount: number }
  candidate: { exists: boolean; excerpt: string; characterCount: number }
  preserved: { templateCharacters: number; systemEnabled: boolean }
}

export type PlanningCheatSystemResult = {
  proposal: PlanningPackageProposal
  cheatSystem: CheatSystemData
}

export type PlanningGenerationPreview = {
  operationId: string
  workItemId: string
  kind: 'text' | 'named-items' | 'structured'
  transport: 'stream' | 'staged'
  streamUnavailable: boolean
  phase: 'preparing' | 'generating' | 'parsing'
  message: string
  content: string
}

export type PlanningJob = {
  rawResult?: string
  /** Process-local only; never a planning candidate or formal outline. */
  preview?: PlanningGenerationPreview
  id: string
  workItemId: string
  status: PlanningJobStatus
  stage: PlanningStage
  progress: {
    completed: number
    total: number
    message: string
  }
  startedAt: string
  completedAt?: string
  proposal?: PlanningPackageProposal
  error?: { code: 'GENERATION_FAILED' | 'PLANNING_TIMEOUT'; message: string; stage: PlanningStage }
}

export type PlanningChapterDetailJob = {
  rawResult?: string
  /** Process-local only; never a planning candidate or formal outline. */
  preview?: PlanningGenerationPreview
  id: string
  workItemId: string
  proposalId: string
  volume: number
  status: PlanningJobStatus
  stage: PlanningChapterDetailStage
  progress: { completed: number; total: number; message: string }
  startedAt: string
  completedAt?: string
  proposal?: PlanningPackageProposal
  /** 复核未通过原因；写入正式章纲时作为“待复核”首行。 */
  reviewNote?: string
  error?: { code: 'GENERATION_FAILED'; message: string; stage: PlanningChapterDetailStage }
}

export type PlanningDraftRecoveryResult = {
  success: true
  recoveryRelativePath: string
}
