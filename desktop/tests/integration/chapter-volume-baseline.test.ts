import assert from 'node:assert/strict'
import { mkdtemp, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test, { type TestContext } from 'node:test'
import { ProjectService } from '../../src/main/modules/library/application/project-service'
import { NewFileProjectStorage } from '../../src/main/modules/library/application/new-file-project-storage'
import { ResearchLibraryService } from '../../src/main/modules/library/application/research-library-service'
import { DocumentService } from '../../src/main/modules/manuscript/application/document-service'
import { SqliteManuscriptService } from '../../src/main/modules/manuscript/application/sqlite-manuscript-service'
import { OutlinePlanningService } from '../../src/main/modules/planning/application/outline-planning-service'
import { SqliteWorkspaceDatabaseFactory } from '../../src/main/platform/storage/workspace-database'
import { SettingsStore } from '../../src/main/platform/settings/settings-store'

async function fixture(t: TestContext) {
  const parent = await realpath(tmpdir())
  const root = await mkdtemp(join(parent, 'lanjian-chapter-volume-'))
  t.after(async () => {
    assert.equal(await realpath(root), root)
    assert.equal(dirname(root), parent)
    await rm(root, { recursive: true, force: true })
  })
  const databases = new SqliteWorkspaceDatabaseFactory(), storage = new NewFileProjectStorage(databases)
  const settings = new SettingsStore(join(root, 'profile'), { available: () => true, encrypt: value => value, decrypt: value => value })
  const projects = new ProjectService(settings, undefined, undefined, path => storage.initialize(path))
  const { project } = await projects.create({ parentPath: root, name: '卷归属回退', genre: '悬疑' })
  const authority = new SqliteManuscriptService(databases)
  const documents = new DocumentService(projects, undefined, authority)
  const planning = new OutlinePlanningService(projects, documents, new ResearchLibraryService(projects), authority)
  return { root, project, projects, documents, authority, databases, planning }
}

test('a recovered book whose chapter outlines already hang under a volume shows them in that volume before any planning state exists', async t => {
  const f = await fixture(t)
  const database = (await f.databases.openExisting(f.project.path))!
  try {
    database.writeFormalOutline({ legacyKey: 'total', nodeType: 'summary', seq: 1, title: '总纲', content: '追查重复操作的来源。' })
    database.writeFormalOutline({ legacyKey: 'volume-1', parentLegacyKey: 'total', nodeType: 'volume', seq: 1, title: '异客的低语', content: '第一卷的调查。' })
    database.writeFormalOutline({ legacyKey: 'volume-2', parentLegacyKey: 'total', nodeType: 'volume', seq: 2, title: '无貌之城', content: '第二卷的调查。' })
    database.writeFormalOutline({ legacyKey: 'chapter-1', parentLegacyKey: 'volume-1', nodeType: 'chapter', seq: 1, title: '逻辑噪点', content: '第1章章纲。' })
    database.writeFormalOutline({ legacyKey: 'chapter-2', parentLegacyKey: 'volume-2', nodeType: 'chapter', seq: 2, title: '无貌之城', content: '第2章章纲。' })
    database.writeFormalOutline({ legacyKey: 'chapter-3', parentLegacyKey: 'volume-2', nodeType: 'chapter', seq: 3, title: '同卷的章', content: '第3章章纲。' })
  } finally { database.close() }

  const status = await f.planning.status()
  assert.deepEqual(status.volumes.map(volume => volume.volume), [1, 2])
  const placements = new Map(status.chapterPlacements.map(item => [item.chapterId, item.volume]))
  assert.equal(placements.get(1), 1)
  assert.equal(placements.get(2), 2)
  // 章纲直接挂在所属卷下。
  assert.equal(placements.get(3), 2)

  // 只读投影：重复读取结果稳定，且没有顺手写入谋篇状态。
  assert.deepEqual((await f.planning.status()).chapterPlacements, status.chapterPlacements)
  const persisted = await f.authority.readOutlinePlanningState(f.project.path)
  assert.equal(persisted, null)
})

test('an explicit planning placement still wins over the outline parent volume', async t => {
  const f = await fixture(t)
  const database = (await f.databases.openExisting(f.project.path))!
  try {
    database.writeFormalOutline({ legacyKey: 'total', nodeType: 'summary', seq: 1, title: '总纲', content: '追查重复操作的来源。' })
    database.writeFormalOutline({ legacyKey: 'volume-1', parentLegacyKey: 'total', nodeType: 'volume', seq: 1, title: '异客的低语', content: '第一卷的调查。' })
    database.writeFormalOutline({ legacyKey: 'volume-2', parentLegacyKey: 'total', nodeType: 'volume', seq: 2, title: '无貌之城', content: '第二卷的调查。' })
    database.writeFormalOutline({ legacyKey: 'chapter-1', parentLegacyKey: 'volume-1', nodeType: 'chapter', seq: 1, title: '逻辑噪点', content: '第1章章纲。' })
  } finally { database.close() }

  await f.documents.updateChapter(1, { title: '逻辑噪点', content: '正文草稿。' })
  await f.planning.placeChapter(1, 2)
  const status = await f.planning.status()
  assert.deepEqual(status.chapterPlacements, [{ chapterId: 1, volume: 2 }])
})
