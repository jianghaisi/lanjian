import { createHash } from 'node:crypto'
import { AppError } from '../../../core/errors/app-error'
import { renderPlanningChapterDetail } from '../domain/planning-chapter-detail'
import type { AiTask, BookProfile, ContextBudgetPreferences, OutlinePlanningStatus, PlanningChapterDetailEntry, PlanningChapterDetailVolumeProposal, PlanningPackageProposal, PlanningPlannedEvent } from '../../../../contracts/index'
import { renderPlanningTotalOutline, renderPlanningVolumeOutline } from './planning-package-service'
import { completeStoryOutline } from './story-outline-review'
import { creativePolicyRun, type CaptureCreativePolicy } from '../../writing-plugins/domain/creative-policy'
import { policyRecords } from '@lanjian/writing-plugin-contracts'
import { TransientGenerationPreviewStore, type GenerationPreview } from '../../assistant/application/transient-generation-preview'

type TextGenerator = { captureRun?: (tasks: AiTask[]) => Promise<TextGenerator>; outputTokensFor?: (task: AiTask) => Promise<number>; outputBudgetFor?: (task: AiTask) => Promise<{ tokens: number; declared: boolean }>; complete: (instruction: string, draft?: string, systemContext?: string, task?: AiTask, signal?: AbortSignal) => Promise<{ content: string }>; streamComplete?: (instruction: string, draft?: string, systemContext?: string, task?: AiTask, signal?: AbortSignal, modelOverride?: string, onDelta?: (delta: string, content: string) => void | Promise<void>) => Promise<{ content: string }> }
type PackagePort = {
  get: () => Promise<PlanningPackageProposal | null>
  storeChapterDetail: (proposalId: string, detail: PlanningChapterDetailVolumeProposal) => Promise<PlanningPackageProposal>
}
type PlanningPort = { status: () => Promise<OutlinePlanningStatus> }
type WorkspacePort = {
  bookProfile: () => Promise<BookProfile>
  effectivePrompt?: (task: AiTask) => Promise<string>
  authorPrompt?: (task: AiTask) => Promise<string>
  contextBudgetPreferences?: () => Promise<ContextBudgetPreferences>
}
export type ChapterDetailProgress = (completed: number, total: number, message: string) => void
/** 每批完成后回调已累积的章节，用于“部分卷候选”落盘；失败时已完成批次不再丢失。 */
export type ChapterDetailBatchSink = (detail: PlanningChapterDetailVolumeProposal) => Promise<void>

/** 取不到本次真实输出预算时的兜底值（与 `CREATIVE_OUTPUT_BUDGETS.chapterOutline` 一致）。 */
export const CHAPTER_OUTLINE_OUTPUT_TOKENS = 8_192
/** 只用一半预算给正文，其余留给 JSON 字段、节拍与复核。 */
const OUTPUT_PROSE_SHARE = 0.5
/** 中文按保守估计折算字符：1 token 不超过 0.8 字。 */
const CONSERVATIVE_CHARS_PER_TOKEN = 0.8
/** 每章除正文外的 JSON 结构（节拍、允许事实、禁止事件、伏笔）预留字符。 */
const CHAPTER_JSON_RESERVE_CHARS = 220
export const CHAPTER_DETAIL_MIN_BATCH = 1
export const CHAPTER_DETAIL_MAX_BATCH = 10

/** 单章章纲的目标字数：约为正文目标的十分之一。 */
export function chapterOutlineProseChars(targetWordsPerChapter: number): number {
  const words = Number.isFinite(targetWordsPerChapter) ? targetWordsPerChapter : 0
  return Math.max(1, Math.ceil(words / 10))
}

/**
 * 每批可安全生成的章数：按本次 `chapterOutline` 的真实输出预算折算保守字数容量。
 * 预算由模型配置决定（型号声明优先，未声明时按任务预算），不是写死的 8192。
 * 只把一半预算留给正文，单章预算 = 目标章纲字数 + JSON 结构预留，结果限制在 1 到 10 章。
 */
export function chapterDetailBatchSize(targetWordsPerChapter: number, outputTokens = CHAPTER_OUTLINE_OUTPUT_TOKENS): number {
  const budgetChars = Math.floor(outputTokens * OUTPUT_PROSE_SHARE * CONSERVATIVE_CHARS_PER_TOKEN)
  const perChapter = chapterOutlineProseChars(targetWordsPerChapter) + CHAPTER_JSON_RESERVE_CHARS
  const capacity = Math.floor(budgetChars / perChapter)
  return Math.min(CHAPTER_DETAIL_MAX_BATCH, Math.max(CHAPTER_DETAIL_MIN_BATCH, capacity))
}

export class ChapterDetailService {
  constructor(private readonly ai: TextGenerator, private readonly packages: PackagePort, private readonly planning: PlanningPort, private readonly workspace: WorkspacePort, private readonly now = () => new Date(), private readonly capturePolicy: CaptureCreativePolicy = async () => creativePolicyRun(), private readonly previews = new TransientGenerationPreviewStore()) {}

  /**
   * 直接从已采用并正式确认的本卷卷纲生成整卷详细章纲：不需要预先生成全书章节骨架，
   * 卷内章数取 `BookProfile.chaptersPerVolume`，按输出预算分批请求，跨批承接上一章结果。
   */
  async generate(proposalId: string, volumeOrder: number, signal?: AbortSignal, onProgress?: ChapterDetailProgress, operation?: { id: string; workItemId: string }, sink?: ChapterDetailBatchSink, mode: 'continue' | 'overwrite' = 'continue'): Promise<PlanningPackageProposal> {
    const [proposal, status, profile, effectivePrompt] = await Promise.all([
      this.packages.get(), this.planning.status(), this.workspace.bookProfile(),
      this.workspace.authorPrompt?.('chapterOutline') ?? this.workspace.effectivePrompt?.('chapterOutline') ?? Promise.resolve('')
    ])
    if (!proposal || proposal.id !== proposalId) throw new AppError('NOT_FOUND', '当前作品没有可生成详细章纲的谋篇候选。', { recoverable: true })
    const volume = assertReady(proposal, status, volumeOrder, profile)
    const ai = this.ai.captureRun ? await this.ai.captureRun(['chapterOutline']) : this.ai
    this.beginPreview(operation, ai)
    const policy = await this.capturePolicy(), methods = policy.resolve('chapter-outline')
    const sources = [...methods, ...policy.resolve('outline-review')]
    const repairAttempts = this.workspace.contextBudgetPreferences ? (await this.workspace.contextBudgetPreferences()).structuredRepairAttempts : 1
    const proseChars = chapterOutlineProseChars(profile.targetWordsPerChapter)
    const outputTokens = await this.outputCapacity()
    const batchSize = chapterDetailBatchSize(profile.targetWordsPerChapter, outputTokens)
    const chapterCount = profile.chaptersPerVolume
    const firstChapter = (volumeOrder - 1) * chapterCount + 1
    const batches = Math.ceil(chapterCount / batchSize)
    // 接着生成：沿用本卷已有的章纲，只补后面的章节；覆盖生成则从第一章重新开始。
    const existing = mode === 'continue' ? (proposal.chapterDetails || []).find(item => item.volume === volumeOrder)?.chapters || [] : []
    const chapters: PlanningChapterDetailEntry[] = existing
      .filter(item => item.chapter >= firstChapter && item.chapter < firstChapter + chapterCount)
      .sort((a, b) => a.chapter - b.chapter)
    const resumeFrom = chapters.length ? chapters.at(-1)!.chapter - firstChapter + 1 : 0
    const startOffset = Math.min(chapterCount, Math.max(0, resumeFrom))
    const systemContext = [
      ...methods.map(p => p.text),
      `本次创作策略版本：${JSON.stringify(sources.map(({ text: _text, ...source }) => source))}`,
      '只输出本批章纲与机器约束，不写正文。',
      '章纲只依据当前总纲与本卷卷纲：不得注入或引用原始素材原文、素材专名与其他作品的专名。',
      '严格服从总纲与卷纲，不得提前发生后续章节事件；每个节拍都必须推进本章唯一核心事件。',
      effectivePrompt.trim() ? `本书可修改的章节大纲提示词：\n${effectivePrompt.trim()}` : ''
    ].filter(Boolean).join('\n')

    for (let offset = startOffset; offset < chapterCount; offset += batchSize) {
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
      const numbers = Array.from({ length: Math.min(batchSize, chapterCount - offset) }, (_, index) => firstChapter + offset + index)
      const number = Math.floor(offset / batchSize) + 1
      onProgress?.(number - 1, batches, `正在细化第 ${volumeOrder} 卷 · 第 ${number}/${batches} 批（第 ${offset + 1}–${offset + numbers.length} 章）`)
      const instruction = [
        `细化第 ${volumeOrder} 卷《${volume.title.trim()}》的卷内第 ${offset + 1} 到 ${offset + numbers.length} 章。本批章节编号：${numbers.join(',')}。`,
        `本批必须恰好返回 ${numbers.length} 章：按章序从 ${numbers[0]} 连续排列，不得跳号、重号，章名不得与本卷其他章重复。`,
        `每章写出约 ${proseChars} 个中文字的完整剧情过程，覆盖开章状态、按顺序发生的动作与章末已经形成的结果。`,
        '每章必须同时返回 plannedEvents 数组，列出 0 到 20 个本章关键计划事件；没有事件时返回空数组。计划只作为正文生成和审核材料，不代表已经发生的事实。',
        '只输出 JSON 对象，不要 Markdown：',
        '{"chapters":[{"chapter":1,"volumeChapter":1,"title":"章名","storyContent":"完整自然段剧情过程","entryState":"开章时已成立的状态","beats":["按顺序发生的剧情动作"],"plannedEvents":[{"title":"事件标题","time":"时间","characters":["人物"],"location":"地点","event":"计划发生的事件","result":"计划结果","phase":"planned"}],"exitState":"章末已经形成的状态","allowedFacts":["可在不改因果时扩写的事实"],"forbiddenEvents":["本章绝不能提前发生的后续事件"],"foreshadowActions":[{"action":"plant|advance|misdirect|resolve|hold|discard","description":"伏笔动作"}]}]}',
        `总纲：${renderPlanningTotalOutline(proposal)}`,
        `本卷卷纲：${renderPlanningVolumeOutline(volume)}`,
        chapters.length ? `上一章具体故事与结果（承接其状态，不重复发生）：${JSON.stringify(chapters.at(-1))}` : `本卷起点：${volumeOrder > 1 ? proposal.volumes[volumeOrder - 2]?.ending ?? '' : proposal.totalOutline.summary}`,
        `本卷终点（只能作为边界，禁止提前发生）：${volume.ending}`,
        `禁止：本卷终点之后的事件、后续批次章节的事件都不得在本批提前发生；不得引入总纲与本卷卷纲都没有出现的专名或素材细节。`
      ].join('\n\n')
      const previewAi = this.previewAi(ai, operation)
      chapters.push(...await completeStoryOutline({
        parent: `${renderPlanningTotalOutline(proposal)}\n${renderPlanningVolumeOutline(volume)}\n${JSON.stringify(numbers)}\n${JSON.stringify(chapters.slice(-1))}`,
        ai: previewAi, policy, instruction, systemContext, task: 'chapterOutline', signal, repairAttempts,
        parse: (content) => parseChapterDetailBatch(content, { volume: volumeOrder, firstChapter: numbers[0]!, firstVolumeChapter: offset + 1, count: numbers.length }, true),
        // 保留本批模型原文：即使随后解析或复核失败，任务里也能看到模型实际返回了什么。
        onRawReply: (content) => { this.lastRawReply = content.slice(0, 200_000) },
        onReviewFailed: (reason) => { this.lastReviewFailure = reason.slice(0, 1_000) },
      }))
      // 每批完成就保存已生成的章节：后续批次失败或停止时，这一批的章纲仍然留在界面上。
      if (sink) await sink({
        creativePolicy: policyRecords(sources), volume: volumeOrder, generatedAt: this.now().toISOString(),
        basedOn: {
          totalOutlineFingerprint: fingerprint(renderPlanningTotalOutline(proposal)),
          volumeOutlineFingerprint: fingerprint(renderPlanningVolumeOutline(volume)),
          bookProfileFingerprint: profileFingerprint(profile)
        },
        chapters: [...chapters]
      })
      onProgress?.(number, batches, `第 ${number}/${batches} 批详细章纲完成（已保存 ${chapters.length}/${chapterCount} 章）`)
    }

    const [latest, latestStatus, latestProfile] = await Promise.all([this.packages.get(), this.planning.status(), this.workspace.bookProfile()])
    if (!latest || latest.id !== proposalId) throw stale()
    const latestVolume = assertReady(latest, latestStatus, volumeOrder, latestProfile)
    if (latestProfile.chaptersPerVolume !== profile.chaptersPerVolume
      || latestProfile.targetWordsPerChapter !== profile.targetWordsPerChapter
      || latestProfile.plannedVolumes !== profile.plannedVolumes) throw stale()
    if (fingerprint(renderPlanningTotalOutline(latest)) !== fingerprint(renderPlanningTotalOutline(proposal))) throw stale()
    if (fingerprint(renderPlanningVolumeOutline(latestVolume)) !== fingerprint(renderPlanningVolumeOutline(volume))) throw stale()
    await policy.assertAuthorized?.()
    return this.packages.storeChapterDetail(proposalId, {
      creativePolicy: policyRecords(sources),
      volume: volumeOrder,
      generatedAt: this.now().toISOString(),
      basedOn: {
        totalOutlineFingerprint: fingerprint(renderPlanningTotalOutline(proposal)),
        volumeOutlineFingerprint: fingerprint(renderPlanningVolumeOutline(volume)),
        bookProfileFingerprint: profileFingerprint(profile)
      },
      chapters
    })
  }

  /**
   * 每批可用的输出容量。型号声明上限时按声明值；未声明时请求里根本不发该字段，
   * 只能按任务预算保守估算，宁可多分一批也不要让一批超长被截断。
   */
  private async outputCapacity(): Promise<number> {
    try {
      const budget = await this.ai.outputBudgetFor?.('chapterOutline')
      if (!budget) return CHAPTER_OUTLINE_OUTPUT_TOKENS
      return budget.declared ? budget.tokens : Math.min(budget.tokens, CHAPTER_OUTLINE_OUTPUT_TOKENS)
    } catch { return CHAPTER_OUTLINE_OUTPUT_TOKENS }
  }

  preview(operationId: string, workItemId: string): GenerationPreview | null { return this.previews.read(operationId, workItemId) }
  discardPreview(operationId: string): void { this.previews.discard(operationId) }

  /** 最近一批模型原文；失败时随任务快照返回，仅供作者查看，不进入正式数据。 */
  lastRawReply = ''

  /** 本卷复核未通过的原因；用于写入正式章纲时加“待复核”首行。 */
  lastReviewFailure = ''

  private beginPreview(operation: { id: string; workItemId: string } | undefined, ai: TextGenerator): void {
    if (!operation) return
    this.previews.begin({ operationId: operation.id, workItemId: operation.workItemId, kind: 'text', transport: 'staged', streamUnavailable: !ai.streamComplete, phase: 'generating', message: ai.streamComplete ? '正在等待模型返回；收到增量后在大纲编辑器中显示只读预览。' : '当前模型不支持流式预览，正在等待模型结果…' })
  }

  private previewAi(ai: TextGenerator, operation?: { id: string; workItemId: string }): TextGenerator {
    let streamed = false
    return { complete: (...args) => {
      if (!operation || !ai.streamComplete || streamed) return ai.complete(...args)
      streamed = true
      return ai.streamComplete(...args, undefined, async (delta) => {
        if (!delta) return
        this.previews.update(operation.id, { transport: 'stream', streamUnavailable: false, message: '模型正在生成只读预览…' })
        this.previews.append(operation.id, delta)
      })
    } }
  }
}

export type ChapterDetailBatchExpectation = {
  volume: number
  /** 本批第一章的全书章序。 */
  firstChapter: number
  /** 本批第一章的卷内章序。 */
  firstVolumeChapter: number
  /** 本批章数。 */
  count: number
}

/**
 * 解析一批详细章纲：章号与章名由模型返回后逐项校验，不再从章节骨架继承。
 * 结构约束（节拍、允许事实、禁止事件、伏笔）保持原有下限与上限。
 */
export function parseChapterDetailBatch(content: string, expected: ChapterDetailBatchExpectation, requireStory = false): PlanningChapterDetailEntry[] {
  const value = jsonRecord(content)
  if (!Array.isArray(value.chapters) || value.chapters.length !== expected.count) throw invalid(`本批应返回 ${expected.count} 章详细章纲。`)
  const titles = new Set<string>()
  return value.chapters.map((raw, index) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw invalid('详细章纲项目结构无效。')
    const input = raw as Record<string, unknown>
    const expectedChapter = expected.firstChapter + index
    const list = (value: unknown, min: number, max: number, name: string) => {
      if (!Array.isArray(value) || value.length < min || value.length > max) throw invalid(`${name} 必须包含 ${min} 到 ${max} 项。`)
      const result = value.map((item) => clean(item, 5_000)).filter(Boolean)
      if (result.length !== value.length) throw invalid(`${name} 不能包含空项。`)
      return result
    }
    if (Number(input.chapter) !== expectedChapter) throw invalid(`本批第 ${index + 1} 章应返回章序 ${expectedChapter}，模型返回了 ${JSON.stringify(input.chapter)}。`)
    const title = clean(input.title, 200)
    if (!title) throw invalid(`第 ${expectedChapter} 章必须提供非空章名。`)
    const titleKey = title.normalize('NFKC').toLocaleLowerCase('zh-CN')
    if (titles.has(titleKey)) throw invalid(`第 ${expectedChapter} 章的章名与本批其他章重复。`)
    titles.add(titleKey)
    if (!Array.isArray(input.foreshadowActions) || input.foreshadowActions.length > 8) throw invalid('伏笔动作最多 8 项。')
    const foreshadowActions = input.foreshadowActions.map((rawAction) => {
      if (!rawAction || typeof rawAction !== 'object' || Array.isArray(rawAction)) throw invalid('伏笔动作结构无效。')
      const action = rawAction as Record<string, unknown>
      if (!['plant', 'advance', 'misdirect', 'resolve', 'hold', 'discard'].includes(String(action.action))) throw invalid('伏笔动作类型无效。')
      const description = clean(action.description, 2_000)
      if (!description) throw invalid('伏笔动作描述不能为空。')
      return { action: action.action as 'plant' | 'advance' | 'misdirect' | 'resolve' | 'hold' | 'discard', description }
    })
    const entryState = clean(input.entryState, 5_000)
    const exitState = clean(input.exitState, 5_000)
    if (!entryState || !exitState) throw invalid('进入状态和退出状态不能为空。')
    if ((requireStory || input.storyContent !== undefined) && (typeof input.storyContent !== 'string' || !input.storyContent.trim() || input.storyContent.length > 100_000)) throw invalid('详细章纲必须提供完整且有界的故事叙述。')
    if ((requireStory && !Array.isArray(input.plannedEvents)) || (input.plannedEvents !== undefined && (!Array.isArray(input.plannedEvents) || input.plannedEvents.length > 20))) throw invalid('每章计划事件必须是最多 20 项的数组。')
    const plannedEvents = Array.isArray(input.plannedEvents) ? input.plannedEvents.map((rawEvent) => {
      if (!rawEvent || typeof rawEvent !== 'object' || Array.isArray(rawEvent)) throw invalid('计划事件结构无效。')
      const event = rawEvent as Record<string, unknown>
      if (event.phase !== undefined && event.phase !== 'planned') throw invalid('计划事件阶段必须是 planned。')
      const characters = event.characters
      if (!Array.isArray(characters) || characters.length < 1 || characters.length > 20) throw invalid('计划事件人物必须包含 1 到 20 项。')
      const result = {
        ...(typeof event.title === 'string' && event.title.trim() ? { title: clean(event.title, 200) } : {}),
        time: clean(event.time, 500), characters: characters.map((name) => clean(name, 200)), location: clean(event.location, 500),
        event: clean(event.event, 20_000), ...(typeof event.result === 'string' ? { result: clean(event.result, 20_000) } : {}), phase: 'planned' as const
      }
      if (!result.time || result.characters.some(name => !name) || !result.location || !result.event) throw invalid('计划事件的时间、人物、地点和事件内容不能为空。')
      return result
    }) : []
    if (plannedEvents.length > 20) throw invalid('每章计划事件最多 20 项。')
    return { ...(typeof input.storyContent === 'string' ? { storyContent: input.storyContent.trim() } : {}), ...(plannedEvents.length ? { plannedEvents } : {}), chapter: expectedChapter, volume: expected.volume, volumeChapter: expected.firstVolumeChapter + index, title, entryState, beats: list(input.beats, 2, 8, '剧情节拍'), exitState, allowedFacts: list(input.allowedFacts, 1, 12, '允许事实'), forbiddenEvents: list(input.forbiddenEvents, 1, 12, '禁止事件'), foreshadowActions }
  })
}

export { renderPlanningChapterDetail }

function assertReady(proposal: PlanningPackageProposal, status: OutlinePlanningStatus, volumeOrder: number, profile: BookProfile) {
  const candidate = proposal.volumes[volumeOrder - 1]
  if (!candidate) throw new AppError('NOT_FOUND', '候选中没有这一卷。', { recoverable: true })
  if (profile.plannedVolumes !== proposal.volumes.length) throw new AppError('CONFLICT', '作品预计卷数已经变化，请先重新生成或调整谋篇候选。', { recoverable: true })
  if (!Number.isSafeInteger(profile.chaptersPerVolume) || profile.chaptersPerVolume < 1 || profile.chaptersPerVolume > 500) {
    throw new AppError('CONFLICT', '每卷章数必须先设置为 1 到 500 的整数。', { recoverable: true })
  }
  const formal = status.volumes.find((item) => item.volume === volumeOrder)
  if (!formal) throw new AppError('CONFLICT', '目标卷纲尚未建立，请先确认卷名。', { recoverable: true })
  return candidate
}

function profileFingerprint(profile: BookProfile) {
  return fingerprint(JSON.stringify({ plannedVolumes: profile.plannedVolumes, chaptersPerVolume: profile.chaptersPerVolume, targetWordsPerChapter: profile.targetWordsPerChapter }))
}

function jsonRecord(content: string): Record<string, unknown> {
  const trimmed = content.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')
  try { const value = JSON.parse(trimmed.slice(trimmed.indexOf('{'), trimmed.lastIndexOf('}') + 1)); if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(); return value }
  catch { throw invalid('模型返回的详细章纲不是有效 JSON，请重试。') }
}
function clean(value: unknown, limit: number) { return typeof value === 'string' ? value.trim().slice(0, limit) : '' }
function fingerprint(content: string) { return createHash('sha256').update(content).digest('hex') }
function invalid(message: string) { return new AppError('AI_RESPONSE_INVALID', message, { recoverable: true }) }
function stale() { return new AppError('CONFLICT', '上游内容在生成期间发生变化，本卷详细章纲没有保存。', { recoverable: true }) }
