import type { DatabaseSync } from 'node:sqlite'
import { AppError } from '../../../core/errors/app-error'
import { normalizeStoryText } from '../domain/story-event'
import { assertStoryEventSubjectIds, assertStoryIdentifier, type StoryEventContent, type StoryEventSubjectIds } from '../domain/story-event-version'

export type EventSubjectSlot = 'character' | 'location' | 'item' | 'organization'
export type EventSubjectRef = { slot: EventSubjectSlot; entityId: string }
export type ResolvedEventSubjects = { subjectIds: StoryEventSubjectIds; characters: string[]; location: string }

const slotLabels: Record<EventSubjectSlot, string> = { character: '人物', location: '地点', item: '物品', organization: '组织' }

type EntityRow = { id: string; entity_type: string; canonical_name: string; name_status: string }

function invalid(message: string): never {
  throw new AppError('VALIDATION_ERROR', message, { recoverable: true })
}

function entity(database: DatabaseSync, projectId: string, entityId: string): EntityRow | undefined {
  return database.prepare('SELECT id, entity_type, canonical_name, name_status FROM entities WHERE project_id = ? AND id = ?')
    .get(projectId, entityId) as EntityRow | undefined
}

/** 引用只按稳定 ID 生效：ID 必须属于当前作品、类型匹配且已命名，绝不回退到姓名身份。 */
function requireNamed(database: DatabaseSync, projectId: string, entityId: string, slot: EventSubjectSlot): EntityRow {
  const row = entity(database, projectId, entityId)
  if (!row) invalid(`事件引用的${slotLabels[slot]}不存在于当前作品，请重新选择。`)
  if (row.entity_type !== slot) invalid(`事件引用的${slotLabels[slot]}类型不匹配，请重新选择。`)
  if (row.name_status !== 'named' || !String(row.canonical_name).trim()) {
    invalid(`事件引用的${slotLabels[slot]}尚未命名，请先在档案馆命名后再引用。`)
  }
  return row
}

/** 读取时的显示名解析：载荷只有 ID，名称永远取当前正式名。 */
export function readEventSubjectNames(database: DatabaseSync, projectId: string, subjectIds: StoryEventSubjectIds): {
  characters: string[]
  location: string
} {
  assertStoryEventSubjectIds(subjectIds)
  const characters = subjectIds.characters.map((id) => requireNamed(database, projectId, id, 'character').canonical_name)
  const location = subjectIds.location === null ? '' : requireNamed(database, projectId, subjectIds.location, 'location').canonical_name
  for (const id of subjectIds.items) requireNamed(database, projectId, id, 'item')
  for (const id of subjectIds.organizations) requireNamed(database, projectId, id, 'organization')
  return { characters, location }
}

/** 写入时的绑定：显式 ID 直接校验；作者只写了名字时在本次事务内落成候选档案并绑定 ID。 */
export function resolveEventSubjects(database: DatabaseSync, projectId: string, nextId: () => string,
  content: StoryEventContent, timestamp: string): ResolvedEventSubjects {
  if (content.subjectIds) {
    const names = readEventSubjectNames(database, projectId, content.subjectIds)
    return { subjectIds: { characters: [...content.subjectIds.characters], location: content.subjectIds.location,
      items: [...content.subjectIds.items], organizations: [...content.subjectIds.organizations] }, ...names }
  }
  const bind = (name: string, entityType: 'character' | 'location'): string => {
    const trimmed = name.trim()
    const normalized = normalizeStoryText(trimmed)
    const existing = database.prepare('SELECT id FROM entities WHERE project_id = ? AND entity_type = ? AND normalized_name = ?')
      .get(projectId, entityType, normalized)
    if (existing) return String(existing.id)
    // 事件里首次出现的名字成为候选档案，是否确认由作者在档案馆决定。
    const id = nextId()
    assertStoryIdentifier(id)
    database.prepare(`
      INSERT INTO entities (id, project_id, entity_type, canonical_name, normalized_name, name_status, kind, attributes_json, profile_json, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 'named', '', '{}', '{}', 'candidate', ?, ?)
    `).run(id, projectId, entityType, trimmed, normalized, timestamp, timestamp)
    return id
  }
  const characters = (content.characters ?? []).filter((name) => name.trim())
  const locationName = (content.location ?? '').trim()
  const subjectIds: StoryEventSubjectIds = {
    characters: characters.map((name) => bind(name, 'character')),
    location: locationName ? bind(locationName, 'location') : null,
    items: [], organizations: []
  }
  const names = readEventSubjectNames(database, projectId, subjectIds)
  return { subjectIds, ...names }
}

/** 事件的本书对象引用行：人物→character、地点→location、物品→item、组织→organization。 */
export function eventSubjectRefs(content: Pick<StoryEventContent, 'subjectIds'>): EventSubjectRef[] {
  const ids = content.subjectIds
  if (!ids) return []
  return [
    ...ids.characters.map((entityId) => ({ slot: 'character' as const, entityId })),
    ...(ids.location === null ? [] : [{ slot: 'location' as const, entityId: ids.location }]),
    ...ids.items.map((entityId) => ({ slot: 'item' as const, entityId })),
    ...ids.organizations.map((entityId) => ({ slot: 'organization' as const, entityId }))
  ]
}
