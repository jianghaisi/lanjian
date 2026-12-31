import type {
  AutomationAcknowledgement, AutomationChapterReceipt, AutomationInterruption, AutomationRunInput,
  AutomationRunResult, AutomationSettings, AutomationStepCode
} from '../../../../contracts/planning/automation'
import type { ChapterLedgerPlanEntry } from '../../review/domain/chapter-ledger-fulfillment'
import {
  automationCapabilities, duplicateNameExceptions, externalProperNounExceptions, missingEvidenceExceptions,
  negativeBalanceExceptions, type AutomationException
} from '../domain/automation-policy'

/** 一章的只读快照：自动化只读它，不自己推断门禁状态。 */
export type AutomationChapterState = {
  chapterId: number
  position: number
  outline: { content: string; confirmed: boolean; stale: boolean }
  unnamedCharacters: number
  bodyVersionId: string | null
}

export type AutomationEntityName = { entityType: string; canonicalName: string; nameStatus: 'named' | 'unnamed' }

export type AutomationBalance = { resourceName: string; quantity: number; isNegative: boolean }

/** 已经落账的一笔章纲定额：只需要物品与变化量，就能判断「改/删了哪条」。 */
export type LedgerBooking = Pick<ChapterLedgerPlanEntry, 'resourceEntityId' | 'delta'>

/**
 * 需要模型参与的步骤。缺哪一项就按「模型不可用」中断，绝不在本地伪造章纲、事件或正文。
 * 生产接线只提供已经存在的正式入口（确认章纲、确认事件、生成正文）。
 */
export type AutomationGeneration = Partial<{
  nameUnnamedCharacters(): Promise<number>
  draftChapterOutline(chapterId: number): Promise<void>
  planLedger(chapterId: number, outline: string): Promise<ChapterLedgerPlanEntry[]>
  draftChapter(chapterId: number): Promise<{ bodyVersionId?: string } | null>
}>

export type AutomationPorts = {
  settings(): Promise<AutomationSettings>
  chapters(): Promise<Array<{ id: number; position: number }>>
  chapterState(chapterId: number): Promise<AutomationChapterState>
  /** 与界面完全相同的正式门禁：`ready=false` 时自动化绝不写正文。 */
  proseGate(chapterId: number): Promise<{ ready: boolean; missing: string[] }>
  balances(): Promise<AutomationBalance[]>
  entityNames(): Promise<AutomationEntityName[]>
  /**
   * 与界面「确认章纲」按钮完全相同的入口；确认即记账
   * （确认 → 按本章定额覆盖账目 → 重算余额 → 调度受影响的正文修订）。
   */
  confirmChapterOutline(chapterId: number): Promise<void>
  /** 本章已保存的账目定额；为空表示还没有定额。 */
  ledgerPlan(chapterId: number): Promise<ChapterLedgerPlanEntry[]>
  /** 上次确认时已经落账的定额：与当前定额不同就必须重新确认后记账。 */
  materializedLedger(chapterId: number): Promise<LedgerBooking[]>
  /** 与界面「保存本章账目」相同的入口；只保存定额，落账发生在确认章纲时。 */
  recordLedgerPlan(chapterId: number, entries: ChapterLedgerPlanEntry[]): Promise<void>
  generation: AutomationGeneration
}

type ChapterAdvance = { ok: true; receipt: AutomationChapterReceipt } | { ok: false; interruption: AutomationInterruption }

/**
 * 项目级自动化的执行器（PRD R4 / design §3.2）。
 *
 * 它只做一件事：按作者选定的档位，把「本来要逐章点击的正式步骤」按顺序走完，
 * 并且每一步都调用与界面相同的入口——命名、本章定额保存、章纲确认（确认即记账）、
 * 正文门禁一个都不能跳过。章纲内容与定额依据齐了才确认，
 * 确认之后余额才变化，负余额立刻中断；遇到异常集合（负余额 / 缺依据 / 同名冲突 /
 * 疑似外部专名）立即中断并给出可读原因；需要模型而没有模型时中断，绝不伪造。
 */
export class ProjectAutomationService {
  constructor(private readonly ports: AutomationPorts) {}

  async settings(): Promise<AutomationSettings> {
    return this.ports.settings()
  }

  async run(input: AutomationRunInput): Promise<AutomationRunResult> {
    const settings = await this.ports.settings()
    const capabilities = automationCapabilities(settings.level)
    const base = {
      level: settings.level,
      requestedChapters: input.chapters,
      chapters: [] as AutomationChapterReceipt[],
      acknowledgements: [] as AutomationAcknowledgement[],
      interruption: null as AutomationInterruption | null
    }
    if (!capabilities.advances) {
      return {
        ...base,
        status: 'blocked',
        interruption: {
          code: 'manual_level',
          message: '当前是 manual 档：保留现有逐章人工确认流程，自动化不会替你点确认。要连续生成，请先把档位切到 exception-only 或 auto。'
        }
      }
    }

    const order = await this.ports.chapters()
    const start = order.findIndex((chapter) => chapter.id === input.chapterId)
    if (start < 0) {
      return {
        ...base,
        status: 'blocked',
        interruption: { code: 'gate_blocked', message: '没有找到要开始自动化的章节；请先选择当前章再开始。' }
      }
    }
    const targets = order.slice(start, start + input.chapters)

    // 项目级异常：同名冲突会让事件与章纲的引用无法区分，必须在动笔之前停下。
    const duplicate = duplicateNameExceptions(await this.ports.entityNames())
    const duplicateInterruption = duplicate[0]
    if (duplicateInterruption) {
      return { ...base, status: 'interrupted', interruption: asInterruption(duplicateInterruption) }
    }

    const chapters: AutomationChapterReceipt[] = []
    const acknowledgements: AutomationAcknowledgement[] = []
    for (const target of targets) {
      const advanced = await this.advanceChapter(target)
      if (!advanced.ok) {
        return { ...base, chapters, acknowledgements, status: 'interrupted', interruption: advanced.interruption }
      }
      chapters.push(advanced.receipt)
      if (capabilities.requiresAcknowledgement) {
        // exception-only：系统代做并留下标记，但每一章都要求作者复核后才继续下一章。
        acknowledgements.push({
          chapterId: target.id,
          position: target.position,
          message: `第 ${target.position} 章已按 exception-only 档自动推进；请复核本章章纲、账目与正文，再继续下一章。`
        })
        return { ...base, chapters, acknowledgements, status: 'awaiting-author' }
      }
    }
    return { ...base, chapters, acknowledgements, status: 'completed' }
  }

  private async advanceChapter(target: { id: number; position: number }): Promise<ChapterAdvance> {
    const chapterId = target.id
    const position = target.position
    const steps: AutomationStepCode[] = []
    const generation = this.ports.generation
    const fail = (code: AutomationInterruption['code'], message: string): ChapterAdvance =>
      ({ ok: false, interruption: { code, chapterId, message } })

    // 1) 主要人物定名：命名门槛不能跳过，缺模型时中断而不是让占位名进文本。
    let state = await this.ports.chapterState(chapterId)
    if (state.unnamedCharacters > 0) {
      if (!generation.nameUnnamedCharacters) {
        return fail('unnamed_characters', `第 ${position} 章之前还有 ${state.unnamedCharacters} 个人物待命名；自动化需要模型提议名字，当前没有可用的生成通道，未做任何命名。`)
      }
      try {
        await generation.nameUnnamedCharacters()
      } catch (error) {
        return fail('ai_unavailable', `第 ${position} 章的自动命名没有完成：${reasonOf(error)}。章纲与正文没有改变。`)
      }
      state = await this.ports.chapterState(chapterId)
      if (state.unnamedCharacters > 0) {
        return fail('unnamed_characters', `还有 ${state.unnamedCharacters} 个人物待命名；自动命名没有给出可用名字，请手工定名后再继续。`)
      }
      steps.push('named-characters')
    }

    const entityNames = (await this.ports.entityNames()).filter((entity) => entity.nameStatus === 'named').map((entity) => entity.canonicalName)

    // 2) 本章章纲：先有内容，再人工/自动确认。没有章纲依据时绝不写正文。
    if (!state.outline.content.trim()) {
      if (!generation.draftChapterOutline) {
        return fail('missing_chapter_outline', `第 ${position} 章还没有章纲内容；自动化不会在没有章纲依据时编写正文。`)
      }
      try {
        await generation.draftChapterOutline(chapterId)
      } catch (error) {
        return fail('ai_unavailable', `第 ${position} 章的章纲没有起草完成：${reasonOf(error)}。正文没有改变。`)
      }
      state = await this.ports.chapterState(chapterId)
      if (!state.outline.content.trim()) return fail('missing_chapter_outline', `第 ${position} 章仍然没有章纲内容；自动化不会凭空写章纲。`)
      steps.push('drafted-chapter-outline')
    }
    const external = externalProperNounExceptions(state.outline.content, entityNames, chapterId)
    const externalInterruption = external[0]
    if (externalInterruption) return { ok: false, interruption: asInterruption(externalInterruption) }
    if (state.outline.stale) {
      return fail('gate_blocked', `第 ${position} 章章纲因上游更新已过期；请先让它重新绑定总纲与卷纲，自动化不会替你重写章纲。`)
    }
    // 3) 账目定额：先把本章定额存下来，再靠「确认章纲」把它落账。
    //    章纲确认即记账（PRD R6），所以顺序必须是 定额 → 保存 → 确认 → 落账，
    //    不能像以前那样先确认再记账：那样确认那一刻的余额还是旧账。
    let plan = await this.ports.ledgerPlan(chapterId)
    if (!plan.length && generation.planLedger) {
      try {
        plan = await generation.planLedger(chapterId, state.outline.content)
      } catch (error) {
        return fail('ai_unavailable', `第 ${position} 章的账目定额没有生成：${reasonOf(error)}。没有记账，也不会写正文。`)
      }
    }
    const missingEvidence = missingEvidenceExceptions(plan, state.outline.content, chapterId)
    const evidenceInterruption = missingEvidence[0]
    if (evidenceInterruption) return { ok: false, interruption: asInterruption(evidenceInterruption) }
    try {
      await this.ports.recordLedgerPlan(chapterId, plan)
    } catch (error) {
      return fail('ledger_not_recorded', `第 ${position} 章的账目没有记上：${reasonOf(error)}。自动化不会跳过记账写正文。`)
    }
    steps.push('recorded-ledger')

    // 确认即记账：章纲没确认过，或本章定额与已落账的账目不一致（改过/删过定额），
    // 都必须重新确认一次，让余额与后续章节按新定额重算。
    const booked = await this.ports.materializedLedger(chapterId)
    if (!state.outline.confirmed || !sameLedgerPlan(plan, booked)) {
      try {
        await this.ports.confirmChapterOutline(chapterId)
      } catch (error) {
        return fail('gate_blocked', `第 ${position} 章章纲确认没有通过：${reasonOf(error)}。自动化没有继续写正文。`)
      }
      state = await this.ports.chapterState(chapterId)
      if (!state.outline.confirmed) return fail('gate_blocked', `第 ${position} 章章纲仍未处于已确认状态；自动化没有继续写正文。`)
      steps.push('confirmed-chapter-outline')
    }

    // 负余额只能在记账之后判断：确认章纲已经把这笔变化写进账目了。
    const negative = negativeBalanceExceptions(await this.ports.balances(), chapterId)
    const negativeInterruption = negative[0]
    if (negativeInterruption) return { ok: false, interruption: asInterruption(negativeInterruption) }

    // 4) 正文门禁：纪事记录实际发生的事实，不作为章纲之外的写作前置条件。
    //    完全复用界面的 readyForProse，不另开一条捷径。
    const gate = await this.ports.proseGate(chapterId)
    if (!gate.ready) {
      const missing = gate.missing.length ? gate.missing.join('、') : '正文门禁未满足'
      return fail('gate_blocked', `第 ${position} 章还不能写正文：${missing}。自动化没有绕过门禁。`)
    }

    // 6) 正文：调用与界面「AI 生成本章」相同的入口；没有模型时中断，不写占位正文。
    if (!generation.draftChapter) {
      return fail('ai_unavailable', `第 ${position} 章的正文需要模型生成，当前没有可用的生成通道；正文没有改变。`)
    }
    let drafted: { bodyVersionId?: string } | null
    try {
      drafted = await generation.draftChapter(chapterId)
    } catch (error) {
      return fail('ai_unavailable', `第 ${position} 章的正文没有生成完成：${reasonOf(error)}。正文没有改变。`)
    }
    if (!drafted) return fail('ai_unavailable', `第 ${position} 章的正文没有生成出可用候选；正文没有改变。`)
    steps.push('drafted-prose')
    return {
      ok: true,
      receipt: {
        chapterId,
        position,
        steps,
        ...(drafted.bodyVersionId ? { bodyVersionId: drafted.bodyVersionId } : {})
      }
    }
  }
}

function asInterruption(exception: AutomationException): AutomationInterruption {
  return {
    code: exception.code,
    message: exception.message,
    ...(exception.chapterId ? { chapterId: exception.chapterId } : {})
  }
}

function reasonOf(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error ?? '')
  return message.trim() || '原因未返回'
}

/**
 * 本章定额与已落账的账目是否一致。
 * 只要有一条改了、加了或删了，就必须重新确认章纲，让账目与后续余额按新定额重算。
 */
function sameLedgerPlan(
  plan: readonly ChapterLedgerPlanEntry[],
  booked: readonly LedgerBooking[]
): boolean {
  if (plan.length !== booked.length) return false
  const bookedDelta = new Map(booked.map((entry) => [entry.resourceEntityId, entry.delta]))
  return plan.every((entry) => bookedDelta.get(entry.resourceEntityId) === entry.delta)
}
