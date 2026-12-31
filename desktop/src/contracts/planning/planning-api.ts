import type {
  PlanningChapterDetailAdoptionPreview,
  PlanningChapterDetailAdoptionResult,
  PlanningChapterDetailJob,
  PlanningChapterDetailStatus,
  PlanningCharacterSeedPreview,
  PlanningCharacterSeedResult,
  PlanningCheatSystemPreview,
  PlanningCheatSystemResult,
  PlanningDraftRecoveryResult,
  PlanningJob,
  PlanningPackageProposal,
  PlanningPowerSystemPreview,
  PlanningPowerSystemResult,
  PlanningTotalAdoptionPreview,
  PlanningTotalAdoptionResult,
  PlanningVolumeOutlinePreview,
  PlanningVolumeOutlineResult,
  PlanningVolumeStructurePreview,
  PlanningVolumeStructureResult,
  PlanningWorldSeedPreview,
  PlanningWorldSeedResult
} from './types'

export type DesktopPlanningApi = {
  generateChapterStory: (chapterId: number) => Promise<{ content: string }>
  prepareChapterStoryContract: (chapterId: number) => Promise<import('./chapter-story-contract').ChapterStoryContractPreview>
  adoptChapterStoryContract: (token: string) => Promise<import('./types').OutlinePlanningStatus>
  startVolumeGeneration: (input: { proposalId: string; orders: number[]; mode: 'skip' | 'overwrite' | 'rewrite'; materialIds?: string[] }) => Promise<import('./types').VolumeGenerationJob>
  volumeGenerationJob: (id: string) => Promise<import('./types').VolumeGenerationJob>
  cancelVolumeGeneration: (id: string) => Promise<import('./types').VolumeGenerationJob>
  start: () => Promise<PlanningJob>
  startVolumePlan: () => Promise<PlanningJob>
  job: (jobId: string) => Promise<PlanningJob>
  cancel: (jobId: string) => Promise<PlanningJob>
  draft: () => Promise<PlanningPackageProposal | null>
  saveDraft: (proposal: PlanningPackageProposal) => Promise<PlanningPackageProposal>
  discardDraft: () => Promise<{ success: true }>
  recoverDamagedDraft: () => Promise<PlanningDraftRecoveryResult>
  /** 素材清单：仅标题与长度，用于判断是否需要手动挑选资料。 */
  planningMaterialIndex: () => Promise<Array<{ id: string; kind: '便签' | '自备资料' | '联网采风'; title: string; characters: number }>>
  /** 生成前预估：素材是否超出当前输入预算。 */
  planningContextEstimate: () => Promise<{ budgetTokens: number; fixedTokens: number; materialTokens: number; exceeds: boolean }>
  previewTotalAdoption: (proposalId: string) => Promise<PlanningTotalAdoptionPreview>
  adoptTotal: (input: {
    proposalId: string
    candidateFingerprint: string
    currentFingerprint: string
  }) => Promise<PlanningTotalAdoptionResult>
  previewVolumeStructure: (proposalId: string) => Promise<PlanningVolumeStructurePreview>
  initializeVolumeStructure: (input: {
    proposalId: string
    candidateFingerprint: string
    currentFingerprint: string
    totalFingerprint: string
  }) => Promise<PlanningVolumeStructureResult>
  previewVolumeOutlineAdoption: (proposalId: string, order: number) => Promise<PlanningVolumeOutlinePreview>
  adoptVolumeOutline: (input: {
    proposalId: string
    order: number
    parentFingerprint: string
    candidateFingerprint: string
    currentFingerprint: string
  }) => Promise<PlanningVolumeOutlineResult>
  previewChapterDetailAdoption: (proposalId: string, chapterId: number) => Promise<PlanningChapterDetailAdoptionPreview>
  adoptChapterDetail: (input: {
    proposalId: string
    chapterId: number
    upstreamFingerprint: string
    candidateFingerprint: string
    currentFingerprint: string
    /** 复核未通过原因；写入正式章纲时作为“待复核”首行。 */
    reviewNote?: string
  }) => Promise<PlanningChapterDetailAdoptionResult>
  previewCharacterSeedAdoption: (proposalId: string) => Promise<PlanningCharacterSeedPreview>
  adoptCharacterSeeds: (input: {
    proposalId: string
    candidateFingerprint: string
    currentFingerprint: string
  }) => Promise<PlanningCharacterSeedResult>
  previewWorldSeedAdoption: (proposalId: string) => Promise<PlanningWorldSeedPreview>
  adoptWorldSeed: (input: {
    proposalId: string
    candidateFingerprint: string
    currentFingerprint: string
  }) => Promise<PlanningWorldSeedResult>
  previewPowerSystemAdoption: (proposalId: string) => Promise<PlanningPowerSystemPreview>
  adoptPowerSystem: (input: {
    proposalId: string
    candidateFingerprint: string
    currentFingerprint: string
  }) => Promise<PlanningPowerSystemResult>
  previewCheatSystemAdoption: (proposalId: string) => Promise<PlanningCheatSystemPreview>
  adoptCheatSystem: (input: {
    proposalId: string
    candidateFingerprint: string
    currentFingerprint: string
  }) => Promise<PlanningCheatSystemResult>
  chapterDetailStatuses: (proposalId: string) => Promise<PlanningChapterDetailStatus[]>
  startChapterDetail: (proposalId: string, volume: number, mode?: 'continue' | 'overwrite') => Promise<PlanningChapterDetailJob>
  chapterDetailJob: (jobId: string) => Promise<PlanningChapterDetailJob>
  cancelChapterDetail: (jobId: string) => Promise<PlanningChapterDetailJob>
}
