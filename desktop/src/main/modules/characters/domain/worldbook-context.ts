import { createHash } from 'node:crypto'
import { readWorldbookProfile } from '../../../../contracts/characters/worldbook'
import type { ContextCandidate } from '../../assistant/domain/context-compiler'

export type WorldbookEntity = { id: string; type: string; name: string; profile: unknown }
export type WorldbookChapter = { id: number; position: number }
export type WorldbookRelation = { subjectEntityId: string; objectEntityId: string; predicate: string; notes: string }
export const worldbookVersionPrefix = '世界书依据指纹：'

export function worldbookFingerprint(entities: WorldbookEntity[], chapters: WorldbookChapter[], relations: WorldbookRelation[] = []): string {
  return createHash('sha256').update(JSON.stringify({
    entities: [...entities].sort((a, b) => a.id.localeCompare(b.id)),
    chapters: [...chapters].sort((a, b) => a.id - b.id),
    relations: [...relations].sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)))
  })).digest('hex')
}

export function worldbookContextVersion(context: string): string | null {
  return context.match(/(?:^|\n)世界书依据指纹：([a-f0-9]{64})(?:\n|$)/)?.[1] ?? null
}

export function selectWorldbookContext(input: {
  entities: WorldbookEntity[]; chapters: WorldbookChapter[]; relations: WorldbookRelation[]; chapterId?: number; focus: string
  /** 本章事件/章纲引用的实体 ID：命中按引用，不依赖名称出现在任何文本里。 */
  entityRefIds?: Iterable<string>
}): ContextCandidate[] {
  const { entities, chapters, chapterId, relations } = input
  const selected: ContextCandidate[] = []
  const included = new Set<string>()
  const focus = input.focus.normalize('NFKC').toLocaleLowerCase()
  const entityRefIds = new Set(input.entityRefIds ?? [])
  for (const entity of entities) {
    const book = readWorldbookProfile(entity.profile)
    const reasons: string[] = []
    if (book?.alwaysInclude || entity.type === 'world_rule') reasons.push('全书规则')
    if (chapterId && book?.chapterIds.includes(chapterId)) reasons.push('作者绑定本章')
    if (entityRefIds.has(entity.id)) reasons.push('本章实体引用命中')
    if (entity.name.trim() && focus.includes(entity.name.normalize('NFKC').toLocaleLowerCase())) reasons.push('本章名称命中')
    if (!reasons.length) continue
    included.add(entity.id)
    // 世界规则既有 statement 是公开正式设定；其它未分类字段及作者备注不发送。
    const legacyStatement = entity.type === 'world_rule' && entity.profile && typeof entity.profile === 'object'
      ? (entity.profile as { statement?: unknown }).statement : undefined
    const projection = book ? { description: book.description }
      : typeof legacyStatement === 'string' && legacyStatement.trim()
        ? { statement: legacyStatement }
        : { limitation: '旧条目尚未配置公开字段；原始资料不进入生成提示，请作者核对。' }
    selected.push({ id: `worldbook:${entity.id}`, sourceId: entity.id, sourceType: 'worldbook-entry',
      label: `世界书 · ${entity.name}`, content: `世界书条目（稳定设定，不代替章前状态）：\n${JSON.stringify({ id: entity.id, type: entity.type, name: entity.name, ...projection })}`,
      authority: 'required', priority: 790, truncationPolicy: 'never', relevanceReasons: reasons })
  }
  // Relationship notes are unclassified: names and predicates may encode private
  // author detail, so do not send them as a bypass.
  selected.push({ id: 'workspace:worldbook-state', sourceId: 'worldbook-state', sourceType: 'worldbook-state',
    label: '世界书使用边界', content: `${worldbookVersionPrefix}${worldbookFingerprint(entities, chapters, relations)}\n已按本章选择 ${included.size} 项设定。未列出的设定不是不存在。作者备注和未分类旧档案原文不发送。未分类关系备注不作为生成依据。审校请引用条目身份及正文证据指出冲突，不得把未发生计划当作事实。`,
    authority: 'required', priority: 890, truncationPolicy: 'never', relevanceReasons: ['信息边界与来源版本'] })
  return selected
}
