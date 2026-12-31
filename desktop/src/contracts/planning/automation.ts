import { boundedInteger, boundedString, enumValue, exactArgs, invalid, rejectUnknown, requiredString } from '../core/validation'

/**
 * 项目级自动化档（PRD R4 / design §3.2）。
 * - manual：完全保持现有逐章人工确认流程，自动化不推进任何步骤；
 * - exception-only：系统代做命名、章纲确认与记账，但每章完成后留待人工复核并标记，
 *   出现任何需要判断的提示就中断；
 * - auto：同上，但不留复核标记，连续推进直到遇到异常集合（负余额、缺依据、同名冲突、疑似外部专名）。
 */
export const automationLevels = ['manual', 'exception-only', 'auto'] as const
export type AutomationLevel = (typeof automationLevels)[number]

/** `workspace_config_documents` 中 `automation` 文档的结构。 */
export type AutomationSettings = { version: 1; level: AutomationLevel }


/** 自动化中断原因：只在异常时停下来等人，其余一律可读原因说明。 */
export const automationInterruptionCodes = [
  'manual_level',
  'negative_balance',
  'missing_evidence',
  'duplicate_name',
  'external_proper_noun',
  'unnamed_characters',
  'missing_chapter_outline',
  'ledger_not_recorded',
  'gate_blocked',
  'ai_unavailable'
] as const
export type AutomationInterruptionCode = (typeof automationInterruptionCodes)[number]

/** 自动化在没有人工逐章点击的情况下走过的正式步骤。 */
export const automationStepCodes = [
  'named-characters',
  'drafted-chapter-outline',
  'confirmed-chapter-outline',
  'recorded-ledger',
  'drafted-prose'
] as const
export type AutomationStepCode = (typeof automationStepCodes)[number]

export const automationRunStatuses = ['completed', 'interrupted', 'awaiting-author', 'blocked'] as const
export type AutomationRunStatus = (typeof automationRunStatuses)[number]

export type AutomationInterruption = {
  code: AutomationInterruptionCode
  message: string
  /** 中断发生在哪一章；项目级异常（如同名冲突）可以没有章节。 */
  chapterId?: number
}

export type AutomationChapterReceipt = {
  chapterId: number
  position: number
  steps: AutomationStepCode[]
  /** 自动化写入的新正文版本；正文仍可回滚到此前版本。 */
  bodyVersionId?: string
}

export type AutomationAcknowledgement = {
  chapterId: number
  position: number
  message: string
}

export type AutomationRunInput = {
  chapterId: number
  chapters: number
}

export type AutomationRunResult = {
  level: AutomationLevel
  status: AutomationRunStatus
  requestedChapters: number
  chapters: AutomationChapterReceipt[]
  acknowledgements: AutomationAcknowledgement[]
  interruption: AutomationInterruption | null
}

export const automationRunLimits = { minChapters: 1, maxChapters: 30 } as const

export function decodeAutomationSettings(value: unknown): AutomationSettings {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid('automation', '必须是对象')
  const record = value as Record<string, unknown>
  rejectUnknown(record, 'automation', ['version', 'level'])
  if (record.version !== 1) invalid('automation.version', '必须是 1')
  return { version: 1, level: enumValue(record.level, 'automation.level', automationLevels) }
}

export function decodeAutomationLevelArgs(args: unknown[]): [AutomationLevel] {
  exactArgs(args, 1)
  return [enumValue(args[0], 'level', automationLevels)]
}

export function decodeAutomationRunArgs(args: unknown[]): [AutomationRunInput] {
  exactArgs(args, 1)
  if (!args[0] || typeof args[0] !== 'object' || Array.isArray(args[0])) invalid('input', '必须是对象')
  const record = args[0] as Record<string, unknown>
  rejectUnknown(record, 'input', ['chapterId', 'chapters'])
  return [{
    chapterId: boundedInteger(record.chapterId, 'chapterId', 1, 1_000_000),
    chapters: boundedInteger(record.chapters, 'chapters', automationRunLimits.minChapters, automationRunLimits.maxChapters)
  }]
}

/** 自动化运行结果的只读校验：UI 只接受结构完整的结果。 */
export function decodeAutomationRunResult(value: unknown): AutomationRunResult {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid('result', '必须是对象')
  const record = value as Record<string, unknown>
  rejectUnknown(record, 'result', ['level', 'status', 'requestedChapters', 'chapters', 'acknowledgements', 'interruption'])
  const level = enumValue(record.level, 'result.level', automationLevels)
  const status = enumValue(record.status, 'result.status', automationRunStatuses)
  const requestedChapters = boundedInteger(record.requestedChapters, 'result.requestedChapters', 0, automationRunLimits.maxChapters)
  if (!Array.isArray(record.chapters) || record.chapters.length > automationRunLimits.maxChapters) invalid('result.chapters', '结构无效')
  const chapters = record.chapters.map((item, index) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) invalid(`result.chapters[${index}]`, '必须是对象')
    const entry = item as Record<string, unknown>
    rejectUnknown(entry, `result.chapters[${index}]`, ['chapterId', 'position', 'steps', 'bodyVersionId'])
    if (!Array.isArray(entry.steps) || entry.steps.length > automationStepCodes.length) invalid(`result.chapters[${index}].steps`, '结构无效')
    const steps = entry.steps.map(step => enumValue(step, `result.chapters[${index}].steps`, automationStepCodes))
    return {
      chapterId: boundedInteger(entry.chapterId, `result.chapters[${index}].chapterId`, 1, 1_000_000),
      position: boundedInteger(entry.position, `result.chapters[${index}].position`, 1, 1_000_000),
      steps,
      ...(entry.bodyVersionId !== undefined ? { bodyVersionId: requiredString(entry.bodyVersionId, `result.chapters[${index}].bodyVersionId`, 256) } : {})
    }
  })
  if (!Array.isArray(record.acknowledgements) || record.acknowledgements.length > automationRunLimits.maxChapters) invalid('result.acknowledgements', '结构无效')
  const acknowledgements = record.acknowledgements.map((item, index) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) invalid(`result.acknowledgements[${index}]`, '必须是对象')
    const entry = item as Record<string, unknown>
    rejectUnknown(entry, `result.acknowledgements[${index}]`, ['chapterId', 'position', 'message'])
    return {
      chapterId: boundedInteger(entry.chapterId, `result.acknowledgements[${index}].chapterId`, 1, 1_000_000),
      position: boundedInteger(entry.position, `result.acknowledgements[${index}].position`, 1, 1_000_000),
      message: boundedString(entry.message, `result.acknowledgements[${index}].message`, 2_000)
    }
  })
  let interruption: AutomationInterruption | null = null
  if (record.interruption !== null) {
    if (!record.interruption || typeof record.interruption !== 'object' || Array.isArray(record.interruption)) invalid('result.interruption', '必须是对象或 null')
    const raw = record.interruption as Record<string, unknown>
    rejectUnknown(raw, 'result.interruption', ['code', 'message', 'chapterId'])
    interruption = {
      code: enumValue(raw.code, 'result.interruption.code', automationInterruptionCodes),
      message: requiredString(raw.message, 'result.interruption.message', 2_000),
      ...(raw.chapterId !== undefined
        ? { chapterId: boundedInteger(raw.chapterId, 'result.interruption.chapterId', 1, 1_000_000) }
        : {})
    }
  }
  if (status === 'interrupted' && !interruption) invalid('result.interruption', '中断时必须给出可读原因')
  if (status !== 'interrupted' && interruption) invalid('result.interruption', '只有中断状态才带原因')
  return { level, status, requestedChapters, chapters, acknowledgements, interruption }
}

