import {
  AGENT_HARNESS_SLASH_SKILLS,
  type AgentHarnessSlashSkill
} from '../../../../contracts/assistant/agent-harness-protocol'

export type HarnessMentionDocument = {
  key: string
  label: string
  relativePath: string
  badge: string
  readContent: () => Promise<string>
  open: () => Promise<void> | void
}

export type HarnessModelChoice = {
  key: string
  label: string
  connectionId: string
  model: string
}

export type DetectedAtMention = {
  start: number
  end: number
  query: string
}

/**
 * Detects an active `@query` token immediately preceding `cursorIndex` in the composer textarea.
 */
export function detectAtMentionQuery(text: string, cursorIndex: number): DetectedAtMention | null {
  const safeCursor = Math.max(0, Math.min(cursorIndex, text.length))
  const before = text.slice(0, safeCursor)
  const atIdx = before.lastIndexOf('@')
  if (atIdx < 0) return null
  if (atIdx > 0 && /[\w\u4e00-\u9fa5]/.test(before[atIdx - 1]!)) {
    return null
  }
  const query = before.slice(atIdx + 1)
  if (/[\s\r\n]/.test(query) || query.length > 48) return null
  return {
    start: atIdx,
    end: safeCursor,
    query
  }
}

export function stripAtMentionToken(text: string, mention: DetectedAtMention): string {
  const head = text.slice(0, mention.start)
  const tail = text.slice(mention.end)
  return `${head}${tail}`.replace(/ {2,}/g, ' ')
}

/**
 * Detects a leading `/skill` slash command at the beginning of the composer draft.
 */
export function detectSlashSkillQuery(text: string): string | null {
  const trimmedStart = text.replace(/^\s+/, '')
  if (!trimmedStart.startsWith('/')) return null
  const firstLine = trimmedStart.split(/\r?\n/)[0] || ''
  if (firstLine.includes(' ') || firstLine.length > 24) return null
  return firstLine.slice(1).trim()
}

export function filterHarnessDocuments(
  docs: ReadonlyArray<HarnessMentionDocument>,
  query: string,
  limit = 12
): HarnessMentionDocument[] {
  const q = String(query || '').trim().toLocaleLowerCase('zh-cn')
  const mdOnly = docs.filter(d => d.relativePath.endsWith('.md') || d.relativePath === '设定/作品定义')
  if (!q) return mdOnly.slice(0, limit)
  return mdOnly
    .filter(
      item =>
        item.relativePath.toLocaleLowerCase('zh-cn').includes(q) ||
        item.label.toLocaleLowerCase('zh-cn').includes(q) ||
        item.badge.toLocaleLowerCase('zh-cn').includes(q)
    )
    .slice(0, limit)
}

export function filterHarnessSlashSkills(query: string): AgentHarnessSlashSkill[] {
  const q = String(query || '').trim().toLocaleLowerCase('zh-cn')
  if (!q) return [...AGENT_HARNESS_SLASH_SKILLS]
  const score = (skill: AgentHarnessSlashSkill): number => {
    const cmd = skill.command.toLocaleLowerCase('zh-cn')
    const id = skill.id.toLocaleLowerCase('zh-cn')
    const label = skill.label.toLocaleLowerCase('zh-cn')
    if (cmd === `/${q}` || cmd === q || id === q) return 3
    if (cmd.includes(q) || id.includes(q) || label.includes(q)) return 2
    if (skill.description.toLocaleLowerCase('zh-cn').includes(q)) return 1
    return 0
  }
  return AGENT_HARNESS_SLASH_SKILLS.filter(s => score(s) > 0).sort((a, b) => score(b) - score(a))
}

export type ToolTraceSegment = {
  text: string
  mdPath?: string
}

const TRACE_MD_PATH_RE = /((?:设定|素材|卷纲|章纲|正文)\/[^\s"'<>，。；：、]+\.md|总纲\.md)/g

export function splitToolTraceSegments(step: string): ToolTraceSegment[] {
  const raw = String(step || '')
  const segments: ToolTraceSegment[] = []
  let lastIndex = 0
  let match: RegExpExecArray | null
  TRACE_MD_PATH_RE.lastIndex = 0
  while ((match = TRACE_MD_PATH_RE.exec(raw)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ text: raw.slice(lastIndex, match.index) })
    }
    segments.push({ text: match[1]!, mdPath: match[1]! })
    lastIndex = match.index + match[1]!.length
  }
  if (lastIndex < raw.length) {
    segments.push({ text: raw.slice(lastIndex) })
  }
  return segments.length ? segments : [{ text: raw }]
}
