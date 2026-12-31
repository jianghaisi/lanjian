import { parseHarnessDisplayTurn } from '../../../../contracts/assistant/agent-harness-protocol'

// Conversation history labels are derived from the author's own words; nothing here is a book store.
export type ConversationTurn = { role: string; content: string }
export type ConversationMeta = { title: string }
export const conversationTitleLimit = 18

export function conversationTitle(turns: ReadonlyArray<ConversationTurn>, fallback = '新对话'): string {
  const first = turns.find(turn => turn.role === 'user' && turn.content.trim())
  if (!first) return fallback
  const clean = parseHarnessDisplayTurn(first.content).cleanText || first.content
  const text = clean.replace(/\s+/g, ' ').trim()
  if (!text) return fallback
  return text.length > conversationTitleLimit ? text.slice(0, conversationTitleLimit) + '…' : text
}

export function normalizeConversationTitle(value: string): string {
  const text = value.replace(/\s+/g, ' ').trim()
  return text.length > 40 ? text.slice(0, 40) : text
}

export function matchesConversation(query: string, meta: ConversationMeta): boolean {
  const keyword = query.trim().toLowerCase()
  return !keyword || meta.title.toLowerCase().includes(keyword)
}

export function conversationDate(value: number, now = Date.now()): string {
  if (!Number.isFinite(value) || value <= 0) return '时间未知'
  const date = new Date(value), today = new Date(now)
  const clock = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
  if (date.toDateString() === today.toDateString()) return `今天 ${clock}`
  const yesterday = new Date(now)
  yesterday.setDate(yesterday.getDate() - 1)
  if (date.toDateString() === yesterday.toDateString()) return `昨天 ${clock}`
  return `${date.getMonth() + 1}月${date.getDate()}日 ${clock}`
}
