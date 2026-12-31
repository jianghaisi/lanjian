import { createHash } from 'node:crypto'
import { formatLedgerDelta, ledgerDeltasInText, type ChapterLedgerPlanEntry } from './chapter-ledger-fulfillment'

/**
 * 章纲定额变更后的自动修订（PRD R9 / design §3.3）。
 *
 * 这一层只做纯计算：给定「现在正文」「重新确认后的章纲定额」「变更前的定额」，
 * 找出正文里与账目冲突的段落，并生成给模型的最小修订要求。
 * 它不读存储、不调模型、不改正文；任何写法都不产生正式事实。
 */
export type ChapterLedgerRevisionConflictCode =
  | 'ledger.PLAN_DELETED'
  | 'ledger.DELTA_MISMATCH'
  | 'ledger.PLAN_UNFULFILLED'

export type ChapterLedgerRevisionConflict = {
  /** 0 起的段落序号，仅指本次正文的分段。 */
  paragraphIndex: number
  paragraph: string
  code: ChapterLedgerRevisionConflictCode
  resourceEntityId: string
  resourceName: string
  /** 重新确认后的正式定额；0 表示本章已没有这条定额。 */
  planDelta: number
  /** 正文里明确写出的变化量；null 表示只提到物品、没写方向与数量。 */
  bodyDelta: number | null
  reason: string
}

export type ChapterLedgerPlanLike = Pick<ChapterLedgerPlanEntry, 'resourceEntityId' | 'resourceName' | 'delta'>

/** 章纲定额的稳定指纹：与顺序无关，只覆盖物品与变化量。 */
export function ledgerPlanFingerprint(entries: Array<Pick<ChapterLedgerPlanEntry, 'resourceEntityId' | 'delta'>>): string {
  const canonical = entries
    .map((entry) => ({ resourceEntityId: entry.resourceEntityId, delta: entry.delta }))
    .sort((left, right) => left.resourceEntityId.localeCompare(right.resourceEntityId))
  return createHash('sha256').update(JSON.stringify(canonical)).digest('hex')
}

/** 正文按空行或单换行分段；返回的序号与原文分段一致，空段被跳过。 */
export function ledgerRevisionParagraphs(content: string): string[] {
  return content.replace(/\r\n?/g, '\n').split(/\n+/).map((line) => line.trim()).filter(Boolean)
}

/**
 * 找出与章纲账目冲突的段落。
 *
 * 冲突判定只看「正文明确写出的变化量」与「本次章纲定额」：
 * - 定额被删掉而正文仍写出这笔变化 → PLAN_DELETED；
 * - 定额与正文明确写出的变化量不一致 → DELTA_MISMATCH；
 * - 定额要求变化，正文提到该物品却没写方向与数量 → PLAN_UNFULFILLED。
 * 正文完全没提到该物品时不产生段落冲突：那需要新增内容，不属于「只改冲突段落」。
 */
export function chapterLedgerRevisionConflicts(input: {
  content: string
  plan: ChapterLedgerPlanLike[]
  previousPlan: ChapterLedgerPlanLike[]
}): ChapterLedgerRevisionConflict[] {
  const paragraphs = ledgerRevisionParagraphs(input.content)
  if (!paragraphs.length) return []
  const planByEntity = new Map(input.plan.map((entry) => [entry.resourceEntityId, entry]))
  const names = new Map<string, string>()
  for (const entry of [...input.previousPlan, ...input.plan]) {
    const name = entry.resourceName.trim()
    if (name) names.set(entry.resourceEntityId, name)
  }
  const conflicts: ChapterLedgerRevisionConflict[] = []
  for (const [resourceEntityId, resourceName] of names) {
    const planDelta = planByEntity.get(resourceEntityId)?.delta ?? 0
    const mentions: Array<{ index: number; paragraph: string; deltas: number[] }> = []
    paragraphs.forEach((paragraph, index) => {
      if (!paragraph.includes(resourceName)) return
      mentions.push({ index, paragraph, deltas: ledgerDeltasInText(paragraph, resourceName) })
    })
    const bodyDelta = mentions.reduce((total, mention) => total + mention.deltas.reduce((sum, delta) => sum + delta, 0), 0)
    if (bodyDelta === planDelta) continue
    const explicit = mentions.filter((mention) => mention.deltas.length)
    const removed = !planByEntity.has(resourceEntityId)
    const code: ChapterLedgerRevisionConflictCode = removed
      ? 'ledger.PLAN_DELETED'
      : explicit.length ? 'ledger.DELTA_MISMATCH' : 'ledger.PLAN_UNFULFILLED'
    const reason = removed
      ? `本次章纲已删除「${resourceName}」原来的定额，正文仍写出 ${formatLedgerDelta(bodyDelta)}；正文需要改到与该物品的正式账目一致。`
      : explicit.length
        ? `章纲定额要求「${resourceName}」变化 ${formatLedgerDelta(planDelta)}，正文明确写出 ${formatLedgerDelta(bodyDelta)}；正文需要改到与定额一致。`
        : `章纲定额要求「${resourceName}」变化 ${formatLedgerDelta(planDelta)}，正文提到该物品却没有写出方向与数量。`
    const targets = explicit.length ? explicit : mentions.slice(0, 1)
    for (const target of targets) {
      conflicts.push({
        paragraphIndex: target.index,
        paragraph: target.paragraph,
        code,
        resourceEntityId,
        resourceName,
        planDelta,
        bodyDelta: target.deltas.length ? target.deltas.reduce((sum, delta) => sum + delta, 0) : null,
        reason
      })
    }
  }
  return conflicts.sort((left, right) => left.paragraphIndex - right.paragraphIndex || left.resourceName.localeCompare(right.resourceName))
}

/**
 * 给模型的修订要求：只允许改动冲突段落，其余段落逐字保留，
 * 输出是整章正文（沿用既有正文版本事务，不做静态替换）。
 */
export function formatLedgerRevisionInstruction(input: {
  chapterPosition: number
  plan: ChapterLedgerPlanLike[]
  conflicts: ChapterLedgerRevisionConflict[]
}): string {
  const plan = input.plan.length
    ? input.plan.map((entry) => `- ${entry.resourceName}：${formatLedgerDelta(entry.delta)}`).join('\n')
    : '本章章纲没有资源定额；正文不得让任何物品数量发生变化，也不得新增消耗或获得。'
  const paragraphs = [...new Map(input.conflicts.map((conflict) => [conflict.paragraphIndex, conflict])).values()]
    .map((conflict) => `[第 ${conflict.paragraphIndex + 1} 段] ${conflict.reason}\n原文：${conflict.paragraph}`)
    .join('\n\n')
  return [
    `这是第 ${input.chapterPosition} 章的账目对齐修订。作者刚刚重新确认了本章章纲定额，账目与余额已按新定额重算。`,
    '只修改下面列出的冲突段落，其他段落必须逐字保留；不得新增或删除段落，不得改动人物、事件与场景顺序，不得引入新专名。',
    '账目以章纲定额为准：正文只能兑现定额，不能自行增删数量；改完的数量必须与定额完全一致。',
    '',
    '本章章纲定额（重新确认后的正式账目）：',
    plan,
    '',
    `受影响段落（共 ${paragraphs.length ? new Set(input.conflicts.map((conflict) => conflict.paragraphIndex)).size : 0} 段）：`,
    paragraphs || '（没有需要改写的段落）',
    '',
    '输出：修订后的整章正文（未受影响的段落原样保留）。'
  ].join('\n')
}
