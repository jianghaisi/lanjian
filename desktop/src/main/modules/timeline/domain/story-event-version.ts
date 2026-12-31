import { AppError } from '../../../core/errors/app-error'

export type StoryRevisionRef = {
  kind: 'material' | 'total-outline' | 'volume-outline' | 'chapter-skeleton' | 'chapter-outline' | 'event' | 'manuscript'
  id: string
  revision: string
}

/** Origin is explanatory history. It is never an implicit freshness dependency. */
export type StorySourceEdge = {
  source: StoryRevisionRef
  relation: 'derived-from' | 'refines' | 'realizes' | 'deviates-from' | 'supersedes'
}

export type StoryDependencyState = 'current' | 'stale' | 'untracked' | 'upstream-review-required'
export type StoryDependencyManifest = { sources: StoryRevisionRef[]; fingerprint: string }
export type StoryUpstreamReviewFinding = { source: StoryRevisionRef; reason: string }

/** Version-bound display evidence; absence differs from an explicitly empty value. */
export type StoryEventDisplayMetadata = { title?: string; rawCharacters?: string }

/**
 * 事件引用的本书对象：身份是稳定 ID，显示名永远由 `entities.canonical_name` 解析。
 * 顺序即作者的显示顺序；地点允许为空（null 表示本次事件没有地点）。
 */
export type StoryEventSubjectIds = {
  characters: string[]
  location: string | null
  items: string[]
  organizations: string[]
}

/**
 * 版本载荷内容。新版本只持久化 `subjectIds`（稳定 ID），不再保存姓名文本；
 * `characters` / `location` 仅属于没有 ID 身份的历史版本，写入校验要求二者互斥，
 * 读取时历史版本的内容也会在同一位置附带解析后的当前正式名。
 */
export type StoryEventContent = StoryEventDisplayMetadata & {
  time: string
  characters?: string[]
  location?: string
  event: string
  result?: string
  evidenceRefs: Array<{ sourceId: string; excerpt: string }>
  confidence: number
  subjectIds?: StoryEventSubjectIds
}

/** 读取一个版本看到的内容：名称已按当前正式名解析，因此总是有显示值。 */
export type ResolvedStoryEventContent = StoryEventContent & { characters: string[]; location: string }

export type StoryEventVersionPayload = {
  content: StoryEventContent
  status: 'candidate' | 'approved'
  granularity: 'macro' | 'chapter-detail' | 'legacy-unknown'
  phase: 'planned' | 'realized' | 'deviated' | 'legacy-unknown'
  creator: 'author' | 'model-candidate' | 'manuscript-extraction' | 'legacy-unknown'
  sources: StorySourceEdge[]
}

export type StoryEventVersion = Omit<StoryEventVersionPayload, 'content'> & {
  content: ResolvedStoryEventContent
  id: string
  eventId: string
  projectId: string
  version: number
  previousVersionId: string | null
  contentHash: string
  createdAt: string
}

export type StoryEventVersionHeads = {
  latestVersionId: string
  approvedVersionId: string | null
}

export type AppendStoryEventVersionInput = StoryEventVersionPayload & {
  eventId: string
  expectedVersionId: string
}

const revisionKinds = ['material', 'total-outline', 'volume-outline', 'chapter-skeleton', 'chapter-outline', 'event', 'manuscript']
const relations = ['derived-from', 'refines', 'realizes', 'deviates-from', 'supersedes']
const subjectKeys = ['characters', 'location', 'items', 'organizations']

function invalid(): never {
  throw new AppError('VALIDATION_ERROR', '事件版本、来源或内容无效。', { recoverable: true })
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid()
  return value as Record<string, unknown>
}

function text(value: unknown, max: number, allowEmpty = false): asserts value is string {
  if (typeof value !== 'string' || value.length > max || value.includes('\u0000') || (!allowEmpty && !value.trim())) invalid()
}

export function assertStoryIdentifier(value: unknown): asserts value is string {
  text(value, 200)
  if (value !== value.trim() || /[\u0000-\u001f\u007f]/.test(value)) invalid()
}

export function assertStoryRevisionRef(value: unknown): asserts value is StoryRevisionRef {
  const ref = record(value)
  if (typeof ref.kind !== 'string' || !revisionKinds.includes(ref.kind)) invalid()
  assertStoryIdentifier(ref.id)
  assertStoryIdentifier(ref.revision)
  if (ref.kind === 'material' && !/^[a-f0-9]{64}$/.test(ref.revision)) invalid()
}

export function assertStoryEventDisplayMetadata(value: unknown): asserts value is StoryEventDisplayMetadata & Record<string, unknown> {
  const metadata = record(value)
  if (metadata.title !== undefined) text(metadata.title, 200, true)
  if (metadata.rawCharacters !== undefined) text(metadata.rawCharacters, 20_000, true)
}

/** 身份只认稳定 ID：同一槽位不得重复，不同槽位不得共用同一个对象。 */
export function assertStoryEventSubjectIds(value: unknown): asserts value is StoryEventSubjectIds {
  const ids = record(value)
  if (Object.keys(ids).length !== subjectKeys.length || subjectKeys.some((key) => !Object.hasOwn(ids, key))) invalid()
  if (!Array.isArray(ids.characters) || !ids.characters.length || ids.characters.length > 100) invalid()
  ids.characters.forEach(assertStoryIdentifier)
  if (ids.location !== null) assertStoryIdentifier(ids.location)
  for (const key of ['items', 'organizations']) {
    const list = ids[key]
    if (!Array.isArray(list) || list.length > 100) invalid()
    list.forEach(assertStoryIdentifier)
  }
  const all = [...(ids.characters as string[]), ...(ids.items as string[]), ...(ids.organizations as string[]),
    ...(ids.location ? [ids.location as string] : [])]
  if (new Set(all).size !== all.length) invalid()
}

/** 内容层面的完整校验；载荷级校验（来源证据）在下一层。 */
export function assertStoryEventContent(value: unknown): asserts value is StoryEventContent {
  const content = record(value)
  assertStoryEventDisplayMetadata(content)
  text(content.time, 500)
  text(content.event, 20_000)
  if (content.result !== undefined) text(content.result, 20_000, true)
  if (typeof content.confidence !== 'number' || !Number.isFinite(content.confidence) || content.confidence < 0 || content.confidence > 1) invalid()
  if (!Array.isArray(content.evidenceRefs) || content.evidenceRefs.length > 100) invalid()
  for (const value of content.evidenceRefs) {
    const evidence = record(value)
    assertStoryIdentifier(evidence.sourceId)
    text(evidence.excerpt, 2_000)
  }
  if (content.subjectIds !== undefined) {
    assertStoryEventSubjectIds(content.subjectIds)
    // 稳定 ID 是唯一身份：姓名文本即使传入也只当显示值，永远不写进载荷。
    if (content.characters !== undefined) {
      if (!Array.isArray(content.characters) || content.characters.length > 100) invalid()
      content.characters.forEach((name) => text(name, 200))
    }
    if (content.location !== undefined) text(content.location, 500, true)
  } else {
    text(content.location, 500)
    if (!Array.isArray(content.characters) || !content.characters.length || content.characters.length > 100) invalid()
    content.characters.forEach((name) => text(name, 200))
  }
}

export function assertStoryEventVersionPayload(value: unknown): asserts value is StoryEventVersionPayload {
  const payload = record(value)
  const content = record(payload.content)
  assertStoryEventContent(content)
  if (typeof payload.status !== 'string' || !['candidate', 'approved'].includes(payload.status)
    || typeof payload.granularity !== 'string' || !['macro', 'chapter-detail', 'legacy-unknown'].includes(payload.granularity)
    || typeof payload.phase !== 'string' || !['planned', 'realized', 'deviated', 'legacy-unknown'].includes(payload.phase)
    || typeof payload.creator !== 'string' || !['author', 'model-candidate', 'manuscript-extraction', 'legacy-unknown'].includes(payload.creator)) invalid()
  if (!Array.isArray(payload.sources) || payload.sources.length > 200) invalid()
  const sourceKeys = new Set<string>()
  for (const value of payload.sources) {
    const edge = record(value)
    assertStoryRevisionRef(edge.source)
    if (typeof edge.relation !== 'string' || !relations.includes(edge.relation)) invalid()
    const key = JSON.stringify([edge.relation, edge.source.kind, edge.source.id, edge.source.revision])
    if (sourceKeys.has(key)) invalid()
    sourceKeys.add(key)
  }
  for (const value of content.evidenceRefs as Array<Record<string, unknown>>) {
    if (!(payload.phase === 'legacy-unknown' && payload.granularity === 'legacy-unknown')
      && !(payload.sources as StorySourceEdge[]).some((edge) => edge.source.kind === 'material' && edge.source.id === value.sourceId)) invalid()
  }
  if (['realized', 'deviated'].includes(String(payload.phase))
    && !(payload.sources as StorySourceEdge[]).some((edge) => edge.source.kind === 'manuscript')) invalid()
}

export function assertAppendStoryEventVersionInput(value: unknown): asserts value is AppendStoryEventVersionInput {
  assertStoryEventVersionPayload(value)
  const input = value as AppendStoryEventVersionInput
  assertStoryIdentifier(input.eventId)
  assertStoryIdentifier(input.expectedVersionId)
  if (input.status === 'approved' && input.creator !== 'author') invalid()
  if (input.sources.some(({ source }) => source.kind === 'chapter-skeleton')) invalid()
  if (input.content.evidenceRefs.some((evidence) => !input.sources.some((edge) => edge.source.kind === 'material' && edge.source.id === evidence.sourceId))) invalid()
}

/** 内容字段选择：与载荷共享同一套规范化，保证哈希只覆盖显式字段。 */
export function storyEventContentPayload(value: StoryEventContent): StoryEventContent {
  assertStoryEventContent(value)
  const subjectIds = value.subjectIds
  return {
    time: value.time,
    // 历史版本保留姓名文本；有稳定 ID 身份时不写文本，字段顺序保持历史字节不变。
    ...(subjectIds ? {} : { characters: [...value.characters!], location: value.location! }),
    event: value.event,
    ...(value.result !== undefined ? { result: value.result } : {}),
    evidenceRefs: value.evidenceRefs.map(({ sourceId, excerpt }) => ({ sourceId, excerpt })),
    confidence: value.confidence,
    // Append only when present: historical payload bytes/hashes stay unchanged.
    ...(value.title !== undefined ? { title: value.title } : {}),
    ...(value.rawCharacters !== undefined ? { rawCharacters: value.rawCharacters } : {}),
    ...(subjectIds ? { subjectIds: {
      characters: [...subjectIds.characters], location: subjectIds.location,
      items: [...subjectIds.items], organizations: [...subjectIds.organizations]
    } } : {})
  }
}

/**
 * 身份无关的内容等价：两个载荷都是稳定 ID 时比较 ID；否则按解析后的显示名比较。
 * 其余字段逐项严格相等，因此回执仍能证明已审内容没有被改写。
 */
export function sameStoryEventContent(left: StoryEventContent, right: StoryEventContent): boolean {
  assertStoryEventContent(left)
  assertStoryEventContent(right)
  if (left.time !== right.time || left.event !== right.event || left.result !== right.result
    || left.confidence !== right.confidence || left.title !== right.title || left.rawCharacters !== right.rawCharacters) return false
  if (JSON.stringify(left.evidenceRefs) !== JSON.stringify(right.evidenceRefs)) return false
  if (left.subjectIds && right.subjectIds) return JSON.stringify(left.subjectIds) === JSON.stringify(right.subjectIds)
  return JSON.stringify(left.characters ?? []) === JSON.stringify(right.characters ?? [])
    && (left.location ?? '') === (right.location ?? '')
}

/** 投影用的可读内容：历史载荷自带姓名；纯 ID 载荷必须先由 owner 解析再传入。 */
export function storyEventNamedContent(content: StoryEventContent): ResolvedStoryEventContent {
  assertStoryEventContent(content)
  if (content.characters === undefined || content.location === undefined) invalid()
  return { ...content, characters: [...content.characters], location: content.location }
}

/** Explicit field selection makes hashes independent of callers' property ordering. */
export function storyEventVersionPayload(value: StoryEventVersionPayload): StoryEventVersionPayload {
  assertStoryEventVersionPayload(value)
  return {
    content: storyEventContentPayload(value.content),
    status: value.status, granularity: value.granularity, phase: value.phase, creator: value.creator,
    sources: value.sources.map(({ source, relation }) => ({ source: { kind: source.kind, id: source.id, revision: source.revision }, relation }))
  }
}
