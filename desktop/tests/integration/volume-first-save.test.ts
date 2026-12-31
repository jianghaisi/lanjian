import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { mkdtemp, realpath, rm, readFile, readdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { createHash } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { SqliteWorkspaceDatabaseFactory } from '../../src/main/platform/storage/workspace-database'
import { ProjectService } from '../../src/main/modules/library/application/project-service'
import { NewFileProjectStorage } from '../../src/main/modules/library/application/new-file-project-storage'
import { CurrentProjectLegacyWorkspaceSource } from '../../src/main/modules/library/application/legacy-workspace-source'
import { SettingsStore } from '../../src/main/platform/settings/settings-store'
import { DocumentService } from '../../src/main/modules/manuscript/application/document-service'
import { SqliteManuscriptService } from '../../src/main/modules/manuscript/application/sqlite-manuscript-service'
import { ManuscriptCommitJournal } from '../../src/main/modules/manuscript/adapters/manuscript-commit-journal'
import { CharacterStateService } from '../../src/main/modules/characters/application/character-state-service'

async function fixture(t: TestContext, fileMode = true) {
  const parent = await realpath(tmpdir()), root = await mkdtemp(join(parent, 'lanjian-volume-first-save-'))
  t.after(async () => { assert.equal(dirname(await realpath(root)), parent); await rm(root, { recursive: true, force: true }) })
  const databases = new SqliteWorkspaceDatabaseFactory(), storage = new NewFileProjectStorage(databases)
  const settings = new SettingsStore(join(root, 'settings'), { available: () => false, encrypt: () => assert.fail(), decrypt: () => assert.fail() })
  const projects = new ProjectService(settings, undefined, path => databases.readProjectIdentity(path), fileMode ? path => storage.initialize(path) : undefined)
  const { project } = await projects.create({ parentPath: root, name: '首次卷纲隔离验证', genre: '悬疑' })
  if (!fileMode) {
    const snapshot = await new CurrentProjectLegacyWorkspaceSource(projects, new DocumentService(projects)).snapshot()
    const db = await databases.open(project.path)
    try { db.importSnapshot(snapshot); db.activateSqlite(snapshot) } finally { db.close() }
  }
  const authority = new SqliteManuscriptService(databases)
  const path = project.path
  await writeFile(join(path, '不得改写.txt'), '无关作者文件。')
  const raw = <T>(read: (db: DatabaseSync) => T) => {
    const db = new DatabaseSync(join(path, '.webnovel/workspace.sqlite'))
    try { return read(db) } finally { db.close() }
  }
  const open = async () => { const db = await databases.openExisting(path); assert.ok(db); return db }
  return { path, projects, authority, raw, open }
}

for (const fileMode of [true, false]) test(`first volume save creates only an empty root and preserves subsequent edits (${fileMode ? 'files-v1' : 'legacy-sqlite'})`, async t => {
  const f = await fixture(t, fileMode)
  if (fileMode) {
    const initial = await f.open()
    try {
      assert.equal(initial.formalOutlinePlanningStateReady(), true)
      assert.equal(initial.formalCharacterStateReady(), true)
      assert.equal(initial.outlinePlanningState().revision, 1)
      assert.equal(initial.outlinePlanningStateMirror()?.status, 'synced')
      assert.equal(initial.characterStateMirror()?.status, 'synced')
    } finally { initial.close() }
    const initialMirror = JSON.parse(await readFile(join(f.path, '.webnovel/planning/outline-state.json'), 'utf8'))
    assert.deepEqual(initialMirror.volumes, [])
    assert.deepEqual(initialMirror.chapterPlacements, [])
    const characterMirror = JSON.parse(await readFile(join(f.path, '.webnovel/story-state/characters.json'), 'utf8'))
    assert.equal(characterMirror.workItemId, f.path)
    assert.deepEqual(characterMirror.anchors, [])
    await new CharacterStateService(f.projects, f.authority).validateLedger()
  }
  assert.equal((await f.authority.outline(f.path, 1)).content, '')
  assert.equal(f.raw(db => db.prepare('SELECT COUNT(*) AS n FROM outline_nodes').get()!.n), 0)
  const saved = await f.authority.updateOutline(f.path, 1, '卷纲：寻找寄信人。')
  assert.equal(saved.content, '卷纲：寻找寄信人。')
  let db = await f.open()
  let rootVersion: string
  try {
    const nodes = db.formalOutlines()
    assert.equal(nodes.length, 2)
    const total = nodes.find(n => n.legacyKey === 'total')!, volume = nodes.find(n => n.legacyKey === 'volume-1')!
    assert.equal(total.content, ''); assert.equal(volume.parentLegacyKey, 'total')
    rootVersion = total.currentVersionId
    assert.match(await readFile(join(f.path, volume.mirrorRelativePath), 'utf8'), /寻找寄信人/)
    assert.equal((await readFile(join(f.path, total.mirrorRelativePath), 'utf8')).trim(), '')
  } finally { db.close() }
  await f.authority.updateOutline(f.path, 1, '卷纲：找到寄信人的旧地址。')
  db = await f.open()
  try {
    assert.equal(db.formalOutlines().find(n => n.legacyKey === 'total')!.currentVersionId, rootVersion)
    assert.equal(db.formalOutlines().find(n => n.legacyKey === 'volume-1')!.content, '卷纲：找到寄信人的旧地址。')
    assert.throws(() => db.createFormalVolumeOutline({ volume: 1, title: '重复卷', content: '不能覆盖' }), { code: 'CONFLICT' })
  } finally { db.close() }
  assert.equal(await readFile(join(f.path, '不得改写.txt'), 'utf8'), '无关作者文件。')
})

test('rebinds a moved new-book character-state identity without reporting ledger damage', async t => {
  const f = await fixture(t)
  const database = await f.open()
  try {
    const current = database.characterState()
    const previousPath = `${f.path}-before-move`
    const state = JSON.parse(current.content) as { workItemId: string; anchors: unknown[] }
    state.workItemId = previousPath
    state.anchors = [{ id: 'character-retained', name: '搬迁前的人物', sourceRefs: [] }]
    const content = JSON.stringify(state)
    const hash = createHash('sha256').update(content).digest('hex')
    database.replaceCharacterState(current.contentHash, content, hash)
  } finally { database.close() }

  const characterStates = new CharacterStateService(f.projects, f.authority)
  await characterStates.validateLedger()
  const repaired = await characterStates.state()
  assert.equal(repaired.workItemId, f.path)
  assert.deepEqual(repaired.anchors.map(anchor => anchor.name), ['搬迁前的人物'])

  const verified = await f.open()
  try { assert.equal(verified.characterStateMirror()?.status, 'synced') } finally { verified.close() }
})

test('first save under an existing total never rewrites its text or version', async t => {
  const f = await fixture(t)
  await f.authority.updateOutline(f.path, 'total', '已有总纲原文。')
  let db = await f.open()
  let before
  try { before = db.formalOutlines().find(n => n.legacyKey === 'total')! } finally { db.close() }
  await f.authority.updateOutline(f.path, 2, '第二卷独立稿。')
  db = await f.open()
  try { assert.deepEqual(db.formalOutlines().find(n => n.legacyKey === 'total'), before) } finally { db.close() }
})

test('invalid input, archived identities and a failing child insert leave no partial root', async t => {
  const f = await fixture(t)
  let db = await f.open()
  try {
    for (const volume of [0, -1, 1.5, 1001]) assert.throws(() => db.createFormalVolumeOutline({ volume, title: '卷', content: '' }), { code: 'VALIDATION_ERROR' })
    assert.throws(() => db.createFormalVolumeOutline({ volume: 1, title: ' ', content: '' }), { code: 'VALIDATION_ERROR' })
    // The ordinary write still refuses a missing parent; only explicit first-save owns initialization.
    assert.throws(() => db.writeFormalOutline({ legacyKey: 'volume-1', nodeType: 'volume', seq: 1, title: '卷', content: '' }), { code: 'VALIDATION_ERROR' })
  } finally { db.close() }
  f.raw(raw => raw.exec("CREATE TRIGGER fail_volume BEFORE INSERT ON outline_nodes WHEN NEW.legacy_key = 'volume-1' BEGIN SELECT RAISE(ABORT, 'test child failure'); END"))
  await assert.rejects(f.authority.updateOutline(f.path, 1, '不得半提交。'), { code: 'STORAGE_ERROR' })
  assert.equal(f.raw(raw => raw.prepare('SELECT COUNT(*) AS n FROM outline_nodes').get()!.n), 0)
  assert.deepEqual(new ManuscriptCommitJournal(f.path).pending(), [])
  assert.deepEqual(await readdir(join(f.path, '大纲')), [])
  f.raw(raw => raw.exec('DROP TRIGGER fail_volume'))
  await f.authority.updateOutline(f.path, 'total', '原总纲。')
  f.raw(raw => raw.exec("UPDATE outline_nodes SET status = 'archived' WHERE legacy_key = 'total'"))
  await assert.rejects(f.authority.updateOutline(f.path, 1, '不能复活父级。'), { code: 'CONFLICT' })
  assert.equal(f.raw(raw => raw.prepare('SELECT COUNT(*) AS n FROM outline_nodes').get()!.n), 1)
})

test('reopen replays the exact first-save operation after files were replaced but metadata failed', async t => {
  const f = await fixture(t)
  f.raw(raw => raw.exec("CREATE TRIGGER fail_commit BEFORE INSERT ON manuscript_file_commits BEGIN SELECT RAISE(ABORT, 'test metadata failure'); END"))
  await assert.rejects(f.authority.updateOutline(f.path, 1, '需要恢复的卷纲。'), { code: 'STORAGE_ERROR' })
  const journal = new ManuscriptCommitJournal(f.path), pending = journal.pending()
  assert.equal(pending.length, 1)
  assert.equal(pending[0].files.length, 2)
  assert.equal(f.raw(raw => raw.prepare('SELECT COUNT(*) AS n FROM outline_nodes').get()!.n), 0)
  f.raw(raw => raw.exec('DROP TRIGGER fail_commit'))
  const db = await f.open()
  try {
    db.recoverManuscriptCommits()
    assert.equal(db.formalOutlines().find(n => n.legacyKey === 'volume-1')!.content, '需要恢复的卷纲。')
    assert.equal(db.formalOutlines().find(n => n.legacyKey === 'total')!.content, '')
    db.recoverManuscriptCommits()
    assert.equal(db.formalOutlines().length, 2)
  } finally { db.close() }
  assert.deepEqual(journal.pending(), [])
})
