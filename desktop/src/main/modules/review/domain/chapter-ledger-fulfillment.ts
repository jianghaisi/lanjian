/** 章纲确认即记账；正文只产生审核发现，绝不反向修改账目。 */
export type ChapterLedgerPlanEntry = {
  resourceEntityId: string
  resourceName: string
  delta: number
  note: string
}

export type ChapterLedgerFinding = {
  code: 'ledger.PLAN_UNFULFILLED' | 'ledger.DELTA_MISMATCH'
  severity: 'warning'
  title: string
  rationale: string
  evidenceJson: string
  suggestedAction: string
}

export function formatLedgerDelta(delta: number): string {
  return delta > 0 ? `+${delta}` : String(delta)
}

export function auditChapterLedgerFulfillment(content: string, plans: ChapterLedgerPlanEntry[]): ChapterLedgerFinding[] {
  const body = content.trim()
  if (!body) return []
  return plans.flatMap((plan): ChapterLedgerFinding[] => {
    const name = plan.resourceName.trim()
    if (!name) return []
    const present = body.includes(name)
    const explicit = present ? ledgerDeltasInText(body, name) : []
    if (present && (!explicit.length || explicit.reduce((total, delta) => total + delta, 0) === plan.delta)) return []
    const actual = explicit.reduce((total, delta) => total + delta, 0)
    const mismatch = present
    return [{
      code: mismatch ? 'ledger.DELTA_MISMATCH' : 'ledger.PLAN_UNFULFILLED',
      severity: 'warning',
      title: `账目兑现 · ${name}`,
      rationale: mismatch
        ? `章纲定额要求「${name}」变化 ${formatLedgerDelta(plan.delta)}，正文明确写出 ${formatLedgerDelta(actual)}，请核对；账目不会因正文自动修改。`
        : `章纲定额要求「${name}」变化 ${formatLedgerDelta(plan.delta)}，但正文中没有出现该物品。账目已按章纲记账，不会因正文自动修改。`,
      evidenceJson: JSON.stringify({ resourceEntityId: plan.resourceEntityId, resourceName: name, delta: plan.delta, note: plan.note, ...(mismatch ? { bodyDelta: actual } : {}) }),
      suggestedAction: '在正文中写出与章纲一致的获得或消耗；若章纲定额有误，请修改章纲后重新确认。'
    }]
  })
}

/** 只解析带明确方向的阿拉伯数字；余额和不明确叙述不当作变化量。 */
export function ledgerDeltasInText(body: string, name: string): number[] {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const matches: number[] = []
  for (const match of body.matchAll(new RegExp(`${escaped}\\s*[：:]\\s*([+-]\\d+)`, 'g'))) matches.push(Number(match[1]))
  const actions = { '消耗': -1, '花费': -1, '花掉': -1, '花了': -1, '用掉': -1, '失去': -1, '减少': -1, '获得': 1, '得到': 1, '增加': 1, '拾得': 1 }
  for (const match of body.matchAll(new RegExp(`(消耗|花费|花掉|花了|用掉|失去|减少|获得|得到|增加|拾得)\\s*(\\d+)\\s*(?:枚|块|个|件|张|本|把)?\\s*${escaped}`, 'g'))) {
    matches.push(actions[match[1] as keyof typeof actions] * Number(match[2]))
  }
  return matches
}

export function formatChapterLedgerContext(plans: ChapterLedgerPlanEntry[]): string {
  if (!plans.length) return '本章章纲没有资源定额；不得擅自让物品数量发生变化。'
  return plans
    .map((plan) => `- ${plan.resourceName}：${formatLedgerDelta(plan.delta)}${plan.note ? `（${plan.note}）` : ''}`)
    .join('\n')
}
