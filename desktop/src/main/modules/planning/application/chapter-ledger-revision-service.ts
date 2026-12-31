import type { ChapterLedgerRevisionConflict } from '../../review/domain/chapter-ledger-revision'
import {
  chapterLedgerRevisionConflicts,
  formatLedgerRevisionInstruction,
  ledgerPlanFingerprint
} from '../../review/domain/chapter-ledger-revision'
import type { ChapterLedgerPlanEntry } from '../../review/domain/chapter-ledger-fulfillment'
import type {
  WorkspaceChapterLedgerRevisionRecord,
  WorkspaceChapterLedgerRevisionStatus
} from '../../../core/ports/workspace-database'

/** 章纲定额里的只读一项；名称只用于给模型和作者看的说明。 */
export type LedgerRevisionPlanEntry = Pick<ChapterLedgerPlanEntry, 'resourceEntityId' | 'resourceName' | 'delta'>

export type LedgerRevisionChapter = { id: number; position: number; title: string }

export type LedgerRevisionBody = { content: string; revision: string; bodyVersionId: string; title: string }

/** 交给真实模型通道的修订请求：只含冲突段落与账目约束。 */
export type ChapterLedgerRevisionRequest = {
  chapterId: number
  position: number
  title: string
  baseBodyVersionId: string
  baseRevision: string
  baseContent: string
  instruction: string
  planFingerprint: string
  outlineFingerprint: string | null
  outlineHash: string | null
  conflicts: ChapterLedgerRevisionConflict[]
}

/** 模型给出的整章候选（仍要通过既有正文版本事务落地）。 */
export type ChapterLedgerRevisionProposal = { taskRunId: string; artifactId: string; content: string }

export type ChapterLedgerRevisionFailure = { reason: string }

export type ChapterLedgerRevisionApplication = {
  chapterId: number
  title: string
  expectedRevision: string
  taskRunId: string
  artifactId: string
  content: string
  planFingerprint: string
  baseBodyVersionId: string
}

export type ChapterLedgerRevisionImpact = {
  chapterId: number
  position: number
  planFingerprint: string
  conflicts: ChapterLedgerRevisionConflict[]
  status: 'applied' | 'pending'
  revisionId: string
  resultingBodyVersionId: string | null
  reason: string
}

export type ChapterLedgerRevisionPorts = {
  /** 该章及之后、按顺序排列的未归档章节。 */
  chaptersFrom(chapterId: number): Promise<LedgerRevisionChapter[]>
  chapterBody(chapterId: number): Promise<LedgerRevisionBody | null>
  ledgerPlan(chapterId: number): Promise<LedgerRevisionPlanEntry[]>
  /** 已经落账的章纲账目（= 上次确认时的定额）。 */
  materializedPlan(chapterId: number): Promise<LedgerRevisionPlanEntry[]>
  /** 已确认章纲的版本指纹；没有确认版本时返回 null。 */
  chapterOutlineVersion(chapterId: number): Promise<{ fingerprint: string; outlineHash: string } | null>
  revisions(filter?: { status?: WorkspaceChapterLedgerRevisionStatus; legacyChapterId?: number }): Promise<WorkspaceChapterLedgerRevisionRecord[]>
  recordRevision(input: {
    id: string
    legacyChapterId: number
    planFingerprint: string
    outlineFingerprint: string | null
    outlineHash: string | null
    baseBodyVersionId: string
    reason?: string
    conflicts: ChapterLedgerRevisionConflict[]
  }): Promise<WorkspaceChapterLedgerRevisionRecord>
  resolveRevision(input: {
    id: string
    status: WorkspaceChapterLedgerRevisionStatus
    reason?: string
    resultingBodyVersionId?: string | null
    sourceTaskRunId?: string | null
    sourceArtifactId?: string | null
  }): Promise<WorkspaceChapterLedgerRevisionRecord>
  newId(): string
}

/**
 * 真实模型通道：`propose` 只产出候选（同时留下 AI 任务/候选记录），
 * `apply` 必须走与界面相同的正文版本事务并返回新的正文版本。
 * 任何一步不可用都必须抛出或返回失败原因，禁止本地伪造修订。
 */
export type ChapterLedgerRevisionAi = {
  propose(input: ChapterLedgerRevisionRequest): Promise<ChapterLedgerRevisionProposal | ChapterLedgerRevisionFailure>
  apply(input: ChapterLedgerRevisionApplication): Promise<{ bodyVersionId: string }>
}

/**
 * 章纲定额变更后的自动修订（PRD R9 / design §3.3）。
 *
 * 只做三件事：找受影响章节与冲突段落、请真实模型只改冲突段落、
 * 通过既有正文版本事务落地并留下来源（章纲定额指纹 + 章纲版本 + 基线正文版本 + AI 任务/候选）。
 * 模型不可用或修订没有消除冲突时保留原正文，并把这条记进待处理清单。
 */
export class ChapterLedgerRevisionService {
  constructor(private readonly ports: ChapterLedgerRevisionPorts, private readonly ai: ChapterLedgerRevisionAi) {}

  /**
   * 章纲重新确认并已重算账目后调用。
   * `previousEntries` 是本次重算前该章已落账的定额，用来区分「删掉/改了哪条定额」。
   */
  async afterChapterPlanConfirmed(input: { chapterId: number; previousEntries: LedgerRevisionPlanEntry[] }): Promise<ChapterLedgerRevisionImpact[]> {
    const chapters = await this.ports.chaptersFrom(input.chapterId)
    const impacts: ChapterLedgerRevisionImpact[] = []
    for (const chapter of chapters) {
      const impact = await this.reviseChapter(chapter, chapter.id === input.chapterId ? input.previousEntries : undefined)
      if (impact) impacts.push(impact)
    }
    return impacts
  }

  /** 待处理清单：模型不可用、证据不足或修订没有消除冲突的章节都在这里，正文保持原样。 */
  async pending(): Promise<WorkspaceChapterLedgerRevisionRecord[]> {
    return this.ports.revisions({ status: 'pending' })
  }

  async revisions(filter?: { status?: WorkspaceChapterLedgerRevisionStatus; legacyChapterId?: number }): Promise<WorkspaceChapterLedgerRevisionRecord[]> {
    return this.ports.revisions(filter)
  }

  /** 重试待处理项：作者修好模型或补足依据后可以再跑一次，仍然走同一条事务。 */
  async retryPending(): Promise<ChapterLedgerRevisionImpact[]> {
    const impacts: ChapterLedgerRevisionImpact[] = []
    for (const record of await this.ports.revisions({ status: 'pending' })) {
      const chapters = await this.ports.chaptersFrom(record.legacyChapterId)
      const chapter = chapters.find((item) => item.id === record.legacyChapterId)
      if (!chapter) continue
      const impact = await this.reviseChapter(chapter, undefined, record)
      if (impact) impacts.push(impact)
    }
    return impacts
  }

  private async reviseChapter(
    chapter: LedgerRevisionChapter,
    previousOverride?: LedgerRevisionPlanEntry[],
    existing?: WorkspaceChapterLedgerRevisionRecord
  ): Promise<ChapterLedgerRevisionImpact | null> {
    const body = await this.ports.chapterBody(chapter.id)
    if (!body || !body.content.trim()) return null
    const plan = await this.ports.ledgerPlan(chapter.id)
    // 重试待处理项时，「当时被删掉的定额」只留在记录里；把它补回比对基线，
    // 否则会误判成「正文已经和账目一致」。
    const previousPlan = previousOverride
      ?? mergeRevisionBaseline(await this.ports.materializedPlan(chapter.id), existing)
    const conflicts = chapterLedgerRevisionConflicts({ content: body.content, plan, previousPlan })
    if (existing) {
      // 待处理项重试：只有冲突仍然存在时才继续，冲突消失说明正文已经和账目一致。
      if (!conflicts.length) {
        const resolved = await this.ports.resolveRevision({ id: existing.id, status: 'superseded', reason: '正文已经与章纲账目一致，不再需要修订。' })
        return toImpact(resolved, chapter.position)
      }
    } else if (!conflicts.length) {
      return null
    }
    const planFingerprint = ledgerPlanFingerprint(plan)
    if (!existing) {
      const history = await this.ports.revisions({ legacyChapterId: chapter.id })
      const alreadyRevised = history.some((record) => record.status === 'applied'
        && record.planFingerprint === planFingerprint && record.resultingBodyVersionId === body.bodyVersionId)
      if (alreadyRevised) return null
      const duplicated = history.some((record) => record.status === 'pending'
        && record.planFingerprint === planFingerprint && record.baseBodyVersionId === body.bodyVersionId)
      if (duplicated) return null
    }
    const outline = await this.ports.chapterOutlineVersion(chapter.id)
    const record = existing ?? await this.ports.recordRevision({
      id: this.ports.newId(),
      legacyChapterId: chapter.id,
      planFingerprint,
      outlineFingerprint: outline?.fingerprint ?? null,
      outlineHash: outline?.outlineHash ?? null,
      baseBodyVersionId: body.bodyVersionId,
      conflicts
    })
    return this.reviseWithModel({ chapter, body, plan, conflicts, record, previousPlan })
  }

  private async reviseWithModel(input: {
    chapter: LedgerRevisionChapter
    body: LedgerRevisionBody
    plan: LedgerRevisionPlanEntry[]
    conflicts: ChapterLedgerRevisionConflict[]
    record: WorkspaceChapterLedgerRevisionRecord
    previousPlan: LedgerRevisionPlanEntry[]
  }): Promise<ChapterLedgerRevisionImpact> {
    const { chapter, body, plan, conflicts, record, previousPlan } = input
    let proposal: ChapterLedgerRevisionProposal | ChapterLedgerRevisionFailure
    try {
      proposal = await this.ai.propose({
        chapterId: chapter.id,
        position: chapter.position,
        title: body.title || chapter.title,
        baseBodyVersionId: body.bodyVersionId,
        baseRevision: body.revision,
        baseContent: body.content,
        instruction: formatLedgerRevisionInstruction({ chapterPosition: chapter.position, plan, conflicts }),
        planFingerprint: record.planFingerprint,
        outlineFingerprint: record.outlineFingerprint,
        outlineHash: record.outlineHash,
        conflicts
      })
    } catch (error) {
      return this.degrade(record, chapter.position, reasonOf(error, '模型通道不可用，正文保持不变。'))
    }
    if (!('taskRunId' in proposal)) {
      return this.degrade(record, chapter.position, proposal.reason)
    }
    if (!proposal.content.trim()) {
      return this.degrade(record, chapter.position, '模型没有返回可用的修订正文，正文保持不变。')
    }
    // 修订必须真的消除冲突：剩余冲突说明证据不足，宁可降级也不写入半成品。
    // 复核沿用变更前的定额集合，否则「被删掉的定额」会被误判成已经解决。
    const remaining = chapterLedgerRevisionConflicts({ content: proposal.content, plan, previousPlan: input.previousPlan })
    if (remaining.length) {
      return this.degrade(record, chapter.position,
        `AI 修订后仍与账目冲突（${remaining.map((item) => item.resourceName).join('、')}），已保留原正文。`)
    }
    try {
      const applied = await this.ai.apply({
        chapterId: chapter.id,
        title: body.title || chapter.title,
        expectedRevision: body.revision,
        taskRunId: proposal.taskRunId,
        artifactId: proposal.artifactId,
        content: proposal.content,
        planFingerprint: record.planFingerprint,
        baseBodyVersionId: record.baseBodyVersionId
      })
      const resolved = await this.ports.resolveRevision({
        id: record.id,
        status: 'applied',
        resultingBodyVersionId: applied.bodyVersionId,
        sourceTaskRunId: proposal.taskRunId,
        sourceArtifactId: proposal.artifactId,
        reason: ''
      })
      return toImpact(resolved, chapter.position)
    } catch (error) {
      return this.degrade(record, chapter.position, reasonOf(error, '修订没有写入正文，已保留原正文。'))
    }
  }

  private async degrade(record: WorkspaceChapterLedgerRevisionRecord, position: number, reason: string): Promise<ChapterLedgerRevisionImpact> {
    const resolved = await this.ports.resolveRevision({ id: record.id, status: 'pending', reason })
    return toImpact(resolved, position)
  }
}

function toImpact(record: WorkspaceChapterLedgerRevisionRecord, position: number): ChapterLedgerRevisionImpact {
  return {
    chapterId: record.legacyChapterId,
    position,
    planFingerprint: record.planFingerprint,
    conflicts: record.conflicts,
    status: record.status === 'applied' ? 'applied' : 'pending',
    revisionId: record.id,
    resultingBodyVersionId: record.resultingBodyVersionId,
    reason: record.reason
  }
}

function reasonOf(error: unknown, fallback: string): string {
  const message = error instanceof Error ? error.message : String(error ?? '')
  return message.trim() ? `${message.trim()}` : fallback
}

/** 把待处理记录里的冲突物品补进旧定额基线：delta 用 0，只用于「这条定额曾存在」的比对。 */
function mergeRevisionBaseline(
  materialized: LedgerRevisionPlanEntry[],
  existing?: WorkspaceChapterLedgerRevisionRecord
): LedgerRevisionPlanEntry[] {
  if (!existing?.conflicts.length) return materialized
  const known = new Set(materialized.map((entry) => entry.resourceEntityId))
  const baseline = [...materialized]
  for (const conflict of existing.conflicts) {
    if (known.has(conflict.resourceEntityId)) continue
    known.add(conflict.resourceEntityId)
    baseline.push({ resourceEntityId: conflict.resourceEntityId, resourceName: conflict.resourceName, delta: 0 })
  }
  return baseline
}
