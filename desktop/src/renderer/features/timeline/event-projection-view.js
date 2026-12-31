export function activeEventRows(projection) {
  if (!projection) return []
  const lifecycles = new Map(projection.state.lifecycles.map((item) => [item.eventId, item]))
  return projection.approved.map((item) => eventRow(item, lifecycles.get(item.eventId)))
}

export function archivedEventRows(projection) {
  if (!projection) return []
  return projection.archived.flatMap((item) => {
    const version = item.candidate || item.approved
    return version ? [eventRow(version, item.lifecycle)] : []
  })
}

export function candidateEventRows(projection) {
  if (!projection) return []
  const lifecycles = new Map(projection.state.lifecycles.map((item) => [item.eventId, item]))
  return projection.candidates.map((item) => ({ ...eventRow(item, lifecycles.get(item.eventId)), _unifiedCandidate: true }))
}

export function eventRow(version, lifecycle) {
  const content = version.content
  const row = {
    id: version.eventId,
    title: content.title || '',
    time: content.time,
    characters: [...content.characters],
    location: content.location,
    event: content.event,
    result: content.result || '',
    // 有稳定 ID 身份的行带上 subjectIds：编辑时按 ID 提交，姓名只用于显示。
    ...(content.subjectIds
      ? { subjectIds: {
        characters: [...content.subjectIds.characters],
        location: content.subjectIds.location,
        items: [...content.subjectIds.items],
        organizations: [...content.subjectIds.organizations]
      } }
      : {}),
    evidenceRefs: content.evidenceRefs.map((item) => ({ ...item })),
    confidence: content.confidence,
    versionId: version.versionId,
    lifecycleId: lifecycle?.id || '',
    granularity: version.granularity,
    phase: version.phase,
    ...(version.settlement ? { settlement: { ...version.settlement } } : {}),
    creator: version.creator,
    sources: version.sources.map((item) => ({ relation: item.relation, source: { ...item.source } }))
  }
  return { ...row, _baseline: JSON.stringify(eventContentFromRow(row)) }
}

export function eventContentFromRow(row) {
  const characters = Array.isArray(row.characters)
    ? row.characters.map((item) => String(item).trim()).filter(Boolean)
    : String(row.characters || '').split(/[、,，]/).map((item) => item.trim()).filter(Boolean)
  const subjectIds = row.subjectIds
  const identity = subjectIds
    ? {
      subjectIds: {
        characters: [...subjectIds.characters],
        location: subjectIds.location ?? null,
        items: [...subjectIds.items],
        organizations: [...subjectIds.organizations]
      }
    }
    : { characters, location: String(row.location || '').trim() }
  return {
    time: String(row.time || '').trim(),
    ...identity,
    // subjectIds 身份下不写姓名文本：事件版本只保留稳定 ID（PRD R8）。
    ...(subjectIds ? {} : { rawCharacters: characters.join('、') }),
    event: String(row.event || '').trim(),
    result: String(row.result || '').trim(),
    evidenceRefs: Array.isArray(row.evidenceRefs) ? row.evidenceRefs.map((item) => ({ ...item })) : [],
    confidence: typeof row.confidence === 'number' ? row.confidence : 1,
    title: String(row.title || '').trim(),
  }
}

export function eventRowChanged(row) {
  return row._new === true || row._baseline !== JSON.stringify(eventContentFromRow(row))
}
