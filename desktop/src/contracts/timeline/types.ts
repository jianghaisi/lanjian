export type EvidenceRef = { sourceId: string; excerpt: string }

export type CanonicalEvent = {
  id: string
  time: string
  characters: string[]
  location: string
  event: string
  result?: string
  evidenceRefs: EvidenceRef[]
  confidence: number
  status: 'candidate' | 'approved'
  conflictGroupId?: string
  createdAt: string
  approvedAt?: string
}
export type EventCandidateCreateInput = {
  /** 一条事件可以依据多份资料卡：多本书的片段可以汇入同一条事件。 */
  sourceIds?: string[]
  /** 兼容旧的单卡调用；新代码请用 sourceIds。两者都给时以 sourceIds 为准。 */
  sourceId?: string
  time: string
  characters: string[]
  location: string
  event: string
  result?: string
}

/** 候选事件就地修改：只允许未确认的候选；证据只可追加，不可改写或删除。 */
export type EventCandidateUpdateInput = {
  time: string
  characters: string[]
  location: string
  event: string
  result?: string
  /** 追加为证据的资料卡；已在事件里的不会重复写入。 */
  evidenceSourceIds?: string[]
}

export type TimelineEvent = {
  id: string
  /** Short label used by the collapsed timeline. Older projects derive it from `event`. */
  title?: string
  time: string
  characters: string
  location: string
  event: string
  result?: string
}
