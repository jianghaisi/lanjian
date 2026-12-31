import { characterStateResult, planningStatusResult, type IpcValueDecoder } from '../core/ipc-result-contracts'
import { decodeChapterStoryConstraints } from './chapter-story-contract'
import { decodeCreativePolicyRecords } from '../writing-plugins/creative-policy'
import { uuid as validUuid } from '../core/validation'

const jobChannels = ['planning:start', 'planning:start-volume-plan', 'planning:job', 'planning:cancel']
const detailJobChannels = ['planning:start-chapter-detail', 'planning:chapter-detail-job', 'planning:cancel-chapter-detail']

export const planningIpcValueDecoders: Readonly<Record<string, IpcValueDecoder>> = {
  ...Object.fromEntries(jobChannels.map((channel) => [channel, planningJob])),
  ...Object.fromEntries(detailJobChannels.map((channel) => [channel, detailJob])),
  ...Object.fromEntries(['planning:start-volume-generation', 'planning:volume-generation-job', 'planning:cancel-volume-generation'].map(channel => [channel, volumeGenerationJob])),
  'planning:generate-chapter-story': (value, path) => { const v = object(value, path); if (!text(v.content, `${path}.content`, 100_000).trim()) invalid(path); return value },
  'planning:prepare-chapter-story-contract': (value, path) => { const v = object(value, path); validUuid(v.token, `${path}.token`); integer(v.chapterId, `${path}.chapterId`, 1, 1_000_000); formalDigest(v.outlineHash, `${path}.outlineHash`); try { decodeChapterStoryConstraints(v.constraints) } catch { invalid(`${path}.constraints`) }; return value },
  'planning:adopt-chapter-story-contract': planningStatusResult,
  'planning:draft': nullable(planningPackage),
  'planning:save-draft': planningPackage,
  'planning:discard-draft': successResult,
  'planning:recover-damaged-draft': recoveryResult,
  'planning:material-index': (value, path) => {
    if (!Array.isArray(value) || value.length > 20_000) invalid(path)
    value.forEach((item, index) => {
      const record = object(item, `${path}[${index}]`)
      text(record.id, `${path}[${index}].id`, 512)
      oneOf(record.kind, ['便签', '自备资料', '联网采风'], `${path}[${index}].kind`)
      text(record.title, `${path}[${index}].title`, 500)
      integer(record.characters, `${path}[${index}].characters`, 0, 100_000_000)
    })
    return value
  },
  'planning:context-estimate': (value, path) => {
    const record = object(value, path)
    integer(record.budgetTokens, `${path}.budgetTokens`, 1_000, 10_000_000)
    integer(record.fixedTokens, `${path}.fixedTokens`, 0, 10_000_000)
    integer(record.materialTokens, `${path}.materialTokens`, 0, 100_000_000)
    if (typeof record.exceeds !== 'boolean') invalid(`${path}.exceeds`)
    return value
  },
  'planning:preview-total-adoption': totalPreview,
  'planning:adopt-total': proposalAndPlanning('totalOutline'),
  'planning:preview-volume-structure': volumeStructurePreview,
  'planning:initialize-volume-structure': proposalAndPlanning('volumeStructure'),
  'planning:preview-volume-outline-adoption': volumeOutlinePreview,
  'planning:adopt-volume-outline': proposalAndPlanning('volumeOutlines', true),
  'planning:preview-chapter-detail-adoption': chapterDetailPreview,
  'planning:adopt-chapter-detail': proposalAndPlanning('chapterOutlines', true),
  'planning:preview-character-seed-adoption': characterSeedPreview,
  'planning:adopt-character-seeds': characterSeedResult,
  'planning:preview-world-seed-adoption': worldSeedPreview,
  'planning:adopt-world-seed': worldSeedResult,
  'planning:preview-power-system-adoption': powerSystemPreview,
  'planning:adopt-power-system': overviewResult('powerSystem'),
  'planning:preview-cheat-system-adoption': cheatSystemPreview,
  'planning:adopt-cheat-system': overviewResult('cheatSystem'),
  'planning:chapter-detail-statuses': listOf(detailStatus)
}

function volumeGenerationJob(value: unknown, path: string): unknown {
  const job = object(value, path)
  validUuid(job.id, `${path}.id`)
  identifier(job.workItemId, `${path}.workItemId`)
  identifier(job.proposalId, `${path}.proposalId`)
  oneOf(job.status, ['running', 'completed', 'cancelled', 'failed'], `${path}.status`)
  for (const key of ['orders', 'completed', 'skipped']) {
    const list = array(job[key], `${path}.${key}`)
    if (list.length > 100) invalid(`${path}.${key}`)
    list.forEach(item => integer(item, `${path}.${key}`, 1, 100))
  }
  if (job.current !== null) integer(job.current, `${path}.current`, 1, 100)
  if (job.error !== undefined) text(job.error, `${path}.error`, 1000)
  return value
}
function planningPackage(value: unknown, path: string): unknown {
  const result = object(value, path)
  if (result.creativePolicy !== undefined) decodeCreativePolicyRecords(result.creativePolicy)
  identifier(result.id, `${path}.id`)
  identifier(result.workItemId, `${path}.workItemId`)
  date(result.createdAt, `${path}.createdAt`)
  fingerprints(result.basedOn, `${path}.basedOn`, ['inputFingerprint', 'blueprintFingerprint', 'totalOutlineFingerprint'])
  const blueprint = object(result.blueprint, `${path}.blueprint`)
  for (const field of ['premise', 'worldView', 'powerSystem', 'cheatSystem', 'rationale'] as const) text(blueprint[field], `${path}.blueprint.${field}`, 2_000_000)
  array(blueprint.characters, `${path}.blueprint.characters`).forEach((item, index) => characterSeed(item, `${path}.blueprint.characters[${index}]`))
  const total = object(result.totalOutline, `${path}.totalOutline`)
  text(total.title, `${path}.totalOutline.title`, 500)
  text(total.summary, `${path}.totalOutline.summary`, 2_000_000)
  text(total.content, `${path}.totalOutline.content`, 2_000_000)
  array(result.volumes, `${path}.volumes`).forEach((item, index) => volume(item, `${path}.volumes[${index}]`))
  if (result.chapterDetails !== undefined) array(result.chapterDetails, `${path}.chapterDetails`).forEach((item, index) => chapterDetailVolume(item, `${path}.chapterDetails[${index}]`))
  if (result.adoption !== undefined) adoption(result.adoption, `${path}.adoption`)
  return value
}

function characterSeed(value: unknown, path: string): void {
  const result = object(value, path)
  for (const field of ['name', 'role', 'arcSeed'] as const) text(result[field], `${path}.${field}`, 100_000)
}

function volume(value: unknown, path: string): void {
  const result = object(value, path)
  positive(result.order, `${path}.order`)
  if (result.outlinePending !== undefined && result.outlinePending !== true) invalid(`${path}.outlinePending`)
  if (result.storyContent !== undefined && !text(result.storyContent, `${path}.storyContent`, 100_000).trim()) invalid(`${path}.storyContent`)
  for (const field of ['title', 'goal', 'summary', 'ending'] as const) text(result[field], `${path}.${field}`, 2_000_000)
}

function chapterDetailVolume(value: unknown, path: string): void {
  const result = object(value, path)
  if (result.creativePolicy !== undefined) decodeCreativePolicyRecords(result.creativePolicy)
  positive(result.volume, `${path}.volume`)
  date(result.generatedAt, `${path}.generatedAt`)
  fingerprints(result.basedOn, `${path}.basedOn`, ['totalOutlineFingerprint', 'volumeOutlineFingerprint'])
  const sources = object(result.basedOn, `${path}.basedOn`)
  if (sources.bookProfileFingerprint !== undefined) fingerprint(sources.bookProfileFingerprint, `${path}.basedOn.bookProfileFingerprint`)
  array(result.chapters, `${path}.chapters`).forEach((item, index) => {
    const chapter = object(item, `${path}.chapters[${index}]`)
    if (chapter.storyContent !== undefined && !text(chapter.storyContent, `${path}.chapters[${index}].storyContent`, 100_000).trim()) invalid(`${path}.storyContent`)
    for (const field of ['chapter', 'volume', 'volumeChapter'] as const) positive(chapter[field], `${path}.chapters[${index}].${field}`)
    for (const field of ['title', 'entryState', 'exitState'] as const) text(chapter[field], `${path}.chapters[${index}].${field}`, 100_000)
    for (const field of ['beats', 'allowedFacts', 'forbiddenEvents'] as const) stringArray(chapter[field], `${path}.chapters[${index}].${field}`)
    array(chapter.foreshadowActions, `${path}.chapters[${index}].foreshadowActions`).forEach((action, actionIndex) => {
      const entry = object(action, `${path}.chapters[${index}].foreshadowActions[${actionIndex}]`)
      oneOf(entry.action, ['plant', 'advance', 'misdirect', 'resolve', 'hold', 'discard'], `${path}.chapters[${index}].foreshadowActions[${actionIndex}].action`)
      text(entry.description, `${path}.chapters[${index}].foreshadowActions[${actionIndex}].description`, 100_000)
    })
  })
}

function adoption(value: unknown, path: string): void {
  const result = object(value, path)
  if (result.totalOutline !== undefined) receipt(result.totalOutline, `${path}.totalOutline`, ['fingerprint'], ['revision'])
  if (result.volumeStructure !== undefined) receipt(result.volumeStructure, `${path}.volumeStructure`, ['fingerprint'], ['totalRevision'], 'initializedAt')
  if (result.volumeOutlines !== undefined) array(result.volumeOutlines, `${path}.volumeOutlines`).forEach((item, index) => receipt(item, `${path}.volumeOutlines[${index}]`, ['fingerprint', 'totalFingerprint'], ['order', 'revision']))
  if (result.chapterOutlines !== undefined) array(result.chapterOutlines, `${path}.chapterOutlines`).forEach((item, index) => receipt(item, `${path}.chapterOutlines[${index}]`, ['candidateFingerprint', 'totalFingerprint', 'volumeFingerprint'], ['chapter']))
  if (result.characterSeeds !== undefined) receipt(result.characterSeeds, `${path}.characterSeeds`, ['fingerprint', 'anchorFingerprint'])
  if (result.worldSeed !== undefined) receipt(result.worldSeed, `${path}.worldSeed`, ['fingerprint', 'foundationFingerprint'])
  if (result.powerSystem !== undefined) receipt(result.powerSystem, `${path}.powerSystem`, ['fingerprint', 'powerSystemFingerprint'])
  if (result.cheatSystem !== undefined) receipt(result.cheatSystem, `${path}.cheatSystem`, ['fingerprint', 'cheatSystemFingerprint'])
}

function receipt(value: unknown, path: string, fingerprintFields: readonly string[], countFields: readonly string[] = [], timestamp = 'adoptedAt'): void {
  const result = object(value, path)
  for (const field of fingerprintFields) fingerprint(result[field], `${path}.${field}`)
  for (const field of countFields) positive(result[field], `${path}.${field}`)
  date(result[timestamp], `${path}.${timestamp}`)
}

function planningJob(value: unknown, path: string): unknown {
  const result = baseJob(value, path)
  if (result.preview !== undefined) planningGenerationPreview(result.preview, `${path}.preview`)
  if (result.rawResult !== undefined) text(result.rawResult, `${path}.rawResult`, 3_000_000)
  oneOf(result.stage, ['blueprint', 'totalOutline', 'volumePlan'], `${path}.stage`)
  const progress = object(result.progress, `${path}.progress`)
  count(progress.completed, `${path}.progress.completed`)
  if (Number(progress.total) < 1 || Number(progress.total) > 10) invalid(`${path}.progress.total`)
  if (Number(progress.completed) > Number(progress.total)) invalid(`${path}.progress.completed`)
  text(progress.message, `${path}.progress.message`, 100_000)
  if (result.proposal !== undefined) planningPackage(result.proposal, `${path}.proposal`)
  if (result.error !== undefined) jobError(result.error, `${path}.error`, ['blueprint', 'totalOutline', 'volumePlan'])
  return value
}

function detailJob(value: unknown, path: string): unknown {
  const result = baseJob(value, path)
  if (result.preview !== undefined) planningGenerationPreview(result.preview, `${path}.preview`)
  if (result.rawResult !== undefined) text(result.rawResult, `${path}.rawResult`, 3_000_000)
  identifier(result.proposalId, `${path}.proposalId`)
  positive(result.volume, `${path}.volume`)
  literal(result.stage, 'chapterDetail', `${path}.stage`)
  progress(result.progress, `${path}.progress`)
  if (result.proposal !== undefined) planningPackage(result.proposal, `${path}.proposal`)
  if (result.error !== undefined) jobError(result.error, `${path}.error`, ['chapterDetail'])
  if (result.reviewNote !== undefined) text(result.reviewNote, `${path}.reviewNote`, 1_000)
  return value
}

function planningGenerationPreview(value: unknown, path: string): void {
  const preview = object(value, path)
  identifier(preview.operationId, `${path}.operationId`)
  identifier(preview.workItemId, `${path}.workItemId`)
  oneOf(preview.kind, ['text', 'named-items', 'structured'], `${path}.kind`)
  oneOf(preview.transport, ['stream', 'staged'], `${path}.transport`)
  bool(preview.streamUnavailable, `${path}.streamUnavailable`)
  oneOf(preview.phase, ['preparing', 'generating', 'parsing'], `${path}.phase`)
  text(preview.message, `${path}.message`, 100_000)
  text(preview.content, `${path}.content`, 200_000)
}

function baseJob(value: unknown, path: string): Record<string, unknown> {
  const result = object(value, path)
  identifier(result.id, `${path}.id`)
  identifier(result.workItemId, `${path}.workItemId`)
  oneOf(result.status, ['running', 'completed', 'cancelled', 'failed'], `${path}.status`)
  date(result.startedAt, `${path}.startedAt`)
  if (result.completedAt !== undefined) date(result.completedAt, `${path}.completedAt`)
  return result
}

function progress(value: unknown, path: string): void {
  const result = object(value, path)
  count(result.completed, `${path}.completed`)
  positive(result.total, `${path}.total`)
  if (Number(result.completed) > Number(result.total)) invalid(`${path}.completed`)
  text(result.message, `${path}.message`, 100_000)
}

function jobError(value: unknown, path: string, stages: readonly string[]): void {
  const result = object(value, path)
  literal(result.code, 'GENERATION_FAILED', `${path}.code`)
  text(result.message, `${path}.message`, 100_000)
  oneOf(result.stage, stages, `${path}.stage`)
}

function totalPreview(value: unknown, path: string): unknown {
  const result = previewBase(value, path)
  previewDocument(result.current, `${path}.current`, true)
  candidateDocument(result.candidate, `${path}.candidate`)
  countsAndBooleans(result.affected, `${path}.affected`, ['chapterOutlines', 'confirmedVolumes'], ['totalConfirmation'])
  return value
}

function volumeStructurePreview(value: unknown, path: string): unknown {
  const result = previewBase(value, path)
  fingerprint(result.totalFingerprint, `${path}.totalFingerprint`)
  array(result.actions, `${path}.actions`).forEach((item, index) => {
    const action = object(item, `${path}.actions[${index}]`)
    positive(action.order, `${path}.actions[${index}].order`)
    oneOf(action.action, ['create', 'rename', 'keep'], `${path}.actions[${index}].action`)
    if (action.fromTitle !== undefined) text(action.fromTitle, `${path}.actions[${index}].fromTitle`, 500)
    text(action.toTitle, `${path}.actions[${index}].toTitle`, 500)
    bool(action.outlineExists, `${path}.actions[${index}].outlineExists`)
  })
  array(result.preservedExtraVolumes, `${path}.preservedExtraVolumes`).forEach((item, index) => {
    const volume = object(item, `${path}.preservedExtraVolumes[${index}]`)
    positive(volume.order, `${path}.preservedExtraVolumes[${index}].order`)
    text(volume.title, `${path}.preservedExtraVolumes[${index}].title`, 500)
  })
  stringArray(result.conflicts, `${path}.conflicts`)
  countsAndBooleans(result.affected, `${path}.affected`, ['placedChapters', 'confirmedVolumes'], ['totalConfirmation'])
  return value
}

function volumeOutlinePreview(value: unknown, path: string): unknown {
  const result = previewBase(value, path)
  positive(result.order, `${path}.order`)
  if (result.storyContent !== undefined && !text(result.storyContent, `${path}.storyContent`, 100_000).trim()) invalid(`${path}.storyContent`)
  fingerprint(result.parentFingerprint, `${path}.parentFingerprint`)
  previewDocument(result.current, `${path}.current`, true)
  candidateDocument(result.candidate, `${path}.candidate`)
  countsAndBooleans(result.affected, `${path}.affected`, ['chapterOutlines'], ['volumeConfirmation'])
  return value
}

function chapterDetailPreview(value: unknown, path: string): unknown {
  const result = previewBase(value, path)
  positive(result.chapterId, `${path}.chapterId`)
  positive(result.volume, `${path}.volume`)
  fingerprint(result.upstreamFingerprint, `${path}.upstreamFingerprint`)
  previewDocument(result.current, `${path}.current`, false)
  candidateDocument(result.candidate, `${path}.candidate`, true)
  countsAndBooleans(result.affected, `${path}.affected`, [], ['confirmation'])
  return value
}

function characterSeedPreview(value: unknown, path: string): unknown {
  const result = previewBase(value, path)
  stringArray(result.conflicts, `${path}.conflicts`)
  array(result.actions, `${path}.actions`).forEach((item, index) => {
    const action = object(item, `${path}.actions[${index}]`)
    text(action.name, `${path}.actions[${index}].name`, 500)
    oneOf(action.action, ['create', 'enrich', 'update', 'keep'], `${path}.actions[${index}].action`)
    characterSeedCandidate(action.candidate, `${path}.actions[${index}].candidate`)
    if (action.current !== undefined) characterSeedCandidate(action.current, `${path}.actions[${index}].current`, true)
  })
  countsAndBooleans(result.affected, `${path}.affected`, ['existingAnchors', 'dynamicSnapshots', 'pendingConflicts'], [])
  return value
}

function worldSeedPreview(value: unknown, path: string): unknown {
  const result = previewBase(value, path)
  previewDocument(result.current, `${path}.current`, false)
  previewDocument(result.candidate, `${path}.candidate`, false, false)
  countsAndBooleans(result.preserved, `${path}.preserved`, [], ['useRealms', 'useSystem'])
  return value
}

function powerSystemPreview(value: unknown, path: string): unknown {
  const result = previewBase(value, path)
  previewDocument(result.current, `${path}.current`, false)
  previewDocument(result.candidate, `${path}.candidate`, false)
  countsAndBooleans(result.preserved, `${path}.preserved`, ['realmLevels'], ['realmsEnabled'])
  return value
}

function cheatSystemPreview(value: unknown, path: string): unknown {
  const result = previewBase(value, path)
  previewDocument(result.current, `${path}.current`, false)
  previewDocument(result.candidate, `${path}.candidate`, false)
  countsAndBooleans(result.preserved, `${path}.preserved`, ['templateCharacters'], ['systemEnabled'])
  return value
}

function previewBase(value: unknown, path: string): Record<string, unknown> {
  const result = object(value, path)
  identifier(result.proposalId, `${path}.proposalId`)
  fingerprint(result.candidateFingerprint, `${path}.candidateFingerprint`)
  fingerprint(result.currentFingerprint, `${path}.currentFingerprint`, true)
  bool(result.changes, `${path}.changes`)
  return result
}

function previewDocument(value: unknown, path: string, revision: boolean, requireExists = true): void {
  const result = object(value, path)
  if (requireExists || result.exists !== undefined) bool(result.exists, `${path}.exists`)
  text(result.excerpt, `${path}.excerpt`, 2_000_000)
  count(result.characterCount, `${path}.characterCount`)
  if (revision) count(result.revision, `${path}.revision`)
  if (result.confirmed !== undefined) bool(result.confirmed, `${path}.confirmed`)
}

function candidateDocument(value: unknown, path: string, beats = false): void {
  const result = object(value, path)
  text(result.title, `${path}.title`, 500)
  text(result.excerpt, `${path}.excerpt`, 2_000_000)
  count(result.characterCount, `${path}.characterCount`)
  if (beats) count(result.beatCount, `${path}.beatCount`)
}

function proposalAndPlanning(field: string, list = false): IpcValueDecoder {
  return (value, path) => {
    const result = object(value, path)
    planningPackage(result.proposal, `${path}.proposal`)
    requireAdoption(result.proposal, `${path}.proposal`, field, list)
    planningStatusResult(result.planning, `${path}.planning`)
    return value
  }
}

function characterSeedResult(value: unknown, path: string): unknown {
  const result = object(value, path)
  planningPackage(result.proposal, `${path}.proposal`)
  requireAdoption(result.proposal, `${path}.proposal`, 'characterSeeds')
  characterStateResult(result.characters, `${path}.characters`)
  return value
}

function worldSeedResult(value: unknown, path: string): unknown {
  const result = object(value, path)
  planningPackage(result.proposal, `${path}.proposal`)
  requireAdoption(result.proposal, `${path}.proposal`, 'worldSeed')
  const foundation = object(result.foundation, `${path}.foundation`)
  oneOf(foundation.creationPath, ['research', 'materials'], `${path}.foundation.creationPath`)
  text(foundation.worldView, `${path}.foundation.worldView`, 2_000_000)
  bool(foundation.useRealms, `${path}.foundation.useRealms`)
  bool(foundation.useSystem, `${path}.foundation.useSystem`)
  return value
}

function overviewResult(field: 'powerSystem' | 'cheatSystem'): IpcValueDecoder {
  return (value, path) => {
    const result = object(value, path)
    planningPackage(result.proposal, `${path}.proposal`)
    requireAdoption(result.proposal, `${path}.proposal`, field)
    text(object(result[field], `${path}.${field}`).overview, `${path}.${field}.overview`, 2_000_000)
    return value
  }
}

function requireAdoption(value: unknown, path: string, field: string, list = false): void {
  const proposal = object(value, path)
  const adoption = object(proposal.adoption, `${path}.adoption`)
  if (!Object.prototype.hasOwnProperty.call(adoption, field)) invalid(`${path}.adoption.${field}`)
  if (list && array(adoption[field], `${path}.adoption.${field}`).length === 0) invalid(`${path}.adoption.${field}`)
}

function detailStatus(value: unknown, path: string): unknown {
  const result = object(value, path)
  positive(result.volume, `${path}.volume`)
  bool(result.exists, `${path}.exists`)
  bool(result.stale, `${path}.stale`)
  count(result.chapterCount, `${path}.chapterCount`)
  if (result.reason !== undefined) text(result.reason, `${path}.reason`, 100_000)
  return value
}

function successResult(value: unknown, path: string): unknown {
  literal(object(value, path).success, true, `${path}.success`)
  return value
}

function recoveryResult(value: unknown, path: string): unknown {
  const result = object(value, path)
  literal(result.success, true, `${path}.success`)
  text(result.recoveryRelativePath, `${path}.recoveryRelativePath`, 32_767)
  return value
}

function characterSeedCandidate(value: unknown, path: string, optional = false): void {
  const result = object(value, path)
  for (const field of ['role', 'arcSeed'] as const) {
    if (!optional || result[field] !== undefined) text(result[field], `${path}.${field}`, 100_000)
  }
}

function fingerprints(value: unknown, path: string, fields: readonly string[]): void {
  const result = object(value, path)
  for (const field of fields) fingerprint(result[field], `${path}.${field}`)
}

function countsAndBooleans(value: unknown, path: string, counts: readonly string[], booleans: readonly string[]): void {
  const result = object(value, path)
  for (const field of counts) count(result[field], `${path}.${field}`)
  for (const field of booleans) bool(result[field], `${path}.${field}`)
}

function listOf(decoder: IpcValueDecoder): IpcValueDecoder {
  return (value, path) => {
    array(value, path).forEach((item, index) => decoder(item, `${path}[${index}]`))
    return value
  }
}

function nullable(decoder: IpcValueDecoder): IpcValueDecoder {
  return (value, path) => value === null ? value : decoder(value, path)
}

function object(value: unknown, path: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid(path)
  return value as Record<string, unknown>
}

function array(value: unknown, path: string): unknown[] {
  if (!Array.isArray(value)) invalid(path)
  return value
}

function text(value: unknown, path: string, maximum: number): string {
  if (typeof value !== 'string' || value.length > maximum) invalid(path)
  return value
}

function identifier(value: unknown, path: string): string {
  const result = text(value, path, 512)
  if (!result.trim()) invalid(path)
  return result
}

function fingerprint(value: unknown, path: string, allowEmpty = false): string {
  const result = text(value, path, 512)
  if (!allowEmpty && !result.trim()) invalid(path)
  return result
}

function date(value: unknown, path: string): string {
  const result = text(value, path, 100)
  if (!Number.isFinite(Date.parse(result))) invalid(path)
  return result
}

function bool(value: unknown, path: string): boolean {
  if (typeof value !== 'boolean') invalid(path)
  return value
}

function positive(value: unknown, path: string): number {
  if (!Number.isSafeInteger(value) || Number(value) < 1) invalid(path)
  return Number(value)
}

function integer(value: unknown, path: string, min: number, max: number): number {
  if (!Number.isSafeInteger(value) || Number(value) < min || Number(value) > max) invalid(path)
  return Number(value)
}

function count(value: unknown, path: string): number {
  if (!Number.isSafeInteger(value) || Number(value) < 0) invalid(path)
  return Number(value)
}

function oneOf(value: unknown, allowed: readonly string[], path: string): string {
  if (typeof value !== 'string' || !allowed.includes(value)) invalid(path)
  return value
}

function literal(value: unknown, expected: unknown, path: string): void {
  if (value !== expected) invalid(path)
}

function stringArray(value: unknown, path: string): void {
  array(value, path).forEach((item, index) => text(item, `${path}[${index}]`, 100_000))
}

function invalid(path: string): never {
  throw new TypeError(`Invalid IPC result at ${path}`)
}

function formalDigest(value: unknown, path: string): void {
  if (typeof value !== 'string' || !/^[a-f0-9]{64}$/.test(value)) invalid(path)
}

