import type {
  ForeshadowActionView,
  ForeshadowView,
  FoundationCharacter,
  IdeaView,
  RealmLevel,
  ResearchSource,
  SourceCard,
  StoryEntityRelationView,
  StoryEntityView
} from '../index'

export type MarkdownSectionBlock = {
  heading: string
  body: string
}

function normalizeNewlines(raw: string | null | undefined): string {
  return String(raw ?? '').replace(/\r\n?/g, '\n')
}

function defaultUuid(): string {
  return globalThis.crypto.randomUUID()
}

/**
 * Splits Markdown by `## Heading` blocks while gracefully capturing any leading
 * freeform text written before the first `## ` heading.
 */
export function splitH2Sections(raw: string, fallbackHeading: string): MarkdownSectionBlock[] {
  const text = normalizeNewlines(raw).trim()
  if (!text) return []

  const lines = text.split('\n')
  const blocks: MarkdownSectionBlock[] = []
  let currentHeading: string | null = null
  let buffer: string[] = []

  const flush = () => {
    const body = buffer.join('\n').trim()
    if (currentHeading !== null) {
      const cleanHeading = currentHeading.trim()
      if (cleanHeading) {
        blocks.push({ heading: cleanHeading, body })
      }
    } else if (body) {
      const bodyLines = body.split('\n')
      const firstLine = bodyLines[0]!.replace(/^#+\s*/, '').trim()
      const rest = bodyLines.slice(1).join('\n').trim()
      if (rest) {
        blocks.push({ heading: firstLine.slice(0, 120) || fallbackHeading, body: rest })
      } else {
        blocks.push({ heading: fallbackHeading, body: firstLine })
      }
    }
    buffer = []
  }

  for (const line of lines) {
    const h2Match = /^##\s+(.+?)\s*$/.exec(line)
    if (h2Match) {
      flush()
      currentHeading = h2Match[1]!
    } else {
      buffer.push(line)
    }
  }
  flush()
  return blocks
}

/* -------------------------------------------------------------------------- */
/* 1. 设定/人物设定.md ↔ FoundationCharacter[]                                  */
/* -------------------------------------------------------------------------- */

export function serializeCharactersMd(characters: ReadonlyArray<FoundationCharacter> | null | undefined): string {
  const list = characters ?? []
  if (!list.length) return ''
  return list
    .filter(item => String(item.name || '').trim())
    .map(item => {
      const name = String(item.name).trim()
      const intro = normalizeNewlines(item.introduction).trim()
      return intro ? `## ${name}\n${intro}` : `## ${name}`
    })
    .join('\n\n')
}

export function parseCharactersMd(
  markdown: string,
  existing: ReadonlyArray<FoundationCharacter> = [],
  makeId: () => string = defaultUuid
): FoundationCharacter[] {
  const text = normalizeNewlines(markdown).trim()
  if (!text) return []

  const lines = text.split('\n')
  const rawBlocks: Array<{ name: string; introduction: string }> = []
  let currentName: string | null = null
  let buffer: string[] = []

  const flush = () => {
    if (currentName !== null) {
      const name = currentName.trim().slice(0, 120)
      if (name) {
        rawBlocks.push({ name, introduction: buffer.join('\n').trim().slice(0, 2000) })
      }
    } else {
      const leading = buffer.join('\n').trim()
      if (leading) {
        const leadingLines = leading.split('\n')
        const first = leadingLines[0]!.replace(/^#+\s*/, '').trim().slice(0, 120)
        const rest = leadingLines.slice(1).join('\n').trim().slice(0, 2000)
        if (first) {
          rawBlocks.push({ name: first, introduction: rest })
        }
      }
    }
    buffer = []
  }

  for (const line of lines) {
    const match = /^##\s+(.+?)\s*$/.exec(line)
    if (match) {
      flush()
      currentName = match[1]!
    } else {
      buffer.push(line)
    }
  }
  flush()

  const usedIds = new Set<string>()
  return rawBlocks.slice(0, 200).map((block, index) => {
    const byName = existing.find(item => item.name.trim() === block.name && !usedIds.has(item.id))
    const byIndex = !byName && existing[index] && !usedIds.has(existing[index]!.id) ? existing[index] : undefined
    const chosenId = byName?.id || byIndex?.id || makeId()
    usedIds.add(chosenId)
    return {
      id: chosenId,
      name: block.name,
      introduction: block.introduction
    }
  })
}

/* -------------------------------------------------------------------------- */
/* 2. 设定/境界与力量.md ↔ PowerSystem + RealmLevel[]                            */
/* -------------------------------------------------------------------------- */

export type RealmsMarkdownPayload = {
  overview: string
  useRealms: boolean
  realms: RealmLevel[]
}

export function serializeRealmsMd(input: {
  overview?: string | null
  realms?: ReadonlyArray<RealmLevel> | null
}): string {
  const overview = normalizeNewlines(input.overview).trim()
  const realms = (input.realms ?? []).filter(r => String(r.name || '').trim())
  if (!overview && !realms.length) return ''

  const parts: string[] = []
  if (overview || realms.length) {
    parts.push(`# 力量体系总述\n${overview || ''}`.trimEnd())
  }
  if (realms.length) {
    const realmBlocks = realms
      .map((r, i) => {
        const name = String(r.name).trim()
        const desc = normalizeNewlines(r.description).trim()
        const displayDesc = desc === '待补充' ? '' : desc
        return displayDesc ? `## ${i + 1}. ${name}\n${displayDesc}` : `## ${i + 1}. ${name}`
      })
      .join('\n\n')
    parts.push(`# 境界等级\n${realmBlocks}`)
  }
  return parts.join('\n\n')
}

export function parseRealmsMd(
  markdown: string,
  existing: ReadonlyArray<RealmLevel> = [],
  makeId: () => string = defaultUuid
): RealmsMarkdownPayload {
  const text = normalizeNewlines(markdown).trim()
  if (!text) {
    return { overview: '', useRealms: false, realms: [] }
  }

  const lines = text.split('\n')
  const overviewLines: string[] = []
  const realmBlocks: Array<{ name: string; description: string }> = []

  let section: 'overview' | 'realms' = 'overview'
  let currentRealmName: string | null = null
  let realmBuffer: string[] = []

  const flushRealm = () => {
    if (currentRealmName !== null) {
      const strippedName = currentRealmName
        .replace(/^\d+[\.\、\s]+/, '')
        .trim()
        .slice(0, 120)
      if (strippedName) {
        const desc = realmBuffer.join('\n').trim().slice(0, 5000) || '待补充'
        realmBlocks.push({ name: strippedName, description: desc })
      }
    }
    currentRealmName = null
    realmBuffer = []
  }

  for (const line of lines) {
    const h1 = /^#\s+(.+?)\s*$/.exec(line)
    if (h1) {
      flushRealm()
      const title = h1[1]!
      if (/境界|等级|阶梯|层次/.test(title) && !/总述/.test(title)) {
        section = 'realms'
      } else {
        section = 'overview'
      }
      continue
    }
    const h2 = /^##\s+(.+?)\s*$/.exec(line)
    if (h2) {
      flushRealm()
      section = 'realms'
      currentRealmName = h2[1]!
      continue
    }
    if (section === 'realms' && currentRealmName !== null) {
      realmBuffer.push(line)
    } else {
      overviewLines.push(line)
    }
  }
  flushRealm()

  const usedIds = new Set<string>()
  const realms: RealmLevel[] = realmBlocks.map((item, idx) => {
    const byName = existing.find(r => r.name.trim() === item.name && !usedIds.has(r.id))
    const byIdx = !byName && existing[idx] && !usedIds.has(existing[idx]!.id) ? existing[idx] : undefined
    const id = byName?.id || byIdx?.id || makeId()
    usedIds.add(id)
    return { id, name: item.name, description: item.description }
  })

  return {
    overview: overviewLines.join('\n').trim(),
    useRealms: realms.length > 0,
    realms
  }
}

/* -------------------------------------------------------------------------- */
/* 3. 设定/金手指与系统模板.md ↔ CheatSystem + systemTemplate                   */
/* -------------------------------------------------------------------------- */

export type SystemMarkdownPayload = {
  overview: string
  useSystem: boolean
  systemTemplate: string
}

export function serializeSystemMd(input: {
  overview?: string | null
  systemTemplate?: string | null
}): string {
  const overview = normalizeNewlines(input.overview).trim()
  const tpl = normalizeNewlines(input.systemTemplate).trim()
  if (!overview && !tpl) return ''

  const parts: string[] = []
  if (overview || tpl) {
    parts.push(`# 金手指与特殊优势\n${overview}`)
  }
  if (tpl) {
    parts.push(`# 系统界面固定模板\n\`\`\`text\n${tpl}\n\`\`\``)
  }
  return parts.join('\n\n')
}

export function parseSystemMd(markdown: string): SystemMarkdownPayload {
  const text = normalizeNewlines(markdown).trim()
  if (!text) {
    return { overview: '', useSystem: false, systemTemplate: '' }
  }

  const lines = text.split('\n')
  const overviewLines: string[] = []
  const templateLines: string[] = []
  let section: 'overview' | 'template' = 'overview'

  for (const line of lines) {
    const h1 = /^#\s+(.+?)\s*$/.exec(line)
    if (h1 && !line.startsWith('##')) {
      const heading = h1[1]!
      if (/模板|界面|弹窗/.test(heading) && !/特殊优势|总述/.test(heading)) {
        section = 'template'
        continue
      }
      if (/金手指|特殊优势|总述/.test(heading)) {
        section = 'overview'
        continue
      }
    }
    if (section === 'template') templateLines.push(line)
    else overviewLines.push(line)
  }

  let tpl = templateLines.join('\n').trim()
  const fenced = /^```[^\n]*\n([\s\S]*?)\n```$/.exec(tpl)
  if (fenced) {
    tpl = fenced[1]!.trim()
  }

  return {
    overview: overviewLines.join('\n').trim(),
    useSystem: Boolean(tpl),
    systemTemplate: tpl
  }
}

/* -------------------------------------------------------------------------- */
/* 4. 素材/灵感便签.md ↔ IdeaView[]                                             */
/* -------------------------------------------------------------------------- */

export type ParsedIdeaBlock = {
  id?: string
  title: string
  content: string
  targetType: IdeaView['targetType']
  generationSource?: IdeaView['generationSource']
}

export function serializeIdeasMd(ideas: ReadonlyArray<IdeaView> | null | undefined): string {
  const list = ideas ?? []
  if (!list.length) return ''
  return list
    .map(item => {
      const title = String(item.title || '灵感便签').trim()
      const content = normalizeNewlines(item.content).trim()
      return content ? `## ${title}\n${content}` : `## ${title}`
    })
    .join('\n\n')
}

export function parseIdeasMd(markdown: string, existing: ReadonlyArray<IdeaView> = []): ParsedIdeaBlock[] {
  const sections = splitH2Sections(markdown, '灵感便签')
  const usedIds = new Set<string>()

  return sections
    .map((sec, idx): ParsedIdeaBlock | null => {
      const title = sec.heading.slice(0, 200).trim()
      const content = (sec.body.trim() || sec.heading.trim()).slice(0, 50_000)
      if (!title || !content) return null
      const byTitle = existing.find(item => item.title.trim() === title && !usedIds.has(item.id))
      const byIdx = !byTitle && existing[idx] && !usedIds.has(existing[idx]!.id) ? existing[idx] : undefined
      const matched = byTitle || byIdx
      if (matched) usedIds.add(matched.id)
      return {
        ...(matched ? { id: matched.id } : {}),
        ...(matched?.generationSource ? { generationSource: matched.generationSource } : {}),
        targetType: matched ? matched.targetType : null,
        title,
        content
      }
    })
    .filter((item): item is ParsedIdeaBlock => item !== null)
}

/* -------------------------------------------------------------------------- */
/* 5. 素材/自备资料.md & 素材/联网采风.md ↔ SourceCard[]                        */
/* -------------------------------------------------------------------------- */

export type ParsedSourceBlock = {
  id?: string
  title: string
  excerpt: string
  userNotes: string
  url?: string
  references?: ResearchSource[]
}

export function serializeSourcesMd(sources: ReadonlyArray<SourceCard> | null | undefined): string {
  const list = sources ?? []
  if (!list.length) return ''
  return list
    .map(card => {
      const title = String(card.title || '参考资料').trim()
      const bodyParts: string[] = []
      const excerpt = normalizeNewlines(card.excerpt).trim()
      const notes = normalizeNewlines(card.userNotes).trim()
      if (excerpt) bodyParts.push(excerpt)
      if (notes && notes !== excerpt) {
        bodyParts.push(excerpt ? `> 笔记：${notes}` : notes)
      }
      if (card.references?.length) {
        const refs = card.references.map(r => `- [${r.title}](${r.url})`).join('\n')
        bodyParts.push(`### 来源链接\n${refs}`)
      } else if (card.url) {
        bodyParts.push(`> 来源：${card.url}`)
      }
      return bodyParts.length ? `## ${title}\n${bodyParts.join('\n\n')}` : `## ${title}`
    })
    .join('\n\n')
}

function extractUrls(text: string): ResearchSource[] {
  const results: ResearchSource[] = []
  const seen = new Set<string>()
  const mdLinkRegex = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g
  let match: RegExpExecArray | null
  while ((match = mdLinkRegex.exec(text)) !== null) {
    const title = match[1]!.trim().slice(0, 200)
    const url = match[2]!.trim()
    if (!seen.has(url)) {
      seen.add(url)
      results.push({ title: title || url, url })
    }
  }
  const bareUrlRegex = /https?:\/\/[^\s)>]+/g
  while ((match = bareUrlRegex.exec(text)) !== null) {
    const url = match[0]!.trim()
    if (!seen.has(url)) {
      seen.add(url)
      results.push({ title: url.slice(0, 200), url })
    }
  }
  return results.slice(0, 50)
}

export function parseSourcesMd(
  markdown: string,
  existing: ReadonlyArray<SourceCard> = [],
  kind: 'manual' | 'web' = 'manual'
): ParsedSourceBlock[] {
  const sections = splitH2Sections(markdown, kind === 'web' ? '联网采风记录' : '参考资料')
  const usedIds = new Set<string>()

  return sections
    .map((sec, idx): ParsedSourceBlock | null => {
      const title = sec.heading.slice(0, 200).trim()
      if (!title) return null

      let cleanBody = sec.body
        .replace(/\n*###\s+来源链接[\s\S]*$/m, '')
        .replace(/^>\s*来源：https?:\/\/\S+\s*$/gm, '')
        .trim()

      let userNotes = ''
      cleanBody = cleanBody
        .replace(/^>\s*笔记：(.+)$/gm, (_m, note) => {
          userNotes = String(note).trim()
          return ''
        })
        .trim()

      const excerpt = (cleanBody || sec.heading).slice(0, 20_000).trim()
      if (!excerpt && !userNotes) return null

      const byTitle = existing.find(item => item.title.trim() === title && !usedIds.has(item.id))
      const byIdx = !byTitle && existing[idx] && !usedIds.has(existing[idx]!.id) ? existing[idx] : undefined
      const matched = byTitle || byIdx
      if (matched) usedIds.add(matched.id)

      const extractedRefs = extractUrls(sec.body)
      const references =
        extractedRefs.length > 0
          ? extractedRefs
          : matched?.references?.length
            ? matched.references
            : kind === 'web'
              ? [{ title, url: 'https://lanjian.local/web-research-note' }]
              : undefined

      return {
        ...(matched ? { id: matched.id } : {}),
        title,
        excerpt,
        userNotes: userNotes || matched?.userNotes || '',
        ...(matched?.url ? { url: matched.url } : {}),
        ...(references ? { references } : {})
      }
    })
    .filter((item): item is ParsedSourceBlock => item !== null)
}

/* -------------------------------------------------------------------------- */
/* 6. 设定/伏笔与关系.md ↔ Verbatim SourceCard + Legacy Foreshadow/Relation Seed */
/* -------------------------------------------------------------------------- */

export const FORESHADOW_RELATIONS_PROVIDER = 'foreshadow-relations-md'
export const FORESHADOW_RELATIONS_TITLE = '伏笔与人物关系'
const FORESHADOW_CONT_MARKER = '<!-- lanjian-foreshadow-cont -->'
const FORESHADOW_CARD_FIELD_MAX = 19_000

export function isReservedSystemSourceCard(card: Pick<SourceCard, 'provider'> | null | undefined): boolean {
  return Boolean(card && (card.provider === 'idea' || card.provider === FORESHADOW_RELATIONS_PROVIDER))
}

export function serializeForeshadowRelationsCard(
  card: Pick<SourceCard, 'excerpt' | 'userNotes'> | null | undefined
): string {
  if (!card) return ''
  const excerpt = normalizeNewlines(card.excerpt)
  const notes = normalizeNewlines(card.userNotes)
  if (!notes) return excerpt
  if (notes.startsWith(FORESHADOW_CONT_MARKER)) {
    return `${excerpt}${notes.slice(FORESHADOW_CONT_MARKER.length)}`
  }
  return excerpt ? `${excerpt}\n\n${notes}` : notes
}

export function splitForeshadowRelationsToCardFields(
  markdown: string
): { title: string; excerpt: string; userNotes: string } | null {
  const normalized = normalizeNewlines(markdown)
  if (!normalized.trim()) return null
  const clamped = normalized.slice(0, FORESHADOW_CARD_FIELD_MAX * 2)
  if (clamped.length <= FORESHADOW_CARD_FIELD_MAX) {
    return {
      title: FORESHADOW_RELATIONS_TITLE,
      excerpt: clamped,
      userNotes: ''
    }
  }
  const head = clamped.slice(0, FORESHADOW_CARD_FIELD_MAX)
  const tail = clamped.slice(FORESHADOW_CARD_FIELD_MAX)
  return {
    title: FORESHADOW_RELATIONS_TITLE,
    excerpt: head,
    userNotes: `${FORESHADOW_CONT_MARKER}${tail}`.slice(0, 20_000)
  }
}

const FORESHADOW_STATUS_LABELS: Record<string, string> = {
  open: '待回收',
  resolved: '已回收',
  discarded: '已弃置'
}

const FORESHADOW_ACTION_LABELS: Record<string, string> = {
  plant: '埋设',
  advance: '推进',
  misdirect: '误导',
  hold: '悬置',
  resolve: '回收',
  discard: '放弃'
}

export function seedForeshadowRelationsMd(input: {
  foreshadows?: ReadonlyArray<ForeshadowView> | null
  actions?: ReadonlyArray<ForeshadowActionView> | null
  entities?: ReadonlyArray<StoryEntityView> | null
  relations?: ReadonlyArray<StoryEntityRelationView> | null
}): string {
  const foreshadows = input.foreshadows ?? []
  const actions = input.actions ?? []
  const entities = input.entities ?? []
  const relations = input.relations ?? []
  if (!foreshadows.length && !relations.length) return ''

  const sections: string[] = []

  if (foreshadows.length) {
    const blocks = foreshadows.map(item => {
      const status = FORESHADOW_STATUS_LABELS[item.status] || item.status
      const planted = item.plantedChapterId ? `第 ${item.plantedChapterId} 章埋设` : ''
      const payoff = item.payoffChapterId ? `第 ${item.payoffChapterId} 章回收` : ''
      const meta = [status, planted, payoff].filter(Boolean).join(' · ')
      const relatedActions = actions
        .filter(act => act.foreshadowId === item.id)
        .map(act => {
          const actLabel = FORESHADOW_ACTION_LABELS[act.action] || act.action
          const chPrefix = act.chapterId ? `第 ${act.chapterId} 章` : '全局'
          const desc = normalizeNewlines(act.description).trim()
          return `- [${chPrefix} · ${actLabel}] ${desc || item.title}`
        })
      return [`## ${item.title}${meta ? `（${meta}）` : ''}`, ...relatedActions].join('\n')
    })
    sections.push(`# 伏笔追踪\n\n${blocks.join('\n\n')}`)
  }

  if (relations.length) {
    const nameById = new Map(entities.map(ent => [ent.id, ent.canonicalName || ent.id]))
    const lines = relations.map(rel => {
      const subj = nameById.get(rel.subjectEntityId) || rel.subjectEntityId
      const obj = nameById.get(rel.objectEntityId) || rel.objectEntityId
      const note = normalizeNewlines(rel.notes).trim()
      return note
        ? `- **${subj}** → ${rel.predicate} → **${obj}**：${note}`
        : `- **${subj}** → ${rel.predicate} → **${obj}**`
    })
    sections.push(`# 人物与势力关系\n\n${lines.join('\n')}`)
  }

  return sections.join('\n\n')
}
