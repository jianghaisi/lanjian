/**
 * 事件四槽位身份（PRD R8 / AC2）。
 *
 * 事件引用的本书对象一律是稳定 ID：人物、地点、物品、组织都按档案 ID 选择，
 * 姓名只是显示值（主进程按 `entities.canonical_name` 现解析）。
 * 这里只做纯整形：界面选择 → `subjectIds` 入参；不猜名字，也不新建缺席对象。
 */
export const eventSubjectSlots = [
  { slot: 'characters', label: '人物', multiple: true, required: true },
  { slot: 'location', label: '地点', multiple: false, required: false },
  { slot: 'items', label: '物品', multiple: true, required: false },
  { slot: 'organizations', label: '组织', multiple: true, required: false }
]

const entityTypeOf = { characters: 'character', location: 'location', items: 'item', organizations: 'organization' }

export function emptyEventSubjectSelection() {
  return { characters: [], location: '', items: [], organizations: [] }
}

/** 读取事件行上的 `subjectIds` 并回填成选择状态；没有 ID 身份时返回 null（走历史姓名）。 */
export function eventSubjectSelection(subjectIds) {
  if (!subjectIds) return null
  return {
    characters: [...subjectIds.characters],
    location: subjectIds.location ?? '',
    items: [...subjectIds.items],
    organizations: [...subjectIds.organizations]
  }
}

/**
 * 选择状态 → `subjectIds`；人物为空时返回 null，
 * 因为「有 ID 身份但没有人物」不是合法载荷（主进程同样拒绝）。
 */
export function eventSubjectIdsFromSelection(selection) {
  if (!selection) return null
  const characters = [...selection.characters].filter(Boolean)
  if (!characters.length) return null
  return {
    characters,
    location: selection.location ? selection.location : null,
    items: [...selection.items].filter(Boolean),
    organizations: [...selection.organizations].filter(Boolean)
  }
}

/** 某个槽位可选的档案：只列该类型的对象，选中状态来自当前选择。 */
export function eventSubjectOptions(entities, selection, slot) {
  const entityType = entityTypeOf[slot]
  const chosen = slot === 'location'
    ? new Set(selection?.location ? [selection.location] : [])
    : new Set(selection?.[slot] ?? [])
  return (entities ?? [])
    .filter((entity) => entity.entityType === entityType && entity.status !== 'archived')
    .map((entity) => {
      const nameStatus = entity.nameStatus ?? 'named'
      const label = String(entity.canonicalName ?? '').trim() || (nameStatus === 'unnamed' ? '待命名' : '未命名对象')
      return { entityId: entity.id, label, nameStatus, selected: chosen.has(entity.id) }
    })
    .sort((left, right) => left.label.localeCompare(right.label, 'zh-CN') || left.entityId.localeCompare(right.entityId))
}

/** 勾选/取消（人物、物品、组织可多选；地点单选）。 */
export function toggleEventSubject(selection, slot, entityId) {
  const next = {
    characters: [...selection.characters],
    location: selection.location,
    items: [...selection.items],
    organizations: [...selection.organizations]
  }
  if (slot === 'location') {
    next.location = next.location === entityId ? '' : entityId
    return next
  }
  const list = next[slot]
  next[slot] = list.includes(entityId) ? list.filter((id) => id !== entityId) : [...list, entityId]
  return next
}

