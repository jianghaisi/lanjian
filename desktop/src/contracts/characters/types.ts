import type { FactImportance, FactReviewClass } from '../review/types'

export type StoryEntityView = {
  id: string
  entityType: 'character' | 'location' | 'item' | 'organization' | 'world_rule'
  canonicalName: string
  profileJson: string
  status: 'candidate' | 'approved' | 'archived'
  /** 命名状态：未命名对象仍有稳定 ID，但用于写正文前会被命名门禁拦下。 */
  nameStatus?: 'unnamed' | 'named'
  createdAt: string
  updatedAt: string
}

/** 章纲四槽位引用：槽位即对象类型，名称是读取时解析的当前正式名。 */
export type StoryEntityRefView = {
  slot: 'character' | 'location' | 'item' | 'organization'
  entityId: string
  entityType: 'character' | 'location' | 'item' | 'organization'
  name: string
  nameStatus: 'unnamed' | 'named'
  ordinal: number
}

export type StoryEntityRelationView = {
  id: string
  subjectEntityId: string
  predicate: string
  objectEntityId: string
  notes: string
  createdAt: string
  updatedAt: string
}

export type ResourceLedgerEntryView = {
  id: string
  operationKey: string
  resourceEntityId: string
  resourceName: string
  eventId: string | null
  factId: string | null
  delta: number
  resultingQuantity: number
  note: string
  createdAt: string
}

export type ResourceBalanceView = {
  resourceEntityId: string
  resourceName: string
  quantity: number
  isNegative: boolean
  lastChangedAt: string | null
}

export type ResourceLedgerView = {
  balances: ResourceBalanceView[]
  entries: ResourceLedgerEntryView[]
}

export type ForeshadowStatus = 'open' | 'resolved' | 'discarded'

export type ForeshadowAction = 'plant' | 'advance' | 'misdirect' | 'resolve' | 'hold' | 'discard'

export type ForeshadowSourceType = 'manual' | 'chapter_draft' | 'writing_agent'

export type ForeshadowView = {
  id: string
  title: string
  normalizedTitle: string
  status: ForeshadowStatus
  plantedChapterId: number | null
  payoffChapterId: number | null
  dataJson: string
  createdAt: string
  updatedAt: string
}

export type ForeshadowActionView = {
  id: string
  operationKey: string
  foreshadowId: string
  foreshadowTitle: string
  chapterId: number | null
  action: ForeshadowAction
  description: string
  evidence: string
  sourceType: ForeshadowSourceType
  createdAt: string
}

export type ForeshadowLedgerView = { foreshadows: ForeshadowView[]; actions: ForeshadowActionView[] }

export type CharacterAnchor = {
  id: string
  name: string
  /** Author-confirmed initial role from an adopted planning seed; prose settlement never overwrites it. */
  role?: string
  /** Author-confirmed direction, not a frozen current state; prose can raise a conflict instead of overwriting it. */
  arcSeed?: string
  /** Confirmed event/timeline or planning-adoption references. */
  sourceRefs: string[]
}

export type CharacterDynamicField =
  | 'location'
  | 'injury'
  | 'relationship'
  | 'knowledge'
  | 'possession'
  | 'goal'
  | 'power'
  | 'vitality'

export type CharacterDynamicChange = {
  character: string
  field: CharacterDynamicField
  value: string
  /** Optional event label used only to merge equivalent review candidates from the same story event. */
  event?: string
  /** Optional bounded model classification. Missing values remain reviewable for backward compatibility. */
  importance?: FactImportance
  reviewClass?: FactReviewClass
  /** Exact excerpt from the accepted manuscript candidate. */
  evidence: string
}

export type CharacterStableConflictField = 'identity' | 'motivation' | 'arc'

export type CharacterStableConflict = {
  character: string
  field: CharacterStableConflictField
  claimedValue: string
  /** Exact excerpt from the accepted manuscript candidate. */
  evidence: string
}

export type CharacterStateConflict = {
  id: string
  characterId: string
  name: string
  field: CharacterStableConflictField
  claimedValue: string
  /** Existing author-confirmed anchor when that field has a directly comparable value. */
  anchorValue?: string
  chapterId: number
  chapterPosition: number
  manuscriptRevision: string
  proposalId: string
  evidence: string
  /** Dismissed means the author reviewed the cited manuscript evidence and kept the stable anchor unchanged. */
  status: 'pending' | 'superseded' | 'dismissed'
}

export type CharacterStateEvent = {
  id: string
  characterId: string
  chapterId: number
  chapterPosition: number
  manuscriptRevision: string
  proposalId: string
  acceptedAt: string
  evidence: string
  /** False when the chapter was deleted or its current manuscript hash no longer matches. */
  active: boolean
  changes: {
    present: true
    location?: string
    injury?: string
    relationships?: string[]
    knowledge?: string[]
    /** End-of-chapter state of plot-relevant possessions, not an inferred inventory. */
    possession?: string
    goal?: string
    power?: string
    vitality?: 'alive' | 'dead'
  }
  /** Exact evidence retained per semantic state field; optional for legacy events. */
  changeEvidence?: Partial<Record<CharacterDynamicField, string>>
}

export type CharacterStateSnapshot = {
  characterId: string
  name: string
  throughChapter: number
  present: boolean
  location?: string
  injury?: string
  relationships?: string[]
  knowledge?: string[]
  possession?: string
  goal?: string
  power?: string
  vitality?: 'alive' | 'dead'
  lastEventId: string
}

export type CharacterLinePoint = CharacterStateSnapshot & {
  chapterId: number
  chapterPosition: number
  source: 'approved_fact' | 'accepted_prose'
  sourceId: string
}

export type CharacterLinesView = {
  version: 1
  workItemId: string
  source: 'sqlite-approved-facts' | 'legacy-accepted-prose'
  lines: Array<{
    characterId: string
    name: string
    points: CharacterLinePoint[]
  }>
}

export type CharacterStateView = {
  version: 1
  workItemId: string
  anchors: CharacterAnchor[]
  events: CharacterStateEvent[]
  snapshots: CharacterStateSnapshot[]
  pendingConflicts: CharacterStateConflict[]
}

/**
 * 「截至第 N 章」综合面板的唯一契约。
 *
 * 可见性：public 允许进入生成提示；author 只在界面展示，不进入生成提示。
 */
export type WorkspaceChapterPanelVisibility = 'public' | 'author'

export type WorkspaceChapterPanelField = {
  label: string
  value: string
  visibility: WorkspaceChapterPanelVisibility
}

export type WorkspaceChapterPanelRelation = {
  subjectEntityId: string
  subjectName: string
  predicate: string
  objectEntityId: string
  objectName: string
  /** 关系备注没有披露规则，只作作者专用信息显示，不进入生成提示。 */
  notes: string
}

export type WorkspaceChapterPanelCharacter = {
  characterId: string
  /** 命中正式档案实体时给出；只有事实派生的快照时为 null。 */
  entityId: string | null
  name: string
  nameStatus: 'unnamed' | 'named'
  chapterId: number | null
  chapterPosition: number | null
  present: boolean
  fields: WorkspaceChapterPanelField[]
  abilities: WorkspaceChapterPanelField[]
  possessions: WorkspaceChapterPanelField[]
  relations: WorkspaceChapterPanelRelation[]
}

export type WorkspaceChapterPanelEntityRecordView = {
  entityId: string
  name: string
  nameStatus: 'unnamed' | 'named'
  kind: string
  /** 首次出现章节序；null 表示书里还没有能定位它的章节。 */
  firstPosition: number | null
  lastChangePosition: number | null
  description: string
  authorNotes: string
}

export type WorkspaceChapterPanelItemChange = {
  chapterId: number | null
  chapterPosition: number | null
  delta: number
  balance: number
  note: string
  source: 'chapter_outline' | 'manual'
}

export type WorkspaceChapterPanelItemView = {
  entityId: string
  name: string
  kind: string
  /** 由 kind 归档：功法/异能/技能/血脉算能力，其余算物品。 */
  classification: 'item' | 'ability'
  unit: string
  stackable: boolean
  firstPosition: number | null
  /** 截至时点余额 = 该时点之前所有账目 delta 之和。 */
  balance: number
  /** 已确认章纲定额里还没记账的部分；不计入余额。 */
  plannedDelta: number
  changes: WorkspaceChapterPanelItemChange[]
}

export type WorkspaceChapterPanelSnapshotView = {
  version: 1
  cutoffPosition: number | null
  characters: WorkspaceChapterPanelCharacter[]
  locations: WorkspaceChapterPanelEntityRecordView[]
  items: WorkspaceChapterPanelItemView[]
  organizations: WorkspaceChapterPanelEntityRecordView[]
  relations: WorkspaceChapterPanelRelation[]
  /** 因为还没有能定位的章节而没显示的已确认对象数。 */
  undatedCount: number
}
