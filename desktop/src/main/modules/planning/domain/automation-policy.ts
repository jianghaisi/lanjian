import type { AutomationInterruptionCode, AutomationLevel } from '../../../../contracts/planning/automation'
import type { ChapterLedgerPlanEntry } from '../../review/domain/chapter-ledger-fulfillment'

/**
 * 自动化档的行为差异（design §3.2）。manual 保持现有人工流程：自动化不推进任何步骤，
 * 也不因为切档而修改任何文档；exception-only 与 auto 的区别只在「是否留复核标记」。
 */
export type AutomationCapabilities = {
  /** 是否代作者推进命名、章纲确认、记账、事件确认与正文。 */
  advances: boolean
  /** 每章完成后是否留下「待作者复核」的标记。 */
  requiresAcknowledgement: boolean
  /** 需要作者判断的提示（章纲审核提示、账目兑现偏差）是否立即中断。 */
  interruptOnAdvisory: boolean
}

export function automationCapabilities(level: AutomationLevel): AutomationCapabilities {
  if (level === 'auto') return { advances: true, requiresAcknowledgement: false, interruptOnAdvisory: false }
  if (level === 'exception-only') return { advances: true, requiresAcknowledgement: true, interruptOnAdvisory: true }
  return { advances: false, requiresAcknowledgement: true, interruptOnAdvisory: true }
}

export type AutomationException = {
  code: AutomationInterruptionCode
  message: string
  chapterId?: number
}

type Balance = { resourceName: string; quantity: number; isNegative: boolean }
type NamedEntity = { entityType: string; canonicalName: string; nameStatus: 'named' | 'unnamed' }

/** 异常一：余额为负。章纲确认即记账，因此负余额必须在写正文之前停下来。 */
export function negativeBalanceExceptions(balances: readonly Balance[], chapterId?: number): AutomationException[] {
  return balances
    .filter((balance) => balance.isNegative || balance.quantity < 0)
    .slice(0, 5)
    .map((balance): AutomationException => ({
      code: 'negative_balance',
      message: `「${balance.resourceName || '未命名物品'}」的余额为 ${balance.quantity}，先把账目改对再自动连写。`,
      ...(chapterId ? { chapterId } : {})
    }))
}

/** 异常二：同名冲突。同名对象会让事件与章纲的引用无法区分，自动化不会替你改名。 */
export function duplicateNameExceptions(entities: readonly NamedEntity[]): AutomationException[] {
  const groups = new Map<string, { name: string; count: number }>()
  for (const entity of entities) {
    if (entity.nameStatus !== 'named') continue
    const name = entity.canonicalName.trim()
    if (!name) continue
    const key = `${entity.entityType}\u0000${name.normalize('NFKC').toLocaleLowerCase('zh-CN')}`
    const current = groups.get(key)
    if (current) current.count += 1
    else groups.set(key, { name, count: 1 })
  }
  return [...groups.values()]
    .filter((group) => group.count > 1)
    .slice(0, 5)
    .map((group): AutomationException => ({
      code: 'duplicate_name',
      message: `设定里有 ${group.count} 个同名对象「${group.name}」，请先区分它们的正式名；自动化不会替你改名。`
    }))
}

const latinProperNoun = /[A-Za-z][A-Za-z0-9'’_-]{2,}/g
const bracketedTitle = /《([^》]{2,40})》/g

/**
 * 异常三：疑似外部专名。本书正文与章纲只用本书设定的名字；
 * 出现未登记的西文专名或《书名》时，自动化停下来而不是把它写进正文。
 */
export function externalProperNounExceptions(text: string, knownNames: readonly string[], chapterId?: number): AutomationException[] {
  const known = new Set(knownNames.map((name) => name.trim()).filter(Boolean))
  const found = new Set<string>()
  for (const match of text.matchAll(bracketedTitle)) {
    const title = match[1]!.trim()
    if (!known.has(title)) found.add(`《${title}》`)
  }
  for (const match of text.matchAll(latinProperNoun)) {
    const word = match[0].trim()
    if (!known.has(word)) found.add(word)
  }
  return [...found].slice(0, 5).map((word): AutomationException => ({
    code: 'external_proper_noun',
    message: `章纲里出现疑似外部专名「${word}」，不在本书设定中；请改用本书的名字或把它加入设定后再继续。`,
    ...(chapterId ? { chapterId } : {})
  }))
}

/**
 * 异常四：账目变化缺少逐字原文或章纲依据。
 * 每条章纲定额都必须在章纲正文里找到逐字依据，否则不允许记账（更不允许写正文）。
 */
export function missingEvidenceExceptions(plans: readonly ChapterLedgerPlanEntry[], outline: string, chapterId?: number): AutomationException[] {
  return plans
    .filter((plan) => !verbatimQuote(plan.note || '', outline))
    .slice(0, 5)
    .map((plan): AutomationException => ({
      code: 'missing_evidence',
      message: `账目「${plan.resourceName || '未命名物品'} ${plan.delta > 0 ? `+${plan.delta}` : plan.delta}」缺少章纲里的逐字依据，自动化不会替你记账。`,
      ...(chapterId ? { chapterId } : {})
    }))
}

/** 在章纲正文中找出 note 的逐字片段；找不到即视为没有依据。 */
export function verbatimQuote(note: string, outline: string, minLength = 6): string | null {
  const source = note.trim().slice(0, 2_000)
  if (source.length < minLength || !outline) return null
  if (outline.includes(source)) return source
  for (let size = Math.min(source.length, 40); size >= minLength; size -= 1) {
    for (let start = 0; start + size <= source.length; start += 1) {
      const slice = source.slice(start, start + size)
      if (outline.includes(slice)) return slice
    }
  }
  return null
}
