import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { SettingsStore } from '../../../src/main/platform/settings/settings-store'
import { ProjectService } from '../../../src/main/modules/library/application/project-service'
import { DocumentService } from '../../../src/main/modules/manuscript/application/document-service'
import { ResearchLibraryService } from '../../../src/main/modules/library/application/research-library-service'
import { OutlinePlanningService } from '../../../src/main/modules/planning/application/outline-planning-service'
import { ChapterStoryContractService } from '../../../src/main/modules/planning/application/chapter-story-contract-service'
import { buildChapterContract } from '../../../src/main/modules/manuscript/application/chapter-draft-service'
import { contextBudgetStartingSuggestions } from '../../../src/contracts/assistant/types'
import type { UnifiedEventProjection } from '../../../src/main/modules/timeline/domain/event-projection'
import { SqliteWorkspaceDatabaseFactory } from '../../../src/main/platform/storage/workspace-database'
import { SqliteManuscriptService } from '../../../src/main/modules/manuscript/application/sqlite-manuscript-service'
import { CurrentProjectLegacyWorkspaceSource } from '../../../src/main/modules/library/application/legacy-workspace-source'
import { ShadowImportService } from '../../../src/main/modules/library/application/shadow-import-service'

const hash = (s: string) => createHash('sha256').update(s).digest('hex')
const body = '进入状态：主角来到旧城\n1. 找到旧信\n2. 核对落款\n退出状态：确认落款但尚未出发\n允许扩写：动作、对白\n禁止：提前揭示真凶'
const story = '主角来到旧城，拿着旧信寻找收信人。门卫认出信封上的印章，将他带到档案室。主角核对落款，发现名字不符，决定留下继续寻找见证人。'
const storyConstraints = { entryState: '主角持信来到旧城', beats: ['主角寻找收信人，门卫认出印章。', '门卫带他到档案室，主角核对落款。'], exitState: '主角发现名字不符，决定留下找见证人。', allowedFacts: ['档案室核对动作'], forbiddenEvents: ['提前揭示真凶'], foreshadowActions: [] }

test('confirmed chapter outline remains current without actual event records', async t => {
  const f = await fixture(t, true), id = f.chapters[0]!
  await f.planning.updateChapterOutline(id, story, 1, storyConstraints)
  await f.planning.confirmChapterOutline(id)
  const before = await f.planning.status(id)
  assert.equal(before.chapter?.review.status, 'confirmed')
  assert.deepEqual(before.chapter?.contractVersion?.eventIds, [])

  f.projection.approved.splice(0)
  assert.equal((await f.planning.status(id)).chapter?.stale, false)
  assert.equal((await f.planning.status(id)).chapter?.review.status, 'confirmed')
  f.projection.approved.push({ ...f.event, versionId: 'new-version' } as never)
  assert.equal((await f.planning.status(id)).chapter?.stale, false)
})

test('Chronicle plan projection reads confirmed current outlines without per-chapter IPC hydration', async t => {
  const f = await fixture(t), [confirmed, draft] = f.chapters
  await f.planning.updateChapterOutline(confirmed!, body, 1)
  await f.planning.confirmChapterOutline(confirmed!)
  await f.planning.updateChapterOutline(draft!, body, 1)
  const outlines = f.documents.outlines.bind(f.documents)
  const chapterOutlines = f.documents.chapterOutlines.bind(f.documents)
  const chapterOutline = f.documents.chapterOutline.bind(f.documents)
  let outlineReads = 0, chapterOutlineReads = 0
  t.mock.method(f.documents, 'outlines', async () => { outlineReads++; return outlines() })
  t.mock.method(f.documents, 'chapterOutlines', async () => chapterOutlines())
  t.mock.method(f.documents, 'chapterOutline', async (id: number) => { chapterOutlineReads++; return chapterOutline(id) })

  const projection = await f.planning.chronicleChapterPlans()
  assert.equal(outlineReads, 1)
  assert.equal(chapterOutlineReads, 0)
  assert.deepEqual(projection.plans.map(item => item.chapter.chapterId), [confirmed])
  assert.equal(projection.plans[0]?.outline.content, body)
  assert.equal(projection.plans[0]?.status.review.status, 'confirmed')
  assert.ok(Date.parse(projection.checkedAt))
})

test('assigned planned chapter refinements remain optional and do not block outline confirmation', async t => {
  const f = await fixture(t, true), id = f.chapters[0]!
  await f.planning.updateChapterOutline(id, body, 1)
  const parent = f.projection.approved[0]!
  const child = {
    ...parent,
    eventId: 'event-b',
    versionId: 'version-b',
    content: { ...parent.content, event: '核对旧信上的落款' },
    granularity: 'chapter-detail',
    sources: [{ relation: 'refines', source: { kind: 'event', id: parent.eventId, revision: parent.versionId } }]
  }
  f.projection.approved.push(child as never)
  await f.planning.placeEventInChapter('event-b', id)

  const pending = await f.planning.status(id)
  assert.equal(pending.chapter?.review.upstream?.findings[0]?.status, 'pending')
  assert.equal(pending.chapter?.review.canConfirm, true)
  assert.ok(!pending.chapter?.review.issues.some(issue => issue.code === 'UPSTREAM_REVIEW_REQUIRED'))
  const confirmed = await f.planning.confirmChapterOutline(id)
  assert.equal(confirmed.chapter?.review.status, 'confirmed')
})

test('outline sources still invalidate chapter confirmation when total or volume changes', async t => {
  const f = await fixture(t), [first, second, third, fourth] = f.chapters
  await f.planning.updateChapterOutline(first!, body, 1)
  await f.planning.updateChapterOutline(second!, body, 1)
  await f.planning.updateChapterOutline(third!, body, 2)
  await f.planning.updateChapterOutline(fourth!, body, 2)
  for (const id of f.chapters) await f.planning.confirmChapterOutline(id)

  await f.planning.updateOutline(1, '作者刚刚改变本卷方向，新状态必须重新读取。')
  assert.equal((await f.planning.status(first!)).chapter?.stale, true)
  assert.equal((await f.planning.status(second!)).chapter?.stale, true)
  assert.equal((await f.planning.status(third!)).chapter?.stale, false)

  await f.planning.updateOutline('total', '全书真相变化，追查另一条因果链。')
  for (const id of f.chapters) assert.equal((await f.planning.status(id)).chapter?.stale, true)
})

test('chapter status reads shared outlines once and refreshes dependencies on the next call', async t => {
  const f = await fixture(t), id = f.chapters[0]!
  await f.planning.updateChapterOutline(id, body, 1)
  const outlines = f.documents.outlines.bind(f.documents)
  let reads = 0
  t.mock.method(f.documents, 'outlines', async () => { reads++; return outlines() })
  assert.equal((await f.planning.status(id)).chapter!.stale, false)
  assert.equal(reads, 1)
  await f.documents.updateOutline(1, '作者刚刚改变本卷方向，新状态必须重新读取。')
  reads = 0
  assert.equal((await f.planning.status(id)).chapter!.stale, true)
  assert.equal(reads, 1)
  t.mock.method(f.documents, 'outlines', async () => { throw new Error('outline read failed') })
  await assert.rejects(f.planning.status(id), /outline read failed/)
})

test('chapter status rejects switching books after its shared outline read', async t => {
  const f = await fixture(t)
  const { project: other } = await f.projects.create({ parentPath: f.root, name: '切换目标' })
  await f.projects.switch(f.project.path)
  const outlines = f.documents.outlines.bind(f.documents)
  t.mock.method(f.documents, 'outlines', async () => {
    const result = await outlines()
    await f.projects.switch(other.path)
    return result
  })
  await assert.rejects(f.planning.status(f.chapters[0]), { code: 'CONFLICT' })
})

test('chapter contract survives restart and invalidates after outline or upstream edits', async t => {
  const f = await fixture(t, true), id = f.chapters[0]!
  await f.planning.updateChapterOutline(id, story, 1)
  await f.planning.updateChapterOutline(id, story, 1, storyConstraints)
  await f.planning.confirmChapterOutline(id)
  const version = (await f.planning.status(id)).chapter!.contractVersion!
  assert.deepEqual(version.storyConstraints, storyConstraints)
  assert.equal(buildChapterContract(id, story, version).beats.length, 2)

  const reopened = new OutlinePlanningService(f.projects, f.documents, f.research, f.authority, { read: async () => f.projection as unknown as UnifiedEventProjection })
  assert.equal((await reopened.status(id)).chapter!.contractVersion!.fingerprint, version.fingerprint)
  await f.planning.updateChapterOutline(id, body, 1)
  assert.equal((await f.planning.status(id)).chapter?.review.canConfirm, false)
  await f.planning.updateChapterOutline(id, story, 1, storyConstraints)
  await f.planning.updateOutline(1, '作者修改上级卷纲。')
  assert.equal((await f.planning.status(id)).chapter?.review.canConfirm, false)
})

test('interrupted story-contract binding preserves narrative and retry avoids a duplicate outline version', async t => {
  const f = await fixture(t, true), id = f.chapters[0]!
  const original = f.authority.replaceOutlinePlanningState.bind(f.authority)
  const mock = t.mock.method(f.authority, 'replaceOutlinePlanningState', async () => { throw new Error('binding interrupted') })
  await assert.rejects(f.planning.updateChapterOutline(id, story, 1, storyConstraints), /interrupted/)
  assert.equal((await f.documents.chapterOutline(id)).content, story)
  mock.mock.restore()
  assert.equal((await f.planning.status(id)).chapter?.review.canConfirm, false)
  const db = (await f.databases.openExisting(f.project.path))!
  const before = db.formalOutlines().find(o => o.legacyKey === `chapter-${id}`)!.currentVersionId
  db.close()
  await f.planning.updateChapterOutline(id, story, 1, storyConstraints)
  const next = (await f.databases.openExisting(f.project.path))!
  assert.equal(next.formalOutlines().find(o => o.legacyKey === `chapter-${id}`)!.currentVersionId, before)
  next.close()
  assert.equal((await f.planning.status(id)).chapter?.review.canConfirm, true)
  void original
})

async function fixture(t: TestContext, sqlite = true) {
  const root = await mkdtemp(join(tmpdir(), 'outline-first-planning-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const settings = new SettingsStore(join(root, 'profile'), { available: () => true, encrypt: s => Buffer.from(s).toString('base64'), decrypt: s => Buffer.from(s, 'base64').toString() })
  const projects = new ProjectService(settings)
  const { project } = await projects.create({ parentPath: root, name: '双卷合成作品', genre: '悬疑' })
  let documents = new DocumentService(projects)
  const databases = new SqliteWorkspaceDatabaseFactory()
  const authority = new SqliteManuscriptService(databases)
  if (sqlite) {
    const source = new CurrentProjectLegacyWorkspaceSource(projects, documents)
    const importer = new ShadowImportService(source, databases)
    await importer.import(await importer.preview())
    await authority.activate(project.path, await source.snapshot())
    const initialPlanningState = JSON.stringify({
      version: 1,
      total: { revision: 0, hash: '' },
      assignments: [],
      volumes: [],
      chapterPlacements: [],
      manuscriptStarts: [],
      eventChapterPlacements: [],
      chapters: [],
      chapterConfirmations: [],
      outlineReviewAcknowledgements: [],
      planningConfirmations: []
    })
    await authority.importOutlinePlanningState(project.path, initialPlanningState)
    documents = new DocumentService(projects, undefined, authority)
  }
  const research = new ResearchLibraryService(projects, sqlite ? authority : undefined)
  const event = { eventId: 'event-a', versionId: 'version-a', content: { time: '第一天', characters: ['主角'], location: '旧城', event: '找到旧信', confidence: 1, evidenceRefs: [] }, phase: 'planned', createdAt: '2026-09-20T00:00:00Z' }
  const projection = { approved: [event], approvedRevision: hash('a'), candidates: [] as typeof event[] }
  const planning = new OutlinePlanningService(projects, documents, research, sqlite ? authority : undefined, { read: async () => projection as unknown as UnifiedEventProjection })
  const chapters: number[] = []
  for (let i = 0; i < 4; i++) chapters.push((await documents.createChapter()).id)
  await planning.updateOutline('total', '主角因为收到旧信而调查，发现矛盾，于是追查真相。')
  await planning.createVolume('旧城'); await planning.createVolume('新城')
  for (const volume of [1, 2]) await planning.updateOutline(volume, `第${volume}卷因为发现线索而展开调查，导致新的选择。`)
  for (const [index, id] of chapters.entries()) await planning.placeChapter(id, index < 2 ? 1 : 2)
  await planning.placeEventInChapter('event-a', chapters[0]!)
  const confirm = async (scope: 'total' | number) => {
    const status = await planning.status()
    const review = scope === 'total' ? status.totalReview : status.volumes.find(v => v.volume === scope)!.review
    const approval = scope === 'total' ? status.totalApproval : status.volumes.find(v => v.volume === scope)!.approval
    if (approval.status === 'confirmed') return
    if (review.status === 'attention') await planning.acknowledgeOutlineReview(scope)
    await planning.confirmPlanningOutline(scope)
  }
  await confirm('total'); await confirm(1); await confirm(2)
  return { root, project, projects, documents, research, planning, projection, event, chapters, databases, authority }
}
