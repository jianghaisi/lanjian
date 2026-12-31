import type { WritingAgentSelection } from '../../../../contracts/assistant/types'
import type { LiteraryFinding } from '../../../../contracts/review/types'

export type FindingTarget =
  | { kind: 'located'; selection: WritingAgentSelection }
  | { kind: 'missing' }
  | { kind: 'ambiguous' }

/**
 * 审校批注只带逐字引文，不带偏移量。按引文在当前正文里定位，把作用域交回作者看得见的那句话。
 * 引文出现多次时算歧义：宁可让作者手动选中，也不猜一处改错。
 */
export function locateFindingTarget(draft: string, quote: string): FindingTarget {
  const text = (quote || '').trim()
  if (!text) return { kind: 'missing' }
  const start = draft.indexOf(text)
  if (start < 0) return { kind: 'missing' }
  if (draft.indexOf(text, start + text.length) >= 0) return { kind: 'ambiguous' }
  return { kind: 'located', selection: { start, end: start + text.length, text } }
}

/** 润色指令只使用批注自身的问题与修改方向，不追加新的改写目标。 */
export function polishFindingInstruction(finding: Pick<LiteraryFinding, 'reason' | 'correction'>): string {
  const reason = (finding?.reason || '').trim()
  const correction = (finding?.correction || '').trim()
  return [
    '按审校批注润色这一段。',
    ...(reason ? [`【本次必须处理的问题】\n${reason}`] : []),
    ...(correction ? [`【修改方向】\n${correction}`] : []),
    '只改善措辞、语气、节奏与对白自然度；保持原有事实、因果、视角、段落功能与篇幅方向。'
  ].join('\n\n')
}
