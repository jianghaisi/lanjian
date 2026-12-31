/**
 * Pure shared protocol for the Cursor / Codex-style `.md` AI Agent Harness.
 * Keeps `AssistantConversationRequest` 100% schema-compatible while carrying:
 *  - Harness execution mode (`agent` read+write, `plan` read-only blueprint, `ask` read-only Q&A)
 *  - Active `.md` file + live selection context
 *  - Explicit `@file.md` document references attached by the author
 */

export type AgentHarnessMode = 'agent' | 'plan' | 'ask'

export type AgentHarnessSlashSkillId =
  | 'continue'
  | 'polish'
  | 'expand'
  | 'outline'
  | 'review'
  | 'foreshadow'

export type AgentHarnessSlashSkill = {
  id: AgentHarnessSlashSkillId
  command: string
  label: string
  description: string
  recommendedMode: AgentHarnessMode
  autoAttachPath?: string
  template: string
}

export type AgentHarnessContextDoc = {
  relativePath: string
  label: string
  content: string
}

export const AGENT_HARNESS_MODES: ReadonlyArray<{
  id: AgentHarnessMode
  label: string
  shortLabel: string
  description: string
}> = [
  {
    id: 'agent',
    label: 'Agent · 读写执行',
    shortLabel: 'Agent',
    description: '可读取、检索并直接起草或更新本书 .md 文档与设定字段'
  },
  {
    id: 'plan',
    label: 'Plan · 谋篇规划',
    shortLabel: 'Plan',
    description: '只读分析本书 .md 资料，输出结构化推进方案，不直接改写文件'
  },
  {
    id: 'ask',
    label: 'Ask · 只读问答',
    shortLabel: 'Ask',
    description: '只读检索设定、伏笔与前文事实，解答疑问或核对矛盾，不改写文件'
  }
] as const

export const AGENT_HARNESS_SLASH_SKILLS: readonly AgentHarnessSlashSkill[] = [
  {
    id: 'continue',
    command: '/续写',
    label: '续写正文',
    description: '结合章纲、人物设定与前文语感，自然推进当前章节剧情',
    recommendedMode: 'agent',
    template: '请结合本章章纲、设定与前文脉络，接着当前末尾继续创作下一段剧情，重点推进：'
  },
  {
    id: 'polish',
    command: '/润色',
    label: '润色文字',
    description: '打磨句式节奏、动作细节与对白张力，保持原有剧情事实不变',
    recommendedMode: 'agent',
    template: '请在不改变原有剧情因果与人物设定的前提下，润色当前选段或段落的节奏、画面感与对白张力：'
  },
  {
    id: 'expand',
    command: '/扩写',
    label: '细节扩写',
    description: '补充感官环境、人物微表情、动作交锋与心理博弈层次',
    recommendedMode: 'agent',
    template: '请围绕以下情节节点做细节扩写，充实环境氛围、动作层次与人物博弈：'
  },
  {
    id: 'outline',
    command: '/章纲',
    label: '推演章纲',
    description: '先规划开场切入点、核心冲突转折与章末钩子方案',
    recommendedMode: 'plan',
    template: '请结合卷纲与已有前文，帮我推演接下来的章纲方案（包含开场处境、核心冲突推进与章末悬念钩子）：'
  },
  {
    id: 'review',
    command: '/审校',
    label: '一致性审校',
    description: '只读对照设定、伏笔与章纲，列出附原句依据的矛盾或遗漏',
    recommendedMode: 'ask',
    template: '请只读核对当前文档与本书设定、伏笔及前文事实是否存在时间线、战力境界、人物知情范围或性格矛盾，并附原句依据列出：'
  },
  {
    id: 'foreshadow',
    command: '/伏笔',
    label: '伏笔与关系梳理',
    description: '自动关联《设定/伏笔与关系.md》，检查或更新线索埋设与人物关系',
    recommendedMode: 'agent',
    autoAttachPath: '设定/伏笔与关系.md',
    template: '请结合《设定/伏笔与关系.md》与当前章节，梳理待回收的伏笔线索与人物阵营关系变化：'
  }
] as const

const HARNESS_MODE_HEADER_RE = /^\[HARNESS_MODE:\s*(agent|plan|ask)\]\r?\n?/i
const HARNESS_CONTEXT_BLOCK_RE = /<harness_context>\s*([\s\S]*?)\s*<\/harness_context>\r?\n*/i
const ATTACHED_FILE_TAG_RE = /<attached_md\s+path="([^"]+)"[^>]*>/gi
const ACTIVE_FILE_TAG_RE = /<active_md\s+path="([^"]+)"[^>]*>/i

/** Maximum safe UTF-16 length well within `decodeAssistantConversationRequest`'s 12,000-char limit. */
const MAX_SAFE_REQUEST_CHARS = 11_400

export function parseHarnessModeFromMessage(message: string | null | undefined): AgentHarnessMode {
  const match = HARNESS_MODE_HEADER_RE.exec(String(message ?? '').trimStart())
  if (!match) return 'agent'
  const raw = match[1]!.toLowerCase()
  if (raw === 'plan' || raw === 'ask') return raw
  return 'agent'
}

export type ParsedHarnessDisplayTurn = {
  mode: AgentHarnessMode
  activePath: string | null
  attachedPaths: string[]
  cleanText: string
}

export function parseHarnessDisplayTurn(rawMessage: string | null | undefined): ParsedHarnessDisplayTurn {
  let text = String(rawMessage ?? '')
  const mode = parseHarnessModeFromMessage(text)
  text = text.replace(HARNESS_MODE_HEADER_RE, '')

  let activePath: string | null = null
  const attachedPaths: string[] = []
  const blockMatch = HARNESS_CONTEXT_BLOCK_RE.exec(text)
  if (blockMatch) {
    const inner = blockMatch[1] || ''
    const activeMatch = ACTIVE_FILE_TAG_RE.exec(inner)
    if (activeMatch?.[1]) {
      activePath = activeMatch[1].trim()
    }
    let m: RegExpExecArray | null
    ATTACHED_FILE_TAG_RE.lastIndex = 0
    while ((m = ATTACHED_FILE_TAG_RE.exec(inner)) !== null) {
      const p = m[1]?.trim()
      if (p && !attachedPaths.includes(p)) attachedPaths.push(p)
    }
    text = text.replace(HARNESS_CONTEXT_BLOCK_RE, '')
  }

  return {
    mode,
    activePath,
    attachedPaths,
    cleanText: text.trim()
  }
}

export function compileHarnessOutgoingMessage(input: {
  prompt: string
  mode: AgentHarnessMode
  activeDoc?: { relativePath: string; snippet?: string } | null
  selectedText?: string | null
  attachedDocs?: ReadonlyArray<AgentHarnessContextDoc>
}): string {
  const cleanPrompt = String(input.prompt || '').trim()
  if (!cleanPrompt) return ''

  const hasExplicitMode = input.mode !== 'agent'
  const hasActive = Boolean(input.activeDoc?.relativePath)
  const cleanSelection = String(input.selectedText || '').trim()
  const attached = (input.attachedDocs ?? []).filter(d => d.relativePath.trim())

  // Keep pure default messages untouched when no extra context/non-default mode is attached,
  // preserving 1:1 literal prompt equality for legacy callers and unit tests.
  if (!hasExplicitMode && !hasActive && !cleanSelection && attached.length === 0) {
    return cleanPrompt.slice(0, MAX_SAFE_REQUEST_CHARS)
  }

  const modeHeader = `[HARNESS_MODE: ${input.mode}]\n`
  const reservedForPrompt = Math.min(cleanPrompt.length + 160, 6_000)
  let remainingBudget = Math.max(800, MAX_SAFE_REQUEST_CHARS - modeHeader.length - reservedForPrompt)

  const contextParts: string[] = []
  if (input.activeDoc?.relativePath) {
    const safePath = input.activeDoc.relativePath.replace(/"/g, "'")
    const alreadyAttached = attached.some(d => d.relativePath === input.activeDoc?.relativePath)
    const snippet = alreadyAttached ? '' : String(input.activeDoc.snippet || '').trim()
    if (snippet && remainingBudget > 300) {
      const sliceLen = Math.min(snippet.length, Math.min(1_800, remainingBudget - 120))
      const body = snippet.length > sliceLen ? `${snippet.slice(0, sliceLen)}\n…（其余内容可调用 read_book_markdown("${safePath}") 查看）` : snippet
      const block = `<active_md path="${safePath}">\n${body}\n</active_md>`
      contextParts.push(block)
      remainingBudget -= block.length
    } else {
      const tag = `<active_md path="${safePath}" />`
      contextParts.push(tag)
      remainingBudget -= tag.length
    }
  }

  if (cleanSelection && remainingBudget > 220) {
    const sliceLen = Math.min(cleanSelection.length, Math.min(1_600, remainingBudget - 80))
    const block = `<editor_selection chars="${cleanSelection.length}">\n${cleanSelection.slice(0, sliceLen)}\n</editor_selection>`
    contextParts.push(block)
    remainingBudget -= block.length
  }

  if (attached.length > 0) {
    const perDocBudget = Math.max(320, Math.floor(remainingBudget / attached.length) - 100)
    for (const doc of attached) {
      if (remainingBudget < 120) break
      const safePath = doc.relativePath.replace(/"/g, "'")
      const rawBody = String(doc.content || '').trim()
      const sliceLen = Math.min(rawBody.length, Math.min(2_600, perDocBudget))
      const body = !rawBody
        ? '（当前文档为空）'
        : rawBody.length > sliceLen
          ? `${rawBody.slice(0, sliceLen)}\n…（完整文本可调用 read_book_markdown("${safePath}") 读取）`
          : rawBody
      const block = `<attached_md path="${safePath}">\n${body}\n</attached_md>`
      contextParts.push(block)
      remainingBudget -= block.length
    }
  }

  const contextEnvelope = contextParts.length > 0 ? `<harness_context>\n${contextParts.join('\n')}\n</harness_context>\n` : ''
  const combined = `${modeHeader}${contextEnvelope}${cleanPrompt}`
  return combined.length <= MAX_SAFE_REQUEST_CHARS ? combined : combined.slice(0, MAX_SAFE_REQUEST_CHARS)
}
