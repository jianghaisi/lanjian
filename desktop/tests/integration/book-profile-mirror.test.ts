import assert from 'node:assert/strict'
import { mkdtemp, readFile, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test, { type TestContext } from 'node:test'
import { ProjectService } from '../../src/main/modules/library/application/project-service'
import { NewFileProjectStorage } from '../../src/main/modules/library/application/new-file-project-storage'
import { ResearchLibraryService } from '../../src/main/modules/library/application/research-library-service'
import { WorkspaceService } from '../../src/main/modules/library/application/workspace-service'
import { DocumentService } from '../../src/main/modules/manuscript/application/document-service'
import { SqliteManuscriptService } from '../../src/main/modules/manuscript/application/sqlite-manuscript-service'
import { OutlinePlanningService } from '../../src/main/modules/planning/application/outline-planning-service'
import { SqliteWorkspaceDatabaseFactory } from '../../src/main/platform/storage/workspace-database'
import { SettingsStore } from '../../src/main/platform/settings/settings-store'

async function fixture(t: TestContext) {
  const parent = await realpath(tmpdir())
  const root = await mkdtemp(join(parent, 'lanjian-profile-mirror-'))
  t.after(async () => {
    assert.equal(await realpath(root), root)
    assert.equal(dirname(root), parent)
    await rm(root, { recursive: true, force: true })
  })
  const databases = new SqliteWorkspaceDatabaseFactory(), storage = new NewFileProjectStorage(databases)
  const settings = new SettingsStore(join(root, 'profile'), { available: () => true, encrypt: value => value, decrypt: value => value })
  const projects = new ProjectService(settings, undefined, undefined, path => storage.initialize(path))
  const { project } = await projects.create({ parentPath: root, name: '定义镜像', genre: '悬疑' })
  const authority = new SqliteManuscriptService(databases)
  const documents = new DocumentService(projects, undefined, authority)
  const research = new ResearchLibraryService(projects)
  const planning = new OutlinePlanningService(projects, documents, research, authority)
  const workspace = new WorkspaceService(projects, planning, research, documents, undefined, undefined, authority)
  return { project, workspace }
}

test('saving the definition in formal storage keeps the compatibility book-profile.json identical', async t => {
  const f = await fixture(t)
  const profile = await f.workspace.bookProfile()
  const saved = await f.workspace.saveBookProfile({
    ...profile,
    genre: '都市悬疑',
    subgenre: '写实调查',
    coreIdea: '靠夜班维生的大学生追查室友的重复操作，撞上能改写人的城市级系统。'
  })
  assert.equal(saved.coreIdea, '靠夜班维生的大学生追查室友的重复操作，撞上能改写人的城市级系统。')

  const mirror = JSON.parse(await readFile(join(f.project.path, '.webnovel', 'config', 'book-profile.json'), 'utf8'))
  assert.equal(mirror.coreIdea, '靠夜班维生的大学生追查室友的重复操作，撞上能改写人的城市级系统。')
  assert.equal(mirror.genre, '都市悬疑')
  assert.equal(mirror.subgenre, '写实调查')
  // 正式读取与兼容文件不能给出两个不同的定义。
  const reread = await f.workspace.bookProfile()
  assert.equal(reread.coreIdea, mirror.coreIdea)
  assert.equal(reread.genre, mirror.genre)
})
