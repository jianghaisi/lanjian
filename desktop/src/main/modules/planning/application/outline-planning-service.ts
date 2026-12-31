import { assertUpstreamReviewHistory, reviewRefinements } from '../domain/upstream-review'
import { decodeUpstreamReviewArgs, type UpstreamReviewInput, type UpstreamReviewRecord } from '../../../../contracts/planning/upstream-review-contracts'
import { assertPlanningSources, changedPlanningSources, planningHash, type PlanningSources } from '../domain/planning-dependencies'
import type { DeletedOutlineVolume, DeletedPlannedChapter } from '../../../../contracts/planning/types'
import { createHash } from 'node:crypto'
import { AppError } from '../../../core/errors/app-error'
import { decodeChapterStoryConstraints, type ChapterStoryConstraints } from '../../../../contracts/planning/chapter-story-contract'
import { auditChapterOutline, parseChapterOutline } from '../domain/chapter-outline'
import { auditPlanningOutline } from '../domain/outline-quality'
import type { CanonicalEvent, ChapterOutlineDocument, ChapterOutlineReview, OutlineList, OutlinePlanningStatus, OutlinePlanningVolume, OutlineUpdateResult, OutlineVolume, PlanningOutlineApproval, PlanningOutlineReview, VolumeOutline } from '../../../../contracts/index'
import { DocumentService } from '../../manuscript/application/document-service'
import { ProjectService } from '../../library/application/project-service'
import { ResearchLibraryService } from '../../library/application/research-library-service'
import type { PlannedChapterStartInput, PlannedChapterStartResult } from '../../../../contracts/index'
import type { ProjectedStoryEvent, UnifiedEventProjection } from '../../timeline/domain/event-projection'

type OutlineAssignment = { eventId: string; assignedAt: string }
type PlannedVolume = { volume: number; title: string; eventIds: string[]; revision: number; outlineHash: string; createdAt: string; updatedAt: string }
type ChapterPlacement = { chapterId: number; volume: number; assignedAt: string; updatedAt: string }
type ManuscriptStart = { chapterId: number; revision: string; volume: number | null; completed: boolean }
type EventChapterPlacement = { eventId: string; chapterId: number; assignedAt: string; updatedAt: string }
type ChapterDependency = { sources?: PlanningSources; chapterId: number; volume?: number; basedOnTotalRevision: number; basedOnVolumeRevision?: number; outlineHash: string; savedAt: string }
type ChapterConfirmation = { sources?: PlanningSources; chapterId: number; outlineHash: string; basedOnTotalRevision: number; basedOnVolumeRevision?: number; confirmedAt: string }
type PlanningReviewAcknowledgement = { scope: OutlineVolume; fingerprint: string; issueCodes: string[]; acknowledgedAt: string }
type PlanningConfirmation = { scope: OutlineVolume; fingerprint: string; basedOnTotalFingerprint?: string; confirmedAt: string }
type EffectiveVolume = Omit<OutlinePlanningVolume, 'review' | 'approval'>
type PlanningApprovedEvent = CanonicalEvent & {
  title?: string
  versionId?: string
  phase?: ProjectedStoryEvent['phase'] | 'legacy-unknown'
  granularity?: ProjectedStoryEvent['granularity']
}
type OutlineState = {
  version: 1
  total: { revision: number; hash: string; updatedAt?: string }
  assignments: OutlineAssignment[]
  volumes: PlannedVolume[]
  chapterPlacements: ChapterPlacement[]
  manuscriptStarts: ManuscriptStart[]
  eventChapterPlacements: EventChapterPlacement[]
  chapters: ChapterDependency[]
  chapterStoryContracts?: Array<{ chapterId: number; outlineHash: string; sources: PlanningSources; constraints: ChapterStoryConstraints }>
  chapterConfirmations: ChapterConfirmation[]
  outlineReviewAcknowledgements: PlanningReviewAcknowledgement[]
  planningConfirmations: PlanningConfirmation[]
  upstreamReviewDecisions?: UpstreamReviewRecord[]
  deletedVolumes?: DeletedOutlineVolume[]
  deletedPlannedChapters?: DeletedPlannedChapter[]
  /** 作者明确把章纲移出所有篇卷的记录；它必须胜过章纲在大纲结构里的父卷。 */
  unplacedChapterIds?: number[]
  formalSkeleton?: unknown
  chapterEventOutputs?: unknown
}

type FormalOutlinePlanningStatePort = {
  readOutlinePlanningState?(workItemId: string): Promise<{ content: string; contentHash: string } | null>
  active(workItemId: string): Promise<boolean>
  outlinePlanningStateReady(workItemId: string): Promise<boolean>
  outlinePlanningState(workItemId: string): Promise<{ content: string; contentHash: string }>
  importOutlinePlanningState(workItemId: string, content: string, observedMirrorHash?: string): Promise<{ content: string; contentHash: string }>
  replaceOutlinePlanningState(workItemId: string, expectedContentHash: string, content: string): Promise<{ content: string; contentHash: string }>
}

const emptyState = (): OutlineState => ({
  version: 1,
  total: { revision: 0, hash: '' },
  assignments: [],
  volumes: [],
  chapterPlacements: [],
  manuscriptStarts: [],
  eventChapterPlacements: [],
  chapters: [],
  chapterConfirmations: [],
  outlineReviewAcknowledgements: [],
  planningConfirmations: [],
  deletedVolumes: [],
  deletedPlannedChapters: [],
  unplacedChapterIds: []
})

export class OutlinePlanningService {
  private mutationQueue: Promise<void> = Promise.resolve()
  private readonly stateSources = new WeakMap<OutlineState, { root: string; contentHash?: string }>()

  constructor(
    private readonly projects: ProjectService,
    private readonly documents: DocumentService,
    private readonly research: ResearchLibraryService,
    private readonly formalStates?: FormalOutlinePlanningStatePort,
    private readonly unifiedEvents?: { read: () => Promise<UnifiedEventProjection | null>; sync?: (root: string) => Promise<boolean> }
  ) {}

  async storyContractSnapshot(chapterId: number) {
    const state = await this.inspectState()
    const root = this.stateSources.get(state)!.root
    const chapter = await this.documents.chapterOutline(chapterId)
    const sources = await this.chapterSources(state, chapterId)
    if (root !== await this.projects.currentPath()) throw new AppError('CONFLICT', '章纲为空或作品已切换。', { recoverable: true })
    return { root, chapterId, content: chapter.content, outlineHash: hashText(chapter.content), sources, fingerprint: planningHash({ root, chapterId, content: chapter.content, sources }) }
  }

  async bindStoryContract(chapterId: number, expected: string, constraints: ChapterStoryConstraints): Promise<OutlinePlanningStatus> {
    return this.serialize(async () => {
      const snapshot = await this.storyContractSnapshot(chapterId)
      if (snapshot.fingerprint !== expected) throw new AppError('CONFLICT', '作品、章纲或来源已变化，请重新准备写作约束。', { recoverable: true })
      const state = await this.state()
      const fresh = await this.storyContractSnapshot(chapterId)
      if (fresh.fingerprint !== expected || this.stateSources.get(state)?.root !== fresh.root) throw new AppError('CONFLICT', '依据在核对中变化。', { recoverable: true })
      state.chapterStoryContracts = [...(state.chapterStoryContracts ?? []).filter(c => c.chapterId !== chapterId), { chapterId, outlineHash: fresh.outlineHash, sources: fresh.sources, constraints: decodeChapterStoryConstraints(constraints) }]
      state.chapterConfirmations = state.chapterConfirmations.filter(c => c.chapterId !== chapterId)
      await this.saveState(state)
      return this.projectStatus(state, chapterId)
    })
  }

  async status(chapterId?: number): Promise<OutlinePlanningStatus> {
    const state = await this.inspectState()
    return this.projectStatus(state, chapterId)
  }

  async chapterStatuses(chapterIds: number[]): Promise<Array<NonNullable<OutlinePlanningStatus['chapter']>>> {
    if (chapterIds.length > 50_000) throw new AppError('INVALID_PROJECT_STATE', '详细章纲状态请求超出读取上限。', { recoverable: true })
    const state = await this.inspectState()
    const [outlines, chapterOutlines, projection] = await Promise.all([
      this.documents.outlines(), this.documents.chapterOutlines(), this.unifiedProjection(this.stateSources.get(state)?.root)
    ])
    const outlineMap = new Map(chapterOutlines.map((item) => [item.chapterId, item]))
    const shared = { outlines, chapterOutlines: outlineMap, projection }
    const currentIds = chapterIds.filter((chapterId) => outlineMap.get(chapterId)?.content.trim())
    const ctx = await this.prepareStatusContext(state, shared, currentIds.length > 0)
    const statusMap = new Map<number, NonNullable<OutlinePlanningStatus['chapter']>>()
    for (const chapterId of currentIds) {
      const doc = outlineMap.get(chapterId)!
      statusMap.set(chapterId, this.evaluateChapterStatus(ctx, chapterId, doc.content, projection))
    }
    return chapterIds.map((chapterId) => statusMap.get(chapterId) ?? ({
      chapterId, hasContent: false, stale: false, reason: 'missing', review: {
        status: 'missing', canConfirm: false, issues: [], metrics: { beatCount: 0, forbiddenCount: 0, formalEventCount: 0, boundaryCount: 0, foreshadowCount: 0 }
      }
    }))
  }

  async chronicleChapterPlans(): Promise<import('../../../../contracts/planning/chapter-plan').ChronicleChapterPlanProjection> {
    const state = await this.inspectState()
    const root = this.stateSources.get(state)?.root
    const [outlines, outlineDocuments, projection] = await Promise.all([
      this.documents.outlines(),
      this.documents.chapterOutlines(),
      this.unifiedProjection(root)
    ])
    if (root && await this.projects.currentPath() !== root) throw new AppError('CONFLICT', '作品已切换，请重新读取纪事计划。', { recoverable: true })
    const chapterRows = outlines.chapterOutlines ?? []
    if (chapterRows.length > 10_000 || outlineDocuments.length > 10_000) {
      throw new AppError('INVALID_PROJECT_STATE', '章节计划数量超出纪事读取上限。', { recoverable: true })
    }
    const outlineByChapter = new Map(outlineDocuments.map(outline => [outline.chapterId, outline]))
    const shared = { outlines, chapterOutlines: outlineByChapter, projection }
    const ctx = await this.prepareStatusContext(state, shared, chapterRows.length > 0)
    const baseStatus = ctx.baseStatus
    const statusByChapter = new Map<number, OutlinePlanningStatus['chapter']>()
    for (const entry of chapterRows) {
      const doc = outlineByChapter.get(entry.chapterId)
      statusByChapter.set(entry.chapterId, this.evaluateChapterStatus(ctx, entry.chapterId, doc?.content ?? '', projection))
    }
    const volumeTitles = new Map(baseStatus.volumes.map(volume => [volume.volume, volume.title]))
    const plans = []
    let contentLength = 0
    for (const entry of chapterRows) {
      const outline = outlineByChapter.get(entry.chapterId)
      const chapterStatus = statusByChapter.get(entry.chapterId)
      if (!outline || !chapterStatus || !chapterStatus.hasContent || chapterStatus.stale || chapterStatus.review.status !== 'confirmed') continue
      contentLength += outline.content.length
      if (plans.length >= 2_000 || contentLength > 25_000_000) {
        throw new AppError('INVALID_PROJECT_STATE', '已确认章纲超出纪事单次读取上限，请分批整理后重试。', { recoverable: true })
      }
      plans.push({ chapter: entry, outline, status: chapterStatus, ...(chapterStatus.volume ? { volumeTitle: volumeTitles.get(chapterStatus.volume) } : {}) })
    }
    return { plans, checkedAt: new Date().toISOString() }
  }

  /** Map guards need saved placement identities, never outline synchronization. */
  async worldMapEventChapterPlacements(): Promise<Pick<OutlinePlanningStatus, 'eventChapterPlacements'>> {
    const state = await this.inspectState()
    if (this.stateSources.get(state)?.root !== await this.projects.currentPath()) {
      throw new AppError('CONFLICT', '地图章节关联所属的作品已变化，请重新读取。', { recoverable: true })
    }
    return { eventChapterPlacements: state.eventChapterPlacements.map(({ eventId, chapterId }) => ({ eventId, chapterId })) }
  }

  private async sourceContext(state: OutlineState, providedOutlines?: OutlineList) {
    const root = this.stateSources.get(state)?.root
    const documents = providedOutlines ?? await this.documents.outlines()
    if (root && await this.projects.currentPath() !== root) throw new AppError('CONFLICT', '作品已切换，未读取上一部作品的依据。', { recoverable: true })
    return {
      total: hashText(documents.total?.content ?? ''),
      volumes: new Map(documents.volumes.map(v => [v.volume, planningHash({ content: v.content.replace(/\r\n?/g, '\n'), title: state.volumes.find(p => p.volume === v.volume)?.title ?? v.title })]))
    }
  }

  private sourcesForChapter(state: OutlineState, chapterId: number, volume: number | null, context: Awaited<ReturnType<OutlinePlanningService['sourceContext']>>): PlanningSources {
    return { total: context.total, volume, volumeHash: volume === null ? null : context.volumes.get(volume) ?? hashText(''), events: [] }
  }

  private async chapterSources(state: OutlineState, chapterId: number, providedOutlines?: OutlineList): Promise<PlanningSources> {
    const volume = state.chapterPlacements.find(p => p.chapterId === chapterId)?.volume ?? null
    return this.sourcesForChapter(state, chapterId, volume, await this.sourceContext(state, providedOutlines))
  }

  private async inspectState(): Promise<OutlineState> {
    const root = await this.projects.currentPath()
    const formal = await this.formalStates?.readOutlinePlanningState?.(root)
    if (formal) {
      const state = normalizeState(JSON.parse(formal.content))
      this.stateSources.set(state, { root, contentHash: formal.contentHash })
      return state
    }
    if (!this.formalStates || !await this.formalStates.active(root)) {
      throw new AppError('FEATURE_UNAVAILABLE', '谋篇工作流需要 SQLite 正式数据源；当前作品尚未完成格式改造。', { recoverable: true })
    }
    throw new AppError('FEATURE_UNAVAILABLE', '谋篇工作流尚未完成格式改造，请先执行一次性作品改造。', { recoverable: true })
  }

  async validateLedger(): Promise<void> {
    await this.state()
  }

  async startPlannedChapter(input: PlannedChapterStartInput): Promise<PlannedChapterStartResult> {
    const root = await this.projects.currentPath()
    return this.serialize(async () => {
      const state = await this.state()
      const source = await this.documents.getPlannedChapter(input.chapterId)
      if (await this.projects.currentPath() !== root) throw new AppError('CONFLICT', '作品已切换，请重新操作。', { recoverable: true })
      let receipt = state.manuscriptStarts.find(item => item.chapterId === input.chapterId)
      // Existing manuscripts without an unfinished receipt belong to the author, not this handoff.
      if (receipt?.completed || (!receipt && source.hasManuscript)) return this.documents.startPlannedChapter(input, root)
      if (!source.hasManuscript && (source.revision !== input.expectedRevision || !source.content.trim())) {
        throw new AppError('CONFLICT', '请重新读取并保存非空章纲，再开始正文。', { recoverable: true })
      }
      if (receipt && !source.hasManuscript && receipt.revision !== source.revision) {
        // A previous attempt failed before creating a body; this explicit click may adopt the new saved source.
        receipt.revision = source.revision
        receipt.volume = source.volume
      }
      if (!receipt) {
        receipt = { chapterId: input.chapterId, revision: source.revision, volume: source.volume, completed: false }
        state.manuscriptStarts.push(receipt)
      }
      if (receipt.volume !== null && !(await this.effectiveVolumes(state)).some(item => item.volume === receipt.volume)) {
        throw new AppError('CONFLICT', '原章纲所属篇卷已不存在，请先调整归属。', { recoverable: true })
      }
      if (await this.projects.currentPath() !== root) throw new AppError('CONFLICT', '作品已切换，请重新操作。', { recoverable: true })
      // Durable intent precedes SQLite creation; replay can finish a lost cross-store response.
      await this.saveState(state)
      const result = await this.documents.startPlannedChapter(input, root)
      if (!state.chapterPlacements.some(item => item.chapterId === input.chapterId) && receipt.volume !== null) {
        const now = new Date().toISOString()
        state.chapterPlacements.push({ chapterId: input.chapterId, volume: receipt.volume, assignedAt: now, updatedAt: now })
      }
      receipt.completed = true
      try { await this.saveState(state) }
      catch {
        throw new AppError('STORAGE_ERROR', '正文已创建，归卷交接尚未保存。请重试，不会覆盖已有正文。', { recoverable: true, details: { chapterId: input.chapterId, manuscriptCreated: true } })
      }
      return result
    })
  }

  async decideUpstreamReview(raw: UpstreamReviewInput): Promise<OutlinePlanningStatus> {
    const [input] = decodeUpstreamReviewArgs([raw])
    return this.serialize(async () => {
      if ((await this.projects.currentSummary()).id !== input.workItemId) throw new AppError('CONFLICT', '作品已切换，请重新读取复核项。', { recoverable: true })
      const state = await this.inspectState()
      const status = await this.projectStatus(state, input.chapterId)
      const finding = status.chapter?.review.upstream?.findings.find(f => f.fingerprint === input.fingerprint)
      if (!finding || finding.status === 'blocked' || !finding.sourceVersion) throw new AppError('CONFLICT', '复核依据已变化或来源不可用，请重新核对。', { recoverable: true })
      if ((await this.projects.currentSummary()).id !== input.workItemId) throw new AppError('CONFLICT', '作品已切换，未保存判断。', { recoverable: true })
      if (finding.decision?.decision === input.decision && finding.decision.reason === input.reason) return status
      state.upstreamReviewDecisions = [...(state.upstreamReviewDecisions ?? []), {
        chapterId: input.chapterId, eventId: finding.eventId, sourceId: finding.sourceId, fingerprint: finding.fingerprint,
        decision: input.decision, reason: input.reason, decidedAt: new Date().toISOString(),
        evidence: { eventVersion: finding.eventVersion, sourceVersion: finding.sourceVersion,
          provenanceRevision: finding.provenanceRevision, fields: structuredClone(finding.fields) }
      }]
      assertUpstreamReviewHistory(state.upstreamReviewDecisions)
      await this.saveState(state)
      // A concurrent event edit can only make this an historical decision. Recompute
      // before reporting success; confirmation also derives its gate from current heads.
      return this.projectStatus(state, input.chapterId)
    })
  }

  async reviewChapterOutline(chapterId: number): Promise<ChapterOutlineReview> {
    await this.documents.chapter(chapterId)
    const status = await this.status(chapterId)
    return status.chapter!.review
  }

  async confirmChapterOutline(chapterId: number): Promise<OutlinePlanningStatus> {
    await this.documents.chapter(chapterId)
    return this.serialize(async () => {
      const state = await this.state()
      const snapshot = await this.totalSnapshot(state)
      await this.reconcileState(state, snapshot)
      const projected = await this.projectStatus(state, chapterId)
      const chapter = projected.chapter!
      if (!chapter.review.canConfirm) {
        const reason = chapter.review.issues.find((item) => item.level === 'error')?.message
          || (chapter.stale ? '请先保存当前章纲，使它重新绑定最新总纲与卷纲。' : '当前章纲尚未通过结构审核。')
        throw new AppError('CONFLICT', reason, { recoverable: true, details: { chapterId } })
      }
      const dependency = state.chapters.find((item) => item.chapterId === chapterId)
      if (!dependency) throw new AppError('INVALID_PROJECT_STATE', '当前章纲没有可确认的版本记录。', { recoverable: true })
      state.chapterConfirmations = state.chapterConfirmations.filter((item) => item.chapterId !== chapterId)
      state.chapterConfirmations.push({
        chapterId,
        outlineHash: dependency.outlineHash,
        ...(dependency.sources ? { sources: dependency.sources } : {}),
        basedOnTotalRevision: dependency.basedOnTotalRevision,
        ...(dependency.basedOnVolumeRevision !== undefined ? { basedOnVolumeRevision: dependency.basedOnVolumeRevision } : {}),
        confirmedAt: new Date().toISOString()
      })
      await this.saveState(state)
      return this.projectStatus(state, chapterId)
    })
  }

  async acknowledgeOutlineReview(scope: OutlineVolume): Promise<OutlinePlanningStatus> {
    return this.serialize(async () => {
      const state = await this.state()
      const projected = await this.projectStatus(state)
      const review = scope === 'total'
        ? projected.totalReview
        : projected.volumes.find((item) => item.volume === scope)?.review
      if (!review) throw new AppError('NOT_FOUND', '要核对的篇卷不存在。', { recoverable: true })
      if (!review.issues.length) throw new AppError('CONFLICT', '当前版本没有需要暂略的提示。', { recoverable: true })
      const acknowledgedAt = new Date().toISOString()
      state.outlineReviewAcknowledgements = state.outlineReviewAcknowledgements.filter((item) => item.scope !== scope)
      state.outlineReviewAcknowledgements.push({
        scope,
        fingerprint: review.fingerprint,
        issueCodes: review.issues.map((item) => item.code).sort(),
        acknowledgedAt
      })
      await this.saveState(state)
      return this.projectStatus(state)
    })
  }

  async confirmPlanningOutline(scope: OutlineVolume): Promise<OutlinePlanningStatus> {
    return this.serialize(async () => {
      const state = await this.state()
      const projected = await this.projectStatus(state)
      const approval = scope === 'total'
        ? projected.totalApproval
        : projected.volumes.find((item) => item.volume === scope)?.approval
      if (!approval) throw new AppError('NOT_FOUND', '要确认的篇卷不存在。', { recoverable: true })
      if (!approval.canConfirm) throw new AppError('CONFLICT', approval.reason, { recoverable: true })
      const confirmedAt = new Date().toISOString()
      state.planningConfirmations = state.planningConfirmations.filter((item) => item.scope !== scope)
      state.planningConfirmations.push({
        scope,
        fingerprint: approval.fingerprint,
        ...(scope !== 'total' ? { basedOnTotalFingerprint: projected.totalApproval.fingerprint } : {}),
        confirmedAt
      })
      await this.saveState(state)
      return this.projectStatus(state)
    })
  }

  async updateOutline(volume: OutlineVolume, content: string): Promise<OutlineUpdateResult> {
    return this.serialize(async () => {
      const state = await this.state()
      const snapshot = await this.totalSnapshot(state)
      await this.reconcileState(state, snapshot)
      if (volume !== 'total') {
        const target = (await this.effectiveVolumes(state)).find((item) => item.volume === volume)
        if (!target) throw new AppError('NOT_FOUND', '要编辑的篇卷不存在。', { recoverable: true })
        const persisted = await this.materializeVolume(state, target)
        const before = volumeSnapshot(persisted, (await this.documents.outline(volume)).content)
        const result = await this.documents.updateOutline(volume, content)
        const nextHash = hashText(content)
        if (nextHash !== before.hash) {
          persisted.revision = Math.max(1, before.revision + 1)
          persisted.outlineHash = nextHash
          persisted.updatedAt = new Date().toISOString()
        }
        await this.saveState(state)
        return result
      }
      const result = await this.documents.updateOutline(volume, content)
      const nextHash = hashText(content)
      if (nextHash !== snapshot.hash) {
        bumpTotalRevision(state)
        state.total.hash = nextHash
      }
      await this.saveState(state)
      return result
    })
  }

  async importedTotalOutlineSnapshot(): Promise<{ content: string; fingerprint: string; revision: number; confirmed: boolean; volumeOutlines: number; chapterOutlines: number }> {
    return this.serialize(async () => {
      const state = await this.state()
      const snapshot = await this.totalSnapshot(state)
      await this.reconcileState(state, snapshot)
      const status = await this.projectStatus(state)
      return {
        content: snapshot.content,
        fingerprint: snapshot.hash,
        revision: status.totalRevision,
        confirmed: status.totalApproval.status === 'confirmed',
        volumeOutlines: status.volumes.filter((item) => item.outlineExists).length,
        chapterOutlines: (await this.documents.chapterOutlines()).filter((item) => item.content.trim()).length
      }
    })
  }

  async adoptImportedTotalOutline(input: { content: string; currentFingerprint: string }): Promise<{ content: string; fingerprint: string; status: OutlinePlanningStatus }> {
    return this.serialize(async () => {
      const state = await this.state()
      const snapshot = await this.totalSnapshot(state)
      await this.reconcileState(state, snapshot)
      if (snapshot.hash !== input.currentFingerprint) {
        throw new AppError('CONFLICT', '正式总纲已在预览后发生变化，请重新查看影响后再采用。', { recoverable: true })
      }
      const content = input.content.trim()
      await this.documents.updateOutline('total', content)
      const nextHash = hashText(content)
      if (nextHash !== snapshot.hash) {
        bumpTotalRevision(state)
        state.total.hash = nextHash
      }
      await this.saveState(state)
      return { content, fingerprint: nextHash, status: await this.projectStatus(state) }
    })
  }

  async importedVolumeOutlineSnapshot(volume: number): Promise<{
    volume: number; title: string; content: string; fingerprint: string; revision: number; confirmed: boolean
    parentTotalFingerprint: string; parentTotalConfirmed: boolean; siblingVolumeOutlines: number; chapterOutlines: number
  }> {
    return this.serialize(async () => {
      const state = await this.state()
      const total = await this.totalSnapshot(state)
      await this.reconcileState(state, total)
      const status = await this.projectStatus(state)
      const target = status.volumes.find((item) => item.volume === volume)
      if (!target) throw new AppError('NOT_FOUND', '目标篇卷不存在，请先在谋篇中建立篇卷目录。', { recoverable: true })
      const content = (await this.documents.outline(volume)).content
      return {
        volume,
        title: target.title,
        content,
        fingerprint: hashText(content),
        revision: target.revision,
        confirmed: target.approval.status === 'confirmed',
        parentTotalFingerprint: status.totalApproval.fingerprint,
        parentTotalConfirmed: status.totalApproval.status === 'confirmed',
        siblingVolumeOutlines: status.volumes.filter((item) => item.volume !== volume && item.outlineExists).length,
        chapterOutlines: (await this.documents.chapterOutlines()).filter((item) => item.content.trim()).length
      }
    })
  }

  async adoptImportedVolumeOutline(input: {
    volume: number; content: string; currentFingerprint: string; parentTotalFingerprint: string
  }): Promise<{ content: string; fingerprint: string; status: OutlinePlanningStatus }> {
    return this.serialize(async () => {
      const state = await this.state()
      const total = await this.totalSnapshot(state)
      await this.reconcileState(state, total)
      const status = await this.projectStatus(state)
      if (status.totalApproval.status !== 'confirmed' || status.totalApproval.fingerprint !== input.parentTotalFingerprint) {
        throw new AppError('CONFLICT', '正式总纲已变化或尚未确认，请先重新确认总纲再采用卷纲。', { recoverable: true })
      }
      const target = (await this.effectiveVolumes(state)).find((item) => item.volume === input.volume)
      if (!target) throw new AppError('NOT_FOUND', '目标篇卷不存在，请先在谋篇中建立篇卷目录。', { recoverable: true })
      const persisted = await this.materializeVolume(state, target)
      const beforeContent = (await this.documents.outline(input.volume)).content
      const before = volumeSnapshot(persisted, beforeContent)
      if (before.hash !== input.currentFingerprint) {
        throw new AppError('CONFLICT', '目标卷纲已在预览后发生变化，请重新查看影响后再采用。', { recoverable: true })
      }
      const content = input.content.trim()
      await this.documents.updateOutline(input.volume, content)
      const nextHash = hashText(content)
      if (nextHash !== before.hash) {
        persisted.revision = Math.max(1, before.revision + 1)
        persisted.outlineHash = nextHash
        persisted.updatedAt = new Date().toISOString()
      }
      await this.saveState(state)
      return { content, fingerprint: nextHash, status: await this.projectStatus(state) }
    })
  }

  async importedChapterOutlineSnapshot(chapterId: number): Promise<{
    chapterId: number; position: number; title: string; wordCount: number; content: string; fingerprint: string
    volume: number; volumeTitle: string; parentTotalFingerprint: string; parentTotalConfirmed: boolean
    parentVolumeFingerprint: string; parentVolumeConfirmed: boolean; chapterConfirmed: boolean; siblingChapterOutlines: number
  }> {
    return this.serialize(async () => {
      const state = await this.state()
      const total = await this.totalSnapshot(state)
      await this.reconcileState(state, total)
      const chapter = await this.documents.chapter(chapterId)
      const status = await this.projectStatus(state, chapterId)
      const placement = state.chapterPlacements.find((item) => item.chapterId === chapterId)
      if (!placement) throw new AppError('CONFLICT', '目标章节尚未归入篇卷，请先在谋篇中明确本章所属篇卷。', { recoverable: true })
      const volume = status.volumes.find((item) => item.volume === placement.volume)
      if (!volume) throw new AppError('INVALID_PROJECT_STATE', '目标章节引用的篇卷不存在，已停止采用章纲。', { recoverable: true })
      const content = (await this.documents.chapterOutline(chapterId)).content
      return {
        chapterId,
        position: chapter.position,
        title: chapter.title,
        wordCount: chapter.word_count,
        content,
        fingerprint: hashText(content),
        volume: volume.volume,
        volumeTitle: volume.title,
        parentTotalFingerprint: status.totalApproval.fingerprint,
        parentTotalConfirmed: status.totalApproval.status === 'confirmed',
        parentVolumeFingerprint: volume.approval.fingerprint,
        parentVolumeConfirmed: volume.approval.status === 'confirmed',
        chapterConfirmed: status.chapter?.review.status === 'confirmed',
        siblingChapterOutlines: (await this.documents.chapterOutlines()).filter((item) => item.chapterId !== chapterId && item.content.trim()).length
      }
    })
  }

  async adoptImportedChapterOutline(input: {
    chapterId: number; content: string; currentFingerprint: string; parentTotalFingerprint: string; parentVolumeFingerprint: string
  }): Promise<{ content: string; fingerprint: string; status: OutlinePlanningStatus }> {
    return this.serialize(async () => {
      const state = await this.state()
      const total = await this.totalSnapshot(state)
      await this.reconcileState(state, total)
      const status = await this.projectStatus(state, input.chapterId)
      const placement = state.chapterPlacements.find((item) => item.chapterId === input.chapterId)
      if (!placement) throw new AppError('CONFLICT', '目标章节尚未归卷，请先在谋篇中确认章节落点。', { recoverable: true })
      const volume = status.volumes.find((item) => item.volume === placement.volume)
      if (status.totalApproval.status !== 'confirmed' || status.totalApproval.fingerprint !== input.parentTotalFingerprint) {
        throw new AppError('CONFLICT', '正式总纲已变化或尚未确认，请重新确认总纲后再采用章纲。', { recoverable: true })
      }
      if (!volume || volume.approval.status !== 'confirmed' || volume.approval.fingerprint !== input.parentVolumeFingerprint) {
        throw new AppError('CONFLICT', '目标卷纲已变化或尚未确认，请重新确认本卷后再采用章纲。', { recoverable: true })
      }
      const before = await this.documents.chapterOutline(input.chapterId)
      if (hashText(before.content) !== input.currentFingerprint) {
        throw new AppError('CONFLICT', '目标章纲已在预览后发生变化，请重新查看影响后再采用。', { recoverable: true })
      }
      const content = input.content.trim()
      await this.documents.updateChapterOutline(input.chapterId, content, placement.volume)
      const nextHash = hashText(content)
      state.chapters = state.chapters.filter((item) => item.chapterId !== input.chapterId)
      if (content) {
        state.chapters.push({
          chapterId: input.chapterId,
          volume: placement.volume,
          basedOnVolumeRevision: volume.revision,
          basedOnTotalRevision: state.total.revision,
          sources: await this.chapterSources(state, input.chapterId),
          outlineHash: nextHash,
          savedAt: new Date().toISOString()
        })
      }
      await this.saveState(state)
      return { content, fingerprint: nextHash, status: await this.projectStatus(state, input.chapterId) }
    })
  }

  async updateChapterOutline(chapterId: number, content: string, plannedVolume?: number, constraints?: ChapterStoryConstraints): Promise<ChapterOutlineDocument> {
    return this.serialize(async () => {
      const state = await this.state()
      const snapshot = await this.totalSnapshot(state)
      await this.reconcileState(state, snapshot)
      const previousPlacement = state.chapterPlacements.find((item) => item.chapterId === chapterId)
      if (plannedVolume !== undefined) {
        if (!(await this.effectiveVolumes(state)).some((item) => item.volume === plannedVolume)) {
          throw new AppError('NOT_FOUND', '详细章纲对应的篇卷不存在，已停止写入。', { recoverable: true })
        }
        const now = new Date().toISOString()
        state.chapterPlacements = state.chapterPlacements.filter((item) => item.chapterId !== chapterId)
        state.chapterPlacements.push({ chapterId, volume: plannedVolume, assignedAt: previousPlacement?.assignedAt || now, updatedAt: now })
        const receipt = state.manuscriptStarts.find(item => item.chapterId === chapterId)
        if (receipt) receipt.completed = true
      }
      const placement = state.chapterPlacements.find((item) => item.chapterId === chapterId)
      let volumeRevision: number | undefined
      if (placement) {
        const volume = (await this.effectiveVolumes(state)).find((item) => item.volume === placement.volume)
        if (!volume) throw new AppError('INVALID_PROJECT_STATE', '章节引用的篇卷不存在，已停止写入章纲。', { recoverable: true })
        volumeRevision = (await this.materializeVolume(state, volume)).revision
      }
      // A failed ledger write can be retried without appending the same manuscript again.
      const existing = constraints ? await this.documents.chapterOutline(chapterId) : undefined
      const result = existing?.content === content ? existing : await this.documents.updateChapterOutline(chapterId, content, placement?.volume)
      state.chapters = state.chapters.filter((item) => item.chapterId !== chapterId)
      if (content.trim()) {
        state.chapters.push({
          chapterId,
          ...(placement ? { volume: placement.volume, basedOnVolumeRevision: volumeRevision } : {}),
          basedOnTotalRevision: state.total.revision,
          sources: await this.chapterSources(state, chapterId),
          outlineHash: hashText(content),
          savedAt: new Date().toISOString()
        })
      } else state.chapterConfirmations = state.chapterConfirmations.filter((item) => item.chapterId !== chapterId)
      if (constraints) {
        state.chapterStoryContracts = [...(state.chapterStoryContracts ?? []).filter(c => c.chapterId !== chapterId), { chapterId, outlineHash: hashText(content), sources: await this.chapterSources(state, chapterId), constraints: decodeChapterStoryConstraints(constraints) }]
        state.chapterConfirmations = state.chapterConfirmations.filter(c => c.chapterId !== chapterId)
      }
      await this.saveState(state)
      return result
    })
  }

  async assignEvent(eventId: string): Promise<OutlinePlanningStatus> {
    return this.serialize(async () => {
      const state = await this.state()
      await this.approvedEvent(eventId, this.stateSources.get(state)?.root)
      const snapshot = await this.totalSnapshot(state)
      await this.reconcileState(state, snapshot)
      if (state.assignments.some((item) => item.eventId === eventId)) return this.projectStatus(state)
      state.assignments.push({ eventId, assignedAt: new Date().toISOString() })
      await this.saveState(state)
      return this.projectStatus(state)
    })
  }

  async unassignEvent(eventId: string): Promise<OutlinePlanningStatus> {
    return this.serialize(async () => {
      const state = await this.state()
      const snapshot = await this.totalSnapshot(state)
      await this.reconcileState(state, snapshot)
      const next = state.assignments.filter((item) => item.eventId !== eventId)
      if (next.length === state.assignments.length) return this.projectStatus(state)
      state.assignments = next
      const now = new Date().toISOString()
      state.volumes.forEach((volume) => {
        const next = volume.eventIds.filter((id) => id !== eventId)
        if (next.length !== volume.eventIds.length) volume.updatedAt = now
        volume.eventIds = next
      })
      state.eventChapterPlacements = state.eventChapterPlacements.filter((item) => item.eventId !== eventId)
      await this.saveState(state)
      return this.projectStatus(state)
    })
  }

  async createVolume(title: string): Promise<OutlinePlanningStatus> {
    const normalizedTitle = title.trim()
    if (!normalizedTitle || normalizedTitle.length > 120) throw new AppError('VALIDATION_ERROR', '卷名需要 1 到 120 个字符。', { recoverable: true })
    return this.serialize(async () => {
      const state = await this.state()
      const snapshot = await this.totalSnapshot(state)
      await this.reconcileState(state, snapshot)
      const volumes = await this.effectiveVolumes(state)
      if (volumes.some((item) => item.title.normalize('NFKC').toLocaleLowerCase('zh-CN') === normalizedTitle.normalize('NFKC').toLocaleLowerCase('zh-CN'))) {
        throw new AppError('CONFLICT', '已经有同名篇卷，请换一个名称。', { recoverable: true })
      }
      const nextVolume = Math.max(0, ...volumes.map((item) => item.volume)) + 1
      if (nextVolume > 1_000) throw new AppError('VALIDATION_ERROR', '篇卷数量已达到 1000 卷上限。', { recoverable: true })
      const now = new Date().toISOString()
      state.volumes.push({ volume: nextVolume, title: normalizedTitle, eventIds: [], revision: 0, outlineHash: hashText(''), createdAt: now, updatedAt: now })
      await this.saveState(state)
      return this.projectStatus(state)
    })
  }

  async initializeVolumeStructure(input: Array<{ order: number; title: string }>): Promise<OutlinePlanningStatus> {
    if (!Array.isArray(input) || input.length < 1 || input.length > 100) {
      throw new AppError('VALIDATION_ERROR', '篇卷目录需要包含 1 到 100 卷。', { recoverable: true })
    }
    const candidate = input.map((item, index) => {
      const title = item.title.trim()
      if (item.order !== index + 1 || !title || title.length > 120) {
        throw new AppError('VALIDATION_ERROR', '候选卷序必须从 1 连续排列，卷名需要 1 到 120 个字符。', { recoverable: true })
      }
      return { order: item.order, title }
    })
    const candidateKeys = candidate.map((item) => volumeTitleKey(item.title))
    if (new Set(candidateKeys).size !== candidateKeys.length) {
      throw new AppError('CONFLICT', '自动谋篇候选包含重复卷名，请先修改后再初始化。', { recoverable: true })
    }
    return this.serialize(async () => {
      const state = await this.state()
      const snapshot = await this.totalSnapshot(state)
      await this.reconcileState(state, snapshot)
      const effective = await this.effectiveVolumes(state)
      const finalTitles = new Map(effective.map((item) => [item.volume, item.title]))
      candidate.forEach((item) => finalTitles.set(item.order, item.title))
      const finalKeys = [...finalTitles.values()].map(volumeTitleKey)
      if (new Set(finalKeys).size !== finalKeys.length) {
        throw new AppError('CONFLICT', '候选卷名与当前书稿保留的其他篇卷重名，请先调整候选或正式篇卷。', { recoverable: true })
      }
      let changed = false
      const now = new Date().toISOString()
      for (const item of candidate) {
        const current = effective.find((volume) => volume.volume === item.order)
        if (!current) {
          state.volumes.push({ volume: item.order, title: item.title, eventIds: [], revision: 0, outlineHash: hashText(''), createdAt: now, updatedAt: now })
          changed = true
          continue
        }
        if (current.title === item.title) continue
        const persisted = await this.materializeVolume(state, current)
        persisted.title = item.title
        persisted.updatedAt = now
        changed = true
      }
      if (!changed) return this.projectStatus(state)
      await this.saveState(state)
      return this.projectStatus(state)
    })
  }

  async renameVolume(volumeNumber: number, title: string): Promise<OutlinePlanningStatus> {
    const normalizedTitle = title.trim()
    if (!Number.isInteger(volumeNumber) || volumeNumber < 1 || volumeNumber > 1_000) throw new AppError('VALIDATION_ERROR', '卷号必须在 1 到 1000 之间。', { recoverable: true })
    if (!normalizedTitle || normalizedTitle.length > 120) throw new AppError('VALIDATION_ERROR', '卷名需要 1 到 120 个字符。', { recoverable: true })
    return this.serialize(async () => {
      const state = await this.state()
      const snapshot = await this.totalSnapshot(state)
      await this.reconcileState(state, snapshot)
      const volumes = await this.effectiveVolumes(state)
      const target = volumes.find((item) => item.volume === volumeNumber)
      if (!target) throw new AppError('NOT_FOUND', '要改名的篇卷不存在。', { recoverable: true })
      const normalizedKey = normalizedTitle.normalize('NFKC').toLocaleLowerCase('zh-CN')
      if (volumes.some((item) => item.volume !== volumeNumber && item.title.normalize('NFKC').toLocaleLowerCase('zh-CN') === normalizedKey)) {
        throw new AppError('CONFLICT', '已经有同名篇卷，请换一个名称。', { recoverable: true })
      }
      if (target.title === normalizedTitle) return this.projectStatus(state)
      const now = new Date().toISOString()
      let persisted = state.volumes.find((item) => item.volume === volumeNumber)
      if (!persisted) {
        const content = (await this.documents.outline(volumeNumber)).content
        const snapshot = volumeSnapshot(undefined, content)
        persisted = { volume: volumeNumber, title: normalizedTitle, eventIds: [...target.eventIds], revision: snapshot.revision, outlineHash: snapshot.hash, createdAt: now, updatedAt: now }
        state.volumes.push(persisted)
      } else {
        persisted.title = normalizedTitle
        persisted.updatedAt = now
      }
      await this.saveState(state)
      return this.projectStatus(state)
    })
  }

  /**
   * 删除卷：只隐藏「空卷」，卷纲文件与磁盘内容保持原样，因此可以从回收站完整恢复。
   * 卷里还有章节或正式事件时拒绝删除，避免悄悄丢内容。
   */
  async deleteVolume(volumeNumber: number): Promise<OutlinePlanningStatus> {
    if (!Number.isInteger(volumeNumber) || volumeNumber < 1 || volumeNumber > 1_000) throw new AppError('VALIDATION_ERROR', '卷号必须在 1 到 1000 之间。', { recoverable: true })
    return this.serialize(async () => {
      const state = await this.state()
      const snapshot = await this.totalSnapshot(state)
      await this.reconcileState(state, snapshot)
      const volumes = await this.effectiveVolumes(state)
      const target = volumes.find((item) => item.volume === volumeNumber)
      if (!target) throw new AppError('NOT_FOUND', '要删除的篇卷不存在。', { recoverable: true })
      if (target.eventIds.length) throw new AppError('CONFLICT', '这一卷还有正式事件，请先把事件移出本卷再删除。', { recoverable: true })
      const outlines = await this.documents.outlines()
      const placedChapterIds = new Set(state.chapterPlacements.filter((item) => item.volume === volumeNumber).map((item) => item.chapterId))
      const outlineChapterIds = new Set((outlines.chapterOutlines || [])
        .filter((entry) => !entry.hasManuscript && (entry.volume === volumeNumber || placedChapterIds.has(entry.chapterId)))
        .map((entry) => entry.chapterId))
      if (placedChapterIds.size || outlineChapterIds.size) throw new AppError('CONFLICT', '这一卷还有章节，请先把章节移出或删除，再删除这一卷。', { recoverable: true })
      const now = new Date().toISOString()
      state.volumes = state.volumes.filter((item) => item.volume !== volumeNumber)
      state.chapterPlacements = state.chapterPlacements.filter((item) => item.volume !== volumeNumber)
      state.outlineReviewAcknowledgements = state.outlineReviewAcknowledgements.filter((item) => item.scope !== volumeNumber)
      state.planningConfirmations = state.planningConfirmations.filter((item) => item.scope !== volumeNumber)
      state.deletedVolumes = [
        ...(state.deletedVolumes || []).filter((item) => item.volume !== volumeNumber),
        { volume: volumeNumber, title: target.title, deletedAt: now }
      ]
      await this.saveState(state)
      return this.projectStatus(state)
    })
  }

  async restoreVolume(volumeNumber: number): Promise<OutlinePlanningStatus> {
    if (!Number.isInteger(volumeNumber) || volumeNumber < 1 || volumeNumber > 1_000) throw new AppError('VALIDATION_ERROR', '卷号必须在 1 到 1000 之间。', { recoverable: true })
    return this.serialize(async () => {
      const state = await this.state()
      const record = (state.deletedVolumes || []).find((item) => item.volume === volumeNumber)
      if (!record) throw new AppError('NOT_FOUND', '回收站里没有这一卷。', { recoverable: true })
      const snapshot = await this.totalSnapshot(state)
      await this.reconcileState(state, snapshot)
      const now = new Date().toISOString()
      state.deletedVolumes = (state.deletedVolumes || []).filter((item) => item.volume !== volumeNumber)
      if (!state.volumes.some((item) => item.volume === volumeNumber)) {
        const content = (await this.documents.outline(volumeNumber)).content
        const restored = volumeSnapshot(undefined, content)
        state.volumes.push({ volume: volumeNumber, title: record.title, eventIds: [], revision: restored.revision, outlineHash: restored.hash, createdAt: now, updatedAt: now })
      }
      await this.saveState(state)
      return this.projectStatus(state)
    })
  }

  /** 删除章纲条目：只处理还没写成正文的独立章纲；已有正文的章节请到书稿里删除。 */
  async deletePlannedChapter(chapterId: number): Promise<OutlinePlanningStatus> {
    if (!Number.isInteger(chapterId) || chapterId < 1 || chapterId > 1_000_000) throw new AppError('VALIDATION_ERROR', '章节编号无效。', { recoverable: true })
    return this.serialize(async () => {
      const state = await this.state()
      const snapshot = await this.totalSnapshot(state)
      await this.reconcileState(state, snapshot)
      const outlines = await this.documents.outlines()
      const entry = (outlines.chapterOutlines || []).find((item) => item.chapterId === chapterId)
      const written = (await this.documents.chapters()).some((item) => item.id === chapterId)
      if (written) throw new AppError('CONFLICT', '这一章已经有正文，请到书稿里删除。', { recoverable: true })
      if (!entry) throw new AppError('NOT_FOUND', '要删除的章纲不存在。', { recoverable: true })
      if (entry.hasManuscript) throw new AppError('CONFLICT', '这一章已经有正文，请到书稿里删除。', { recoverable: true })
      const placement = state.chapterPlacements.find((item) => item.chapterId === chapterId)
      const now = new Date().toISOString()
      state.chapterPlacements = state.chapterPlacements.filter((item) => item.chapterId !== chapterId)
      state.chapters = state.chapters.filter((item) => item.chapterId !== chapterId)
      state.chapterConfirmations = state.chapterConfirmations.filter((item) => item.chapterId !== chapterId)
      if (state.chapterStoryContracts) state.chapterStoryContracts = state.chapterStoryContracts.filter((item) => item.chapterId !== chapterId)
      state.unplacedChapterIds = (state.unplacedChapterIds ?? []).filter((id) => id !== chapterId)
      state.deletedPlannedChapters = [
        ...(state.deletedPlannedChapters || []).filter((item) => item.chapterId !== chapterId),
        { chapterId, volume: placement?.volume ?? entry.volume ?? null, title: entry.title, deletedAt: now }
      ]
      await this.saveState(state)
      return this.projectStatus(state)
    })
  }

  async restorePlannedChapter(chapterId: number): Promise<OutlinePlanningStatus> {
    if (!Number.isInteger(chapterId) || chapterId < 1 || chapterId > 1_000_000) throw new AppError('VALIDATION_ERROR', '章节编号无效。', { recoverable: true })
    return this.serialize(async () => {
      const state = await this.state()
      const record = (state.deletedPlannedChapters || []).find((item) => item.chapterId === chapterId)
      if (!record) throw new AppError('NOT_FOUND', '回收站里没有这一条章纲。', { recoverable: true })
      const snapshot = await this.totalSnapshot(state)
      await this.reconcileState(state, snapshot)
      const volumes = await this.effectiveVolumes(state)
      const now = new Date().toISOString()
      state.deletedPlannedChapters = (state.deletedPlannedChapters || []).filter((item) => item.chapterId !== chapterId)
      if (record.volume !== null && volumes.some((item) => item.volume === record.volume) && !state.chapterPlacements.some((item) => item.chapterId === chapterId)) {
        state.chapterPlacements.push({ chapterId, volume: record.volume, assignedAt: now, updatedAt: now })
      }
      await this.saveState(state)
      return this.projectStatus(state)
    })
  }

  async placeEvent(eventId: string, volumeNumber: number | null): Promise<OutlinePlanningStatus> {
    return this.serialize(async () => {
      const state = await this.state()
      await this.approvedEvent(eventId, this.stateSources.get(state)?.root)
      const snapshot = await this.totalSnapshot(state)
      await this.reconcileState(state, snapshot)
      const effectiveVolumes = await this.effectiveVolumes(state)
      const target = volumeNumber === null ? undefined : effectiveVolumes.find((item) => item.volume === volumeNumber)
      if (volumeNumber !== null && !target) throw new AppError('NOT_FOUND', '要分配的篇卷不存在。', { recoverable: true })
      const previousVolume = effectiveVolumes.find((item) => item.eventIds.includes(eventId))?.volume
      const alreadyInTotal = state.assignments.some((item) => item.eventId === eventId)
      const chapterPlacement = state.eventChapterPlacements.find((item) => item.eventId === eventId)
      if (!chapterPlacement && alreadyInTotal && previousVolume === (volumeNumber ?? undefined)) return this.projectStatus(state)
      const now = new Date().toISOString()
      state.eventChapterPlacements = state.eventChapterPlacements.filter((item) => item.eventId !== eventId)
      if (!alreadyInTotal) state.assignments.push({ eventId, assignedAt: now })
      state.volumes.forEach((item) => {
        const next = item.eventIds.filter((id) => id !== eventId)
        if (next.length !== item.eventIds.length) item.updatedAt = now
        item.eventIds = next
      })
      if (target) {
        let persisted = state.volumes.find((item) => item.volume === target.volume)
        if (!persisted) {
          const content = (await this.documents.outline(target.volume)).content
          const snapshot = volumeSnapshot(undefined, content)
          persisted = { volume: target.volume, title: target.title, eventIds: [], revision: snapshot.revision, outlineHash: snapshot.hash, createdAt: now, updatedAt: now }
          state.volumes.push(persisted)
        }
        persisted.eventIds.push(eventId)
        persisted.updatedAt = now
      }
      await this.saveState(state)
      return this.projectStatus(state)
    })
  }

  async placeChapter(chapterId: number, volumeNumber: number | null): Promise<OutlinePlanningStatus> {
    await this.documents.chapter(chapterId)
    return this.serialize(async () => {
      const state = await this.state()
      const total = await this.totalSnapshot(state)
      await this.reconcileState(state, total)
      if (volumeNumber !== null && !(await this.effectiveVolumes(state)).some((item) => item.volume === volumeNumber)) {
        throw new AppError('NOT_FOUND', '要分配的篇卷不存在。', { recoverable: true })
      }
      const previous = state.chapterPlacements.find((item) => item.chapterId === chapterId)
      const receipt = state.manuscriptStarts.find(item => item.chapterId === chapterId && !item.completed)
      if (receipt) {
        receipt.completed = true
      }
      // 章纲在大纲结构里的父卷只是归属回退；作者显式取消归卷时必须能盖过它。
      const outlineVolume = (await this.documents.outlines()).chapterOutlines?.find((entry) => entry.chapterId === chapterId)?.volume ?? null
      const fallbackVolume = outlineVolume && (await this.effectiveVolumes(state)).some((item) => item.volume === outlineVolume) ? outlineVolume : null
      if (previous?.volume === volumeNumber || (!previous && volumeNumber === null && fallbackVolume === null)) {
        // Even an explicit no-op unassignment cancels any pending automatic placement.
        if (receipt) await this.saveState(state)
        return this.projectStatus(state, chapterId)
      }
      state.chapterPlacements = state.chapterPlacements.filter((item) => item.chapterId !== chapterId)
      if (volumeNumber !== null) {
        const now = new Date().toISOString()
        state.chapterPlacements.push({ chapterId, volume: volumeNumber, assignedAt: previous?.assignedAt || now, updatedAt: now })
      }
      const unplacedChapterIds = new Set(state.unplacedChapterIds ?? [])
      if (volumeNumber === null) unplacedChapterIds.add(chapterId)
      else unplacedChapterIds.delete(chapterId)
      state.unplacedChapterIds = [...unplacedChapterIds].sort((left, right) => left - right)
      const linkedEventIds = state.eventChapterPlacements.filter((item) => item.chapterId === chapterId).map((item) => item.eventId)
      if (linkedEventIds.length) {
        state.volumes.forEach((volume) => { volume.eventIds = volume.eventIds.filter((eventId) => !linkedEventIds.includes(eventId)) })
        if (volumeNumber === null) {
          state.eventChapterPlacements = state.eventChapterPlacements.filter((item) => item.chapterId !== chapterId)
        } else {
          const effectiveTarget = (await this.effectiveVolumes(state)).find((item) => item.volume === volumeNumber)
          if (!effectiveTarget) throw new AppError('INVALID_PROJECT_STATE', '章节所属篇卷不存在。', { recoverable: true })
          const target = await this.materializeVolume(state, effectiveTarget)
          target.eventIds.push(...linkedEventIds.filter((eventId) => !target.eventIds.includes(eventId)))
          target.updatedAt = new Date().toISOString()
        }
      }
      await this.saveState(state)
      return this.projectStatus(state, chapterId)
    })
  }

  async placeEventInChapter(eventId: string, chapterId: number): Promise<OutlinePlanningStatus> {
    await this.documents.chapter(chapterId)
    return this.serialize(async () => {
      const state = await this.state()
      await this.approvedEvent(eventId, this.stateSources.get(state)?.root)
      const snapshot = await this.totalSnapshot(state)
      await this.reconcileState(state, snapshot)
      const chapter = state.chapterPlacements.find((item) => item.chapterId === chapterId)
      if (!chapter) throw new AppError('CONFLICT', '请先把章节归入篇卷，再把事件放入该章。', { recoverable: true })
      const effectiveTarget = (await this.effectiveVolumes(state)).find((item) => item.volume === chapter.volume)
      if (!effectiveTarget) throw new AppError('INVALID_PROJECT_STATE', '章节所属篇卷不存在。', { recoverable: true })
      const target = await this.materializeVolume(state, effectiveTarget)
      const previous = state.eventChapterPlacements.find((item) => item.eventId === eventId)
      if (previous?.chapterId === chapterId) return this.projectStatus(state, chapterId)
      const now = new Date().toISOString()
      if (!state.assignments.some((item) => item.eventId === eventId)) state.assignments.push({ eventId, assignedAt: now })
      state.volumes.forEach((volume) => { volume.eventIds = volume.eventIds.filter((id) => id !== eventId) })
      target.eventIds.push(eventId)
      target.updatedAt = now
      state.eventChapterPlacements = state.eventChapterPlacements.filter((item) => item.eventId !== eventId)
      state.eventChapterPlacements.push({ eventId, chapterId, assignedAt: previous?.assignedAt || now, updatedAt: now })
      await this.saveState(state)
      return this.projectStatus(state, chapterId)
    })
  }

  async chapterEvents(chapterId: number): Promise<PlanningApprovedEvent[]> {
    const state = await this.state()
    const ids = state.eventChapterPlacements.filter((item) => item.chapterId === chapterId).map((item) => item.eventId)
    if (!ids.length) return []
    const events = new Map((await this.approvedEvents(this.stateSources.get(state)?.root)).map((item) => [item.id, item]))
    const missing = ids.filter((id) => !events.has(id))
    if (missing.length) throw new AppError('INVALID_PROJECT_STATE', '本章引用的正式事件已归档、缺失或损坏，请先在谋篇中核对。', { recoverable: true, details: { eventIds: missing } })
    return ids.map((id) => events.get(id)!)
  }

  async chapterVolumeContext(chapterId: number, statusSnapshot?: OutlinePlanningStatus): Promise<{ volume: number; title: string; content: string } | null> {
    if (statusSnapshot?.chapter?.chapterId !== undefined && statusSnapshot.chapter.chapterId !== chapterId)
      throw new AppError('CONFLICT', '章节规划在上下文读取期间发生变化，请重新预览。', { recoverable: true })
    const status = statusSnapshot ?? await this.status(chapterId)
    const volumeNumber = status.chapter?.volume
    if (!volumeNumber) return null
    const volume = status.volumes.find((item) => item.volume === volumeNumber)
    if (!volume) return null
    return { volume: volumeNumber, title: volume.title, content: (await this.documents.outline(volumeNumber)).content }
  }

  private async prepareStatusContext(
    state: OutlineState,
    shared?: {
      outlines: OutlineList
      chapterOutlines: Map<number, ChapterOutlineDocument>
      projection: UnifiedEventProjection | null
    },
    includeChapterContext = false
  ) {
    const outlineDocuments = shared?.outlines ?? await this.documents.outlines()
    const snapshot = await this.totalSnapshot(state, outlineDocuments.total?.content || '')
    const totalRevision = snapshot.revision
    const effectiveVolumes = await this.effectiveVolumes(state, outlineDocuments.volumes)
    const placedEventIds = new Set(effectiveVolumes.flatMap((item) => item.eventIds))
    const unplacedEventIds = state.assignments.map((item) => item.eventId).filter((id) => !placedEventIds.has(id))
    const totalReview = planningReview(
      state,
      'total',
      snapshot.content,
      state.assignments.map((item) => item.eventId),
      state.chapterPlacements.map((item) => item.chapterId),
      [
        `total-revision:${totalRevision}`,
        ...effectiveVolumes.map((item) => `volume:${item.volume}:${[...item.eventIds].sort().join(',')}`),
        ...state.chapterPlacements.map((item) => `chapter:${item.chapterId}:${item.volume}`)
      ],
      { volumeCount: effectiveVolumes.length, unplacedEventCount: unplacedEventIds.length }
    )
    const chapterIdsByVolume = new Map<number, number[]>()
    for (const item of state.chapterPlacements) {
      const list = chapterIdsByVolume.get(item.volume)
      if (list) list.push(item.chapterId)
      else chapterIdsByVolume.set(item.volume, [item.chapterId])
    }
    const volumeContentByNumber = new Map(outlineDocuments.volumes.map((item) => [item.volume, item.content]))
    const reviewedVolumes = effectiveVolumes.map((volume) => {
      const chapterIds = chapterIdsByVolume.get(volume.volume) ?? []
      const content = volumeContentByNumber.get(volume.volume) || ''
      return {
        ...volume,
        content,
        review: planningReview(state, volume.volume, content, volume.eventIds, chapterIds, [
          `volume-title:${volume.title}`,
          `volume-revision:${volume.revision}`
        ], {})
      }
    })
    const totalApproval = planningApproval(state, 'total', Boolean(snapshot.content.trim()), totalReview, undefined, undefined, hashText(JSON.stringify({ scope: 'total', content: snapshot.hash })))
    const volumes: OutlinePlanningVolume[] = reviewedVolumes.map(({ content, ...volume }) => ({
      ...volume,
      approval: planningApproval(state, volume.volume, Boolean(content.trim()), volume.review, totalApproval, totalApproval.fingerprint, hashText(JSON.stringify({ scope: volume.volume, title: volume.title, content: hashText(content) })))
    }))
    // 章纲在正式大纲结构里的父卷就是作者的显式归属。恢复或导入的旧稿可能还没有
    // 谋篇状态，此时按该归属回退，正文目录与章纲目录才会落在同一卷里。
    const placedChapterVolumes = new Map(state.chapterPlacements.map((item) => [item.chapterId, item.volume]))
    const knownVolumeNumbers = new Set(volumes.map((item) => item.volume))
    const explicitlyUnplaced = new Set(state.unplacedChapterIds ?? [])
    const effectiveChapterPlacements: Array<{ chapterId: number; volume: number }> = [...placedChapterVolumes]
      .map(([chapterId, volume]) => ({ chapterId, volume }))
    for (const entry of outlineDocuments.chapterOutlines ?? []) {
      const volume = entry.volume
      if (volume && knownVolumeNumbers.has(volume) && !placedChapterVolumes.has(entry.chapterId)
        && !explicitlyUnplaced.has(entry.chapterId)) {
        effectiveChapterPlacements.push({ chapterId: entry.chapterId, volume })
      }
    }
    const baseStatus: OutlinePlanningStatus = {
      totalRevision,
      totalOutlineExists: Boolean(snapshot.content.trim()),
      externalChangeDetected: snapshot.externalChange,
      totalReview,
      totalApproval,
      assignedEventIds: state.assignments.map((item) => item.eventId),
      unplacedEventIds,
      volumes,
      chapterPlacements: effectiveChapterPlacements,
      eventChapterPlacements: state.eventChapterPlacements.map(({ eventId, chapterId }) => ({ eventId, chapterId })),
      deletedVolumes: state.deletedVolumes ?? [],
      deletedPlannedChapters: state.deletedPlannedChapters ?? []
    }
    if (!includeChapterContext) {
      return {
        state,
        outlineDocuments,
        snapshot,
        totalRevision,
        totalApproval,
        volumes,
        effectiveChapterPlacements,
        baseStatus,
        sourceCtx: null as Awaited<ReturnType<OutlinePlanningService['sourceContext']>> | null,
        stateVolumeByChapter: null as Map<number, number> | null,
        placementByChapter: null as Map<number, { chapterId: number; volume: number }> | null,
        volumeByNumber: null as Map<number, OutlinePlanningVolume> | null,
        dependencyByChapter: null as Map<number, ChapterDependency> | null,
        contractByChapter: null as Map<number, NonNullable<OutlineState['chapterStoryContracts']>[number]> | null,
        confirmationByChapter: null as Map<number, ChapterConfirmation> | null,
        eventIdsByChapter: null as Map<number, string[]> | null
      }
    }

    const sourceCtx = await this.sourceContext(state, outlineDocuments)
    const stateVolumeByChapter = new Map<number, number>()
    for (const item of state.chapterPlacements) {
      if (!stateVolumeByChapter.has(item.chapterId)) stateVolumeByChapter.set(item.chapterId, item.volume)
    }
    const placementByChapter = new Map<number, { chapterId: number; volume: number }>()
    for (const item of effectiveChapterPlacements) {
      if (!placementByChapter.has(item.chapterId)) placementByChapter.set(item.chapterId, item)
    }
    const volumeByNumber = new Map(volumes.map((item) => [item.volume, item]))
    const dependencyByChapter = new Map<number, ChapterDependency>()
    for (const item of state.chapters) {
      if (!dependencyByChapter.has(item.chapterId)) dependencyByChapter.set(item.chapterId, item)
    }
    const contractByChapter = new Map<number, NonNullable<OutlineState['chapterStoryContracts']>[number]>()
    for (const item of state.chapterStoryContracts ?? []) {
      if (!contractByChapter.has(item.chapterId)) contractByChapter.set(item.chapterId, item)
    }
    const confirmationByChapter = new Map<number, ChapterConfirmation>()
    for (const item of state.chapterConfirmations) {
      if (!confirmationByChapter.has(item.chapterId)) confirmationByChapter.set(item.chapterId, item)
    }
    const eventIdsByChapter = new Map<number, string[]>()
    for (const item of state.eventChapterPlacements) {
      const list = eventIdsByChapter.get(item.chapterId)
      if (list) list.push(item.eventId)
      else eventIdsByChapter.set(item.chapterId, [item.eventId])
    }

    return {
      state,
      outlineDocuments,
      snapshot,
      totalRevision,
      totalApproval,
      volumes,
      effectiveChapterPlacements,
      baseStatus,
      sourceCtx,
      stateVolumeByChapter,
      placementByChapter,
      volumeByNumber,
      dependencyByChapter,
      contractByChapter,
      confirmationByChapter,
      eventIdsByChapter
    }
  }

  private evaluateChapterStatus(
    ctx: Awaited<ReturnType<OutlinePlanningService['prepareStatusContext']>>,
    chapterId: number,
    chapterContent: string,
    projection: UnifiedEventProjection | null
  ): NonNullable<OutlinePlanningStatus['chapter']> {
    const { state, snapshot, totalRevision, totalApproval } = ctx
    const dependency = ctx.dependencyByChapter!.get(chapterId)
    const placement = ctx.placementByChapter!.get(chapterId)
    const placedVolume = placement ? ctx.volumeByNumber!.get(placement.volume) : undefined
    const hasContent = Boolean(chapterContent.trim())
    const outlineHash = hashText(chapterContent)
    const legacyBaseline = hasContent && state.total.revision === 0 && snapshot.revision > 0
    const contentChangedOutsideApp = Boolean(dependency && dependency.outlineHash !== outlineHash)
    const basedOnTotalRevision = dependency?.basedOnTotalRevision ?? (legacyBaseline ? totalRevision : undefined)
    const volumeChanged = dependency?.volume !== placement?.volume
    const volumeStale = Boolean(placement && (
      !placedVolume || dependency?.basedOnVolumeRevision === undefined
      || dependency.basedOnVolumeRevision !== placedVolume.revision
      || placedVolume.externalChangeDetected
    ))
    const stateVolume = ctx.stateVolumeByChapter!.get(chapterId) ?? null
    const currentSources = this.sourcesForChapter(state, chapterId, stateVolume, ctx.sourceCtx!)
    const sourceReasons = dependency?.sources ? changedPlanningSources(dependency.sources, currentSources) : []
    const stale = hasContent && (dependency?.sources
      ? sourceReasons.length > 0 || contentChangedOutsideApp
      : (basedOnTotalRevision === undefined || basedOnTotalRevision !== totalRevision || snapshot.externalChange || contentChangedOutsideApp || volumeChanged || volumeStale))
    const record = ctx.contractByChapter!.get(chapterId)
    const contractCurrent = record && record.outlineHash === outlineHash && !changedPlanningSources(record.sources, currentSources).length
    const parsed = parseChapterOutline(chapterContent)
    const legacy = !record && Boolean(parsed.entryState || parsed.exitState || parsed.allowedFacts.length || parsed.forbiddenEvents.length)
    const audit = auditChapterOutline(chapterContent, 0, contractCurrent ? record.constraints : undefined)
    if (hasContent && !contractCurrent && !legacy) audit.issues = [{ code: 'STORY_CONTRACT_REQUIRED', level: 'error', message: record ? '故事章纲或其依据已变化，请重新准备并核对写作约束。' : '请准备并核对写作约束；故事章纲无需添加机器标签。' }]
    const upstreamIssue = totalApproval.status !== 'confirmed'
      ? { code: 'TOTAL_OUTLINE_UNCONFIRMED', level: 'error' as const, message: '请先确认当前总纲版本，再确认章纲。' }
      : placement && placedVolume?.approval.status !== 'confirmed'
        ? { code: 'VOLUME_OUTLINE_UNCONFIRMED', level: 'error' as const, message: '请先确认当前卷纲版本，再确认本章章纲。' }
        : null
    const chapterEventIds = ctx.eventIdsByChapter!.get(chapterId) ?? []
    const upstream = reviewRefinements({ chapterId, outlineHash, sources: currentSources,
      eventIds: chapterEventIds, approved: projection?.approved ?? [], history: state.upstreamReviewDecisions ?? [] })
    // Planned-event refinement is retained as optional provenance/navigation data.
    // It must not block confirming the chapter plan or starting prose in V3.
    const issues = [ ...audit.issues, ...(upstreamIssue ? [upstreamIssue] : []), ...sourceReasons.map(message => ({ code: 'PLANNING_SOURCE_CHANGED', level: 'error' as const, message })) ]
    const confirmation = ctx.confirmationByChapter!.get(chapterId)
    const confirmationCurrent = Boolean(confirmation && dependency
      && confirmation.outlineHash === outlineHash
      && (confirmation.sources ? changedPlanningSources(confirmation.sources, currentSources).length === 0 : confirmation.basedOnTotalRevision === totalRevision)
      && confirmation.basedOnVolumeRevision === dependency.basedOnVolumeRevision)
    const hasAuditErrors = audit.issues.some((item) => item.level === 'error')
    const reviewStatus: ChapterOutlineReview['status'] = !hasContent
      ? 'missing'
      : hasAuditErrors
        ? 'needs-changes'
        : confirmationCurrent && !stale
          ? 'confirmed'
          : stale || confirmation
            ? 'stale'
            : 'ready'
    const contractVersion = confirmationCurrent && !stale && !hasAuditErrors && confirmation ? {
      ...(contractCurrent ? { storyConstraints: structuredClone(record.constraints) } : {}),
      totalFingerprint: totalApproval.fingerprint,
      ...(placedVolume ? { volumeFingerprint: placedVolume.approval.fingerprint } : {}),
      outlineHash: confirmation.outlineHash,
      eventIds: [],
      confirmedAt: confirmation.confirmedAt,
      fingerprint: hashText(JSON.stringify({
        chapterId,
        totalFingerprint: totalApproval.fingerprint,
        volumeFingerprint: placedVolume?.approval.fingerprint || '',
        outlineHash: confirmation.outlineHash,
        eventIds: [],
        sources: currentSources,
        ...(contractCurrent ? { storyConstraints: record.constraints } : {}),
        confirmedAt: confirmation.confirmedAt
      }))
    } : undefined
    return {
      chapterId,
      hasContent,
      ...(placement ? { volume: placement.volume, volumeRevision: placedVolume?.revision } : {}),
      ...(basedOnTotalRevision !== undefined ? { basedOnTotalRevision } : {}),
      ...(dependency?.basedOnVolumeRevision !== undefined ? { basedOnVolumeRevision: dependency.basedOnVolumeRevision } : {}),
      stale,
      reason: !hasContent ? 'missing' : (!dependency && !legacyBaseline) || contentChangedOutsideApp ? 'untracked' : stale ? 'upstream-changed' : 'current',
      review: {
        status: reviewStatus,
        canConfirm: hasContent && !stale && !hasAuditErrors && !upstreamIssue,
        ...(upstream.findings.length || upstream.history.length ? { upstream } : {}),
        issues,
        metrics: audit.metrics,
        ...(confirmation ? { confirmedAt: confirmation.confirmedAt } : {})
      },
      ...(contractVersion ? { contractVersion } : {})
    }
  }

  private async projectStatus(state: OutlineState, chapterId?: number, shared?: {
    outlines: OutlineList
    chapterOutlines: Map<number, ChapterOutlineDocument>
    projection: UnifiedEventProjection | null
  }): Promise<OutlinePlanningStatus> {
    const ctx = await this.prepareStatusContext(state, shared, Boolean(chapterId))
    if (!chapterId) return ctx.baseStatus
    const [chapter, projection] = await Promise.all([
      shared?.chapterOutlines.get(chapterId) ?? this.documents.chapterOutline(chapterId),
      shared && 'projection' in shared ? Promise.resolve(shared.projection) : this.unifiedProjection(this.stateSources.get(state)?.root)
    ])
    return {
      ...ctx.baseStatus,
      chapter: this.evaluateChapterStatus(ctx, chapterId, chapter.content, projection)
    }
  }

  private async approvedEvent(eventId: string, expectedRoot?: string): Promise<PlanningApprovedEvent> {
    const unified = await this.unifiedProjection(expectedRoot)
    if (unified) {
      const event = unified.approved.find((item) => item.eventId === eventId)
      if (event) return projectedPlanningEvent(event)
      if (unified.candidates.some((item) => item.eventId === eventId)) {
        throw new AppError('CONFLICT', '事件仍是候选，必须先确认入库才能参与谋篇。', { recoverable: true })
      }
      if (unified.archived.some((item) => item.lifecycle.eventId === eventId)) {
        throw new AppError('CONFLICT', '事件已归档，恢复后才能参与谋篇。', { recoverable: true })
      }
      throw new AppError('NOT_FOUND', '要分配的事件不存在。', { recoverable: true })
    }
    const event = (await this.research.listEvents()).events.find((item) => item.id === eventId)
    if (expectedRoot && await this.projects.currentPath() !== expectedRoot) throw new AppError('CONFLICT', '作品已切换，请重新操作。', { recoverable: true })
    if (!event) throw new AppError('NOT_FOUND', '要分配的事件不存在。', { recoverable: true })
    if (event.status !== 'approved') throw new AppError('CONFLICT', '事件仍是候选，必须先确认入库才能参与谋篇。', { recoverable: true })
    return event
  }

  private async approvedEvents(expectedRoot?: string): Promise<PlanningApprovedEvent[]> {
    const unified = await this.unifiedProjection(expectedRoot)
    if (unified) return unified.approved.map(projectedPlanningEvent)
    const events = (await this.research.listEvents()).events.filter((item) => item.status === 'approved')
    if (expectedRoot && await this.projects.currentPath() !== expectedRoot) throw new AppError('CONFLICT', '作品已切换，请重新操作。', { recoverable: true })
    return events
  }

  private async unifiedProjection(expectedRoot?: string): Promise<UnifiedEventProjection | null> {
    const projection = await this.unifiedEvents?.read() ?? null
    if (expectedRoot && await this.projects.currentPath() !== expectedRoot) throw new AppError('CONFLICT', '作品已切换，请重新操作。', { recoverable: true })
    return projection
  }

  private async effectiveVolumes(state: OutlineState, existingOutlines?: VolumeOutline[]): Promise<EffectiveVolume[]> {
    const existing = existingOutlines ?? (await this.documents.outlineTree()).volumes
    const planned = new Map(state.volumes.map((item) => [item.volume, item]))
    const deletedVolumes = new Set((state.deletedVolumes ?? []).map((item) => item.volume))
    const numbers = new Set([...state.volumes.map((item) => item.volume), ...existing.map((item) => item.volume)])
    return [...numbers].filter((volume) => !deletedVolumes.has(volume)).sort((left, right) => left - right).map((volume) => {
      const stored = planned.get(volume)
      const legacy = existing.find((item) => item.volume === volume)
      const snapshot = volumeSnapshot(stored, legacy?.content || '')
      return {
        volume,
        title: stored?.title || legacy?.title || `第${volume}卷`,
        eventIds: [...(stored?.eventIds || [])],
        origin: stored ? 'planned' : 'existing-outline',
        revision: snapshot.revision,
        outlineExists: Boolean((legacy?.content || '').trim()),
        externalChangeDetected: snapshot.externalChange
      }
    })
  }

  private async materializeVolume(state: OutlineState, volume: EffectiveVolume): Promise<PlannedVolume> {
    const content = (await this.documents.outline(volume.volume)).content
    const existing = state.volumes.find((item) => item.volume === volume.volume)
    const snapshot = volumeSnapshot(existing, content)
    const now = new Date().toISOString()
    if (existing) {
      if (existing.revision !== snapshot.revision || existing.outlineHash !== snapshot.hash) {
        existing.revision = snapshot.revision
        existing.outlineHash = snapshot.hash
        existing.updatedAt = now
      }
      return existing
    }
    const created: PlannedVolume = {
      volume: volume.volume,
      title: volume.title,
      eventIds: [...volume.eventIds],
      revision: snapshot.revision,
      outlineHash: snapshot.hash,
      createdAt: now,
      updatedAt: now
    }
    state.volumes.push(created)
    return created
  }

  private async totalSnapshot(state: OutlineState, providedContent?: string): Promise<{ content: string; hash: string; revision: number; externalChange: boolean }> {
    const content = providedContent === undefined ? (await this.documents.outline('total')).content : providedContent
    const hash = hashText(content)
    if (state.total.revision === 0) return { content, hash, revision: content.trim() ? 1 : 0, externalChange: false }
    const externalChange = state.total.hash !== hash
    return { content, hash, revision: externalChange ? state.total.revision + 1 : state.total.revision, externalChange }
  }

  private async reconcileState(state: OutlineState, snapshot: { hash: string; revision: number; externalChange: boolean }): Promise<void> {
    const needsLegacyBaseline = state.total.revision === 0 && snapshot.revision > 0
    reconcileTotal(state, snapshot)
    if (!needsLegacyBaseline) return
    const existing = await this.documents.chapterOutlines()
    for (const chapter of existing) {
      if (!chapter.content.trim() || state.chapters.some((item) => item.chapterId === chapter.chapterId)) continue
      state.chapters.push({
        chapterId: chapter.chapterId,
        basedOnTotalRevision: snapshot.revision,
        outlineHash: hashText(chapter.content),
        savedAt: new Date().toISOString()
      })
    }
  }

  private async state(): Promise<OutlineState> {
    const root = await this.projects.currentPath()
    if (!this.formalStates || !await this.formalStates.active(root)) {
      throw new AppError('FEATURE_UNAVAILABLE', '谋篇工作流需要 SQLite 正式数据源；当前作品尚未完成格式改造。', { recoverable: true })
    }
    if (!await this.formalStates.outlinePlanningStateReady(root)) {
      throw new AppError('FEATURE_UNAVAILABLE', '谋篇工作流尚未完成格式改造，请先执行一次性作品改造。', { recoverable: true })
    }
    const formal = await this.formalStates.outlinePlanningState(root)
    let state: OutlineState
    try { state = normalizeState(JSON.parse(formal.content)) }
    catch (error) {
      if (error instanceof AppError) throw error
      throw new AppError('INVALID_PROJECT_STATE', 'SQLite 中的谋篇工作流损坏，已停止写入。', { recoverable: false })
    }
    this.stateSources.set(state, { root, contentHash: formal.contentHash })
    return state
  }

  private async saveState(state: OutlineState): Promise<void> {
    const source = this.stateSources.get(state)
    const root = source?.root ?? await this.projects.currentPath()
    if (await this.projects.currentPath() !== root) throw new AppError('CONFLICT', '作品已切换，未写入上一部作品的谋篇状态。', { recoverable: true })
    if (!this.formalStates || !await this.formalStates.active(root) || !await this.formalStates.outlinePlanningStateReady(root)) {
      throw new AppError('FEATURE_UNAVAILABLE', '谋篇工作流需要先完成 SQLite 格式改造，未写入旧作品文件。', { recoverable: true })
    }
    const content = JSON.stringify(state)
    const expectedContentHash = source?.contentHash ?? hashText(content)
    const saved = await this.formalStates.replaceOutlinePlanningState(root, expectedContentHash, content)
    this.stateSources.set(state, { root, contentHash: saved.contentHash })
  }

  private async serialize<T>(operation: () => Promise<T>): Promise<T> {
    const previous = this.mutationQueue
    let release = (): void => undefined
    this.mutationQueue = new Promise<void>((resolve) => { release = resolve })
    await previous
    try { return await operation() } finally { release() }
  }
}

function reconcileTotal(state: OutlineState, snapshot: { hash: string; revision: number; externalChange: boolean }): void {
  if (state.total.revision === snapshot.revision && !snapshot.externalChange && state.total.hash === snapshot.hash) return
  state.total.revision = snapshot.revision
  state.total.hash = snapshot.hash
  state.total.updatedAt = new Date().toISOString()
}

function planningReview(
  state: OutlineState,
  scope: OutlineVolume,
  content: string,
  eventIds: string[],
  chapterIds: number[],
  structureKeys: string[],
  extra: { volumeCount?: number; unplacedEventCount?: number }
): PlanningOutlineReview {
  const sortedEventIds = [...eventIds].sort()
  const sortedChapterIds = [...chapterIds].sort((left, right) => left - right)
  const audit = auditPlanningOutline({
    scope: scope === 'total' ? 'total' : 'volume',
    content,
    eventCount: sortedEventIds.length,
    chapterCount: sortedChapterIds.length,
    ...extra
  })
  const fingerprint = hashText(JSON.stringify({
    scope,
    outlineHash: hashText(content),
    eventIds: sortedEventIds,
    chapterIds: sortedChapterIds,
    structureKeys: [...structureKeys].sort()
  }))
  const issueCodes = audit.issues.map((item) => item.code).sort()
  const acknowledgement = state.outlineReviewAcknowledgements.find((item) => item.scope === scope)
  const acknowledged = Boolean(acknowledgement
    && acknowledgement.fingerprint === fingerprint
    && sameStrings(acknowledgement.issueCodes, issueCodes))
  return {
    scope,
    status: issueCodes.length ? acknowledged ? 'acknowledged' : 'attention' : 'clear',
    issues: audit.issues,
    metrics: audit.metrics,
    fingerprint,
    ...(acknowledged ? { acknowledgedAt: acknowledgement?.acknowledgedAt } : {})
  }
}

function planningApproval(
  state: OutlineState,
  scope: OutlineVolume,
  hasContent: boolean,
  review: PlanningOutlineReview,
  totalApproval?: PlanningOutlineApproval,
  totalFingerprint?: string,
  approvalFingerprint = review.fingerprint
): PlanningOutlineApproval {
  const confirmation = state.planningConfirmations.find((item) => item.scope === scope)
  const reviewReady = review.status === 'clear' || review.status === 'acknowledged'
  const parentReady = scope === 'total' || totalApproval?.status === 'confirmed'
  const current = Boolean(confirmation
    && confirmation.fingerprint === approvalFingerprint
    && (scope === 'total' || confirmation.basedOnTotalFingerprint === totalFingerprint)
    && parentReady)
  const status: PlanningOutlineApproval['status'] = !hasContent
    ? 'missing'
    : current
      ? 'confirmed'
      : confirmation
        ? 'stale'
        : !reviewReady
          ? 'needs-review'
          : !parentReady
            ? 'blocked'
            : 'ready'
  const reason = status === 'missing'
    ? '请先保存当前大纲正文。'
    : status === 'needs-review'
      ? '请先处理或标记当前预审提示，再正式确认。'
      : status === 'blocked'
        ? '请先确认当前总纲版本。'
        : status === 'stale'
          ? '大纲正文或层级结构已经变化，请重新核对并确认。'
          : status === 'confirmed'
            ? '当前正文与层级结构已经正式确认。'
            : '当前版本可以正式确认。'
  return {
    scope,
    status,
    canConfirm: hasContent && reviewReady && parentReady && !current,
    reason,
    fingerprint: approvalFingerprint,
    ...(current ? { confirmedAt: confirmation?.confirmedAt } : {})
  }
}

function normalizeState(value: unknown): OutlineState {
  if (!value || typeof value !== 'object') throw corruptState()
  const candidate = value as Partial<OutlineState>
  if (candidate.version !== 1 || !candidate.total || typeof candidate.total !== 'object') throw corruptState()
  const records = candidate.chapterStoryContracts
  if (records !== undefined) {
    if (!Array.isArray(records) || records.length > 50_000 || new Set(records.map(r => r?.chapterId)).size !== records.length) throw corruptState()
    for (const r of records) {
      if (!r || !Number.isSafeInteger(r.chapterId) || r.chapterId < 1 || r.chapterId > 1_000_000 || !/^[a-f0-9]{64}$/.test(r.outlineHash)) throw corruptState()
      assertPlanningSources(r.sources)
      try { decodeChapterStoryConstraints(r.constraints) } catch { throw corruptState() }
    }
  }
  const revision = Number(candidate.total.revision)
  const manuscriptStarts = candidate.manuscriptStarts === undefined ? [] : candidate.manuscriptStarts
  if (!Array.isArray(manuscriptStarts) || !manuscriptStarts.every(item => item
    && Number.isSafeInteger(item.chapterId) && item.chapterId > 0 && item.chapterId <= 1_000_000
    && typeof item.revision === 'string' && /^[a-f0-9]{64}$/.test(item.revision)
    && (item.volume === null || (Number.isInteger(item.volume) && item.volume > 0 && item.volume <= 1_000))
    && typeof item.completed === 'boolean')
    || new Set(manuscriptStarts.map(item => item.chapterId)).size !== manuscriptStarts.length) throw corruptState()
  if (!Array.isArray(candidate.assignments) || !candidate.assignments.every((item) => item && typeof item.eventId === 'string' && typeof item.assignedAt === 'string')) throw corruptState()
  const rawVolumes = candidate.volumes === undefined ? [] : candidate.volumes
  if (!Array.isArray(rawVolumes) || !rawVolumes.every((item) => (
    item && Number.isInteger(item.volume) && item.volume > 0 && item.volume <= 1_000
    && typeof item.title === 'string' && item.title.trim().length > 0 && item.title.length <= 120
    && Array.isArray(item.eventIds) && item.eventIds.every((id) => typeof id === 'string' && id.length > 0)
    && (item.revision === undefined || (Number.isInteger(item.revision) && item.revision >= 0))
    && (item.outlineHash === undefined || typeof item.outlineHash === 'string')
    && typeof item.createdAt === 'string' && typeof item.updatedAt === 'string'
  ))) throw corruptState()
  if (new Set(rawVolumes.map((item) => item.volume)).size !== rawVolumes.length) throw corruptState()
  const rawPlacements = candidate.chapterPlacements === undefined ? [] : candidate.chapterPlacements
  if (!Array.isArray(rawPlacements) || !rawPlacements.every((item) => (
    item && Number.isInteger(item.chapterId) && item.chapterId > 0
    && Number.isInteger(item.volume) && item.volume > 0 && item.volume <= 1_000
    && typeof item.assignedAt === 'string' && typeof item.updatedAt === 'string'
  ))) throw corruptState()
  if (new Set(rawPlacements.map((item) => item.chapterId)).size !== rawPlacements.length) throw corruptState()
  const rawEventChapterPlacements = candidate.eventChapterPlacements === undefined ? [] : candidate.eventChapterPlacements
  if (!Array.isArray(rawEventChapterPlacements) || !rawEventChapterPlacements.every((item) => (
    item && typeof item.eventId === 'string' && item.eventId.length > 0
    && Number.isInteger(item.chapterId) && item.chapterId > 0
    && typeof item.assignedAt === 'string' && typeof item.updatedAt === 'string'
  ))) throw corruptState()
  if (new Set(rawEventChapterPlacements.map((item) => item.eventId)).size !== rawEventChapterPlacements.length) throw corruptState()
  if (!Array.isArray(candidate.chapters) || !candidate.chapters.every((item) => (
    item && Number.isInteger(item.chapterId) && item.chapterId > 0 && Number.isInteger(item.basedOnTotalRevision)
    && (item.volume === undefined || (Number.isInteger(item.volume) && item.volume > 0 && item.volume <= 1_000))
    && (item.basedOnVolumeRevision === undefined || (Number.isInteger(item.basedOnVolumeRevision) && item.basedOnVolumeRevision >= 0))
    && typeof item.outlineHash === 'string' && typeof item.savedAt === 'string'
  ))) throw corruptState()
  const assignments = candidate.assignments as OutlineAssignment[]
  const volumes = rawVolumes.map((item) => ({ ...item, revision: item.revision ?? 0, outlineHash: item.outlineHash ?? hashText('') })) as PlannedVolume[]
  const chapterPlacements = rawPlacements as ChapterPlacement[]
  const eventChapterPlacements = rawEventChapterPlacements as EventChapterPlacement[]
  const chapters = candidate.chapters as ChapterDependency[]
  for (const item of chapters) if (item.sources !== undefined) assertPlanningSources(item.sources)
  if (candidate.upstreamReviewDecisions !== undefined) assertUpstreamReviewHistory(candidate.upstreamReviewDecisions)
  const rawConfirmations = candidate.chapterConfirmations === undefined ? [] : candidate.chapterConfirmations
  if (!Array.isArray(rawConfirmations) || !rawConfirmations.every((item) => (
    item && Number.isInteger(item.chapterId) && item.chapterId > 0
    && typeof item.outlineHash === 'string' && /^[a-f0-9]{64}$/.test(item.outlineHash)
    && Number.isInteger(item.basedOnTotalRevision) && item.basedOnTotalRevision >= 0
    && (item.basedOnVolumeRevision === undefined || (Number.isInteger(item.basedOnVolumeRevision) && item.basedOnVolumeRevision >= 0))
    && typeof item.confirmedAt === 'string' && !Number.isNaN(Date.parse(item.confirmedAt))
  ))) throw corruptState()
  for (const item of rawConfirmations) if (item.sources !== undefined) assertPlanningSources(item.sources)
  const chapterConfirmations = rawConfirmations.map((item) => ({
    chapterId: item.chapterId,
    outlineHash: item.outlineHash,
    basedOnTotalRevision: item.basedOnTotalRevision,
    ...(item.sources ? { sources: item.sources } : {}),
    ...(item.basedOnVolumeRevision !== undefined ? { basedOnVolumeRevision: item.basedOnVolumeRevision } : {}),
    confirmedAt: item.confirmedAt
  })) as ChapterConfirmation[]
  if (new Set(chapterConfirmations.map((item) => item.chapterId)).size !== chapterConfirmations.length) throw corruptState()
  const rawAcknowledgements = candidate.outlineReviewAcknowledgements === undefined ? [] : candidate.outlineReviewAcknowledgements
  if (!Array.isArray(rawAcknowledgements) || !rawAcknowledgements.every((item) => (
    item && (item.scope === 'total' || (Number.isInteger(item.scope) && item.scope > 0 && item.scope <= 1_000))
    && typeof item.fingerprint === 'string' && /^[a-f0-9]{64}$/.test(item.fingerprint)
    && Array.isArray(item.issueCodes) && item.issueCodes.length > 0
    && item.issueCodes.every((code) => typeof code === 'string' && /^[A-Z][A-Z0-9_]{0,63}$/.test(code))
    && new Set(item.issueCodes).size === item.issueCodes.length
    && typeof item.acknowledgedAt === 'string' && !Number.isNaN(Date.parse(item.acknowledgedAt))
  ))) throw corruptState()
  const outlineReviewAcknowledgements = rawAcknowledgements.map((item) => ({ ...item, issueCodes: [...item.issueCodes].sort() })) as PlanningReviewAcknowledgement[]
  if (new Set(outlineReviewAcknowledgements.map((item) => String(item.scope))).size !== outlineReviewAcknowledgements.length) throw corruptState()
  const rawPlanningConfirmations = candidate.planningConfirmations === undefined ? [] : candidate.planningConfirmations
  if (!Array.isArray(rawPlanningConfirmations) || !rawPlanningConfirmations.every((item) => (
    item && (item.scope === 'total' || (Number.isInteger(item.scope) && item.scope > 0 && item.scope <= 1_000))
    && typeof item.fingerprint === 'string' && /^[a-f0-9]{64}$/.test(item.fingerprint)
    && (item.scope === 'total'
      ? item.basedOnTotalFingerprint === undefined
      : typeof item.basedOnTotalFingerprint === 'string' && /^[a-f0-9]{64}$/.test(item.basedOnTotalFingerprint))
    && typeof item.confirmedAt === 'string' && !Number.isNaN(Date.parse(item.confirmedAt))
  ))) throw corruptState()
  const planningConfirmations = rawPlanningConfirmations as PlanningConfirmation[]
  if (new Set(planningConfirmations.map((item) => String(item.scope))).size !== planningConfirmations.length) throw corruptState()
  if (new Set(chapters.map((item) => item.chapterId)).size !== chapters.length) throw corruptState()
  if (chapterConfirmations.some((item) => !chapters.some((chapter) => chapter.chapterId === item.chapterId))) throw corruptState()
  const assignedEventIds = assignments.map((item) => item.eventId)
  if (new Set(assignedEventIds).size !== assignedEventIds.length) throw corruptState()
  const placedEventIds = volumes.flatMap((item) => item.eventIds)
  if (new Set(placedEventIds).size !== placedEventIds.length || placedEventIds.some((id) => !assignedEventIds.includes(id))) throw corruptState()
  const chapterIds = new Set(chapterPlacements.map((item) => item.chapterId))
  if (eventChapterPlacements.some((item) => !assignedEventIds.includes(item.eventId) || !placedEventIds.includes(item.eventId) || !chapterIds.has(item.chapterId))) throw corruptState()
  const eventVolume = new Map(volumes.flatMap((volume) => volume.eventIds.map((eventId) => [eventId, volume.volume] as const)))
  const chapterVolume = new Map(chapterPlacements.map((item) => [item.chapterId, item.volume]))
  if (eventChapterPlacements.some((item) => eventVolume.get(item.eventId) !== chapterVolume.get(item.chapterId))) throw corruptState()
  const rawDeletedVolumes = candidate.deletedVolumes === undefined ? [] : candidate.deletedVolumes
  if (!Array.isArray(rawDeletedVolumes) || !rawDeletedVolumes.every((item) => (
    item && Number.isInteger(item.volume) && item.volume > 0 && item.volume <= 1_000
    && typeof item.title === 'string' && item.title.trim().length > 0 && item.title.length <= 120
    && typeof item.deletedAt === 'string' && !Number.isNaN(Date.parse(item.deletedAt))
  ))) throw corruptState()
  const deletedVolumes = rawDeletedVolumes as DeletedOutlineVolume[]
  if (new Set(deletedVolumes.map((item) => item.volume)).size !== deletedVolumes.length) throw corruptState()
  const rawDeletedPlannedChapters = candidate.deletedPlannedChapters === undefined ? [] : candidate.deletedPlannedChapters
  if (!Array.isArray(rawDeletedPlannedChapters) || !rawDeletedPlannedChapters.every((item) => (
    item && Number.isInteger(item.chapterId) && item.chapterId > 0 && item.chapterId <= 1_000_000
    && (item.volume === null || (Number.isInteger(item.volume) && item.volume > 0 && item.volume <= 1_000))
    && typeof item.title === 'string' && item.title.length <= 200
    && typeof item.deletedAt === 'string' && !Number.isNaN(Date.parse(item.deletedAt))
  ))) throw corruptState()
  const deletedPlannedChapters = rawDeletedPlannedChapters as DeletedPlannedChapter[]
  if (new Set(deletedPlannedChapters.map((item) => item.chapterId)).size !== deletedPlannedChapters.length) throw corruptState()
  const rawUnplacedChapterIds = candidate.unplacedChapterIds === undefined ? [] : candidate.unplacedChapterIds
  if (!Array.isArray(rawUnplacedChapterIds) || rawUnplacedChapterIds.length > 50_000 || !rawUnplacedChapterIds.every((id) => (
    Number.isInteger(id) && id > 0 && id <= 1_000_000
  ))) throw corruptState()
  const unplacedChapterIds = [...new Set(rawUnplacedChapterIds)].sort((left, right) => left - right)
  return {
    version: 1,
    total: {
      revision: Number.isInteger(revision) && revision >= 0 ? revision : 0,
      hash: typeof candidate.total.hash === 'string' ? candidate.total.hash : '',
      ...(typeof candidate.total.updatedAt === 'string' ? { updatedAt: candidate.total.updatedAt } : {})
    },
    assignments,
    volumes,
    chapterPlacements,
    manuscriptStarts,
    eventChapterPlacements,
    chapters,
    chapterConfirmations,
    ...(records !== undefined ? { chapterStoryContracts: records } : {}),
    outlineReviewAcknowledgements,
    planningConfirmations,
    deletedVolumes,
    deletedPlannedChapters,
    unplacedChapterIds,
    ...(candidate.upstreamReviewDecisions !== undefined ? { upstreamReviewDecisions: candidate.upstreamReviewDecisions } : {}),
    ...(candidate.formalSkeleton !== undefined ? { formalSkeleton: candidate.formalSkeleton } : {}),
    ...(candidate.chapterEventOutputs !== undefined ? { chapterEventOutputs: candidate.chapterEventOutputs } : {})
  }
}

function volumeSnapshot(volume: PlannedVolume | undefined, content: string): { hash: string; revision: number; externalChange: boolean } {
  const hash = hashText(content)
  if (!volume || volume.revision === 0) return { hash, revision: content.trim() ? 1 : 0, externalChange: false }
  const externalChange = volume.outlineHash !== hash
  return { hash, revision: externalChange ? volume.revision + 1 : volume.revision, externalChange }
}

function corruptState(): AppError {
  return new AppError('INVALID_PROJECT_STATE', '大纲版本账本结构无效，已停止写入以保护现有总纲与章纲。', { recoverable: true })
}

function hashText(value: string): string {
  return createHash('sha256').update(value.replace(/\r\n?/g, '\n'), 'utf8').digest('hex')
}

function projectedPlanningEvent(item: ProjectedStoryEvent): PlanningApprovedEvent {
  return {
    id: item.eventId,
    time: item.content.time,
    characters: [...item.content.characters],
    location: item.content.location,
    event: item.content.event,
    ...(item.content.result !== undefined ? { result: item.content.result } : {}),
    evidenceRefs: item.content.evidenceRefs.map((reference) => ({ ...reference })),
    confidence: item.content.confidence,
    status: 'approved',
    createdAt: item.createdAt,
    approvedAt: item.createdAt,
    ...(item.content.title !== undefined ? { title: item.content.title } : {}),
    versionId: item.versionId,
    phase: item.phase,
    granularity: item.granularity
  }
}

function volumeTitleKey(value: string): string {
  return value.trim().normalize('NFKC').toLocaleLowerCase('zh-CN')
}

function bumpTotalRevision(state: OutlineState): void {
  state.total.revision = Math.max(1, state.total.revision + 1)
  state.total.updatedAt = new Date().toISOString()
}


function sameStrings(left: string[], right: string[]): boolean {
  return left.length === right.length && left.every((value, index) => value === right[index])
}

