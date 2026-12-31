import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import type { LegacyWorkspaceSnapshot } from '../../../src/main/core/ports/workspace-database'
import { MirrorLayoutMigrationService } from '../../../src/main/modules/manuscript/application/mirror-layout-migration-service'
import { SqliteManuscriptService } from '../../../src/main/modules/manuscript/application/sqlite-manuscript-service'
import { NewFileProjectStorage } from '../../../src/main/modules/library/application/new-file-project-storage'
import { ProjectService } from '../../../src/main/modules/library/application/project-service'
import { SettingsStore } from '../../../src/main/platform/settings/settings-store'
import {
  chapterOutlineMirrorPath,
  chapterProseMirrorPath,
  classifyFolderMarkdownPath,
  totalOutlineMirrorPath,
  volumeOutlineMirrorPath
} from '../../../src/main/modules/manuscript/domain/mirror-paths'
import { SqliteWorkspaceDatabaseFactory } from '../../../src/main/platform/storage/workspace-database'

function hash(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex')
}

async function exists(path: string): Promise<boolean> {
  try {
    await access(path)
    return true
  } catch {
    return false
  }
}

async function seedLegacyFlatSqliteBook(root: string, factory: SqliteWorkspaceDatabaseFactory): Promise<void> {
  await mkdir(join(root, '.webnovel', 'manuscript'), { recursive: true })
  await mkdir(join(root, '大纲', '章纲'), { recursive: true })
  await mkdir(join(root, '正文'), { recursive: true })

  const totalText = '# 全书总纲\n五卷百章蒸汽港城悬疑。'
  const vol1Text = '# 第一卷 雾港篇\n查清第七泊位旧账。'
  const ch1OutlineText = '# 第一章 雾起旧港 章纲\n子夜灯塔拾获信筒。'
  const ch1BodyText = '十一月的海雾漫过防波堤。'
  const orderJson = '{"version":1,"chapterIds":[1]}\n'

  await writeFile(join(root, '大纲', '总纲.md'), totalText, 'utf8')
  await writeFile(join(root, '大纲', '第1卷-大纲.md'), vol1Text, 'utf8')
  await writeFile(join(root, '大纲', '章纲', '第1章.md'), ch1OutlineText, 'utf8')
  await writeFile(join(root, '正文', '第1章-雾起旧港.md'), ch1BodyText, 'utf8')
  await writeFile(join(root, '.webnovel', 'manuscript', 'chapter-order.json'), orderJson, 'utf8')

  const snapshot: LegacyWorkspaceSnapshot = {
    workItemId: root,
    projectName: '雾港残卷',
    projectManifestHash: hash('manifest'),
    sourceFingerprint: hash('source'),
    totalWords: 12,
    chapters: [
      {
        legacyChapterId: 1,
        position: 1,
        title: '雾起旧港',
        content: ch1BodyText,
        contentHash: hash(ch1BodyText),
        wordCount: 12,
        mirrorRelativePath: '正文/第1章-雾起旧港.md'
      }
    ],
    outlines: [
      {
        legacyKey: 'total',
        nodeType: 'summary',
        seq: 1,
        title: '总纲',
        content: totalText,
        contentHash: hash(totalText),
        mirrorRelativePath: '大纲/总纲.md'
      },
      {
        legacyKey: 'volume-1',
        parentLegacyKey: 'total',
        nodeType: 'volume',
        seq: 1,
        title: '雾港篇',
        content: vol1Text,
        contentHash: hash(vol1Text),
        mirrorRelativePath: '大纲/第1卷-大纲.md'
      },
      {
        legacyKey: 'chapter-1',
        parentLegacyKey: 'volume-1',
        nodeType: 'chapter',
        seq: 1,
        title: '雾起旧港',
        content: ch1OutlineText,
        contentHash: hash(ch1OutlineText),
        mirrorRelativePath: '大纲/章纲/第1章.md'
      }
    ],
    chapterOrderMirror: {
      relativePath: '.webnovel/manuscript/chapter-order.json',
      content: orderJson,
      contentHash: hash(orderJson),
      observedHash: hash(orderJson)
    }
  }

  const db = await factory.open(root)
  try {
    db.importSnapshot(snapshot)
    db.activateSqlite(snapshot)
  } finally {
    db.close()
  }
}

test('mirror-paths formats 1:1 volume folders and classifies folder loaders', () => {
  assert.equal(totalOutlineMirrorPath(), '总纲.md')
  assert.equal(volumeOutlineMirrorPath(1, '第1卷 雾港篇'), '卷纲/第01卷-雾港篇.md')
  assert.equal(
    chapterOutlineMirrorPath(1, '第1章 雾起旧港 章纲', { volume: 1, title: '雾港篇' }),
    '章纲/第01卷-雾港篇/第01章-雾起旧港.md'
  )
  assert.equal(
    chapterProseMirrorPath(21, '灰海灯船', { volume: 2, title: '灰海航标' }),
    '正文/第02卷-灰海航标/第21章-灰海灯船.md'
  )
  assert.equal(classifyFolderMarkdownPath('总纲.md'), 'total-outline')
  assert.equal(classifyFolderMarkdownPath('卷纲/第01卷-雾港篇.md'), 'volume-outline')
  assert.equal(classifyFolderMarkdownPath('章纲/第01卷-雾港篇/第01章-雾起旧港.md'), 'chapter-outline')
  assert.equal(classifyFolderMarkdownPath('正文/第01卷-雾港篇/第01章-雾起旧港.md'), 'manuscript-prose')
  assert.equal(classifyFolderMarkdownPath('设定/作品定义.md'), 'setting')
  assert.equal(classifyFolderMarkdownPath('素材/自备资料/船坞笔记.md'), 'material')
})

test('MirrorLayoutMigrationService previews zero-write, creates backup, and atomically migrates flat mirrors to volume folders', async (context) => {
  const root = await mkdtemp(join(tmpdir(), 'lanjian-mirror-mig-'))
  context.after(async () => rm(root, { recursive: true, force: true }))
  const factory = new SqliteWorkspaceDatabaseFactory(() => new Date('2026-12-24T10:00:00.000Z'))
  await seedLegacyFlatSqliteBook(root, factory)

  const service = new MirrorLayoutMigrationService(factory, undefined, () => new Date('2026-12-24T10:05:00.000Z'))
  const preview = await service.preview(root)
  assert.equal(preview.required, true)
  assert.equal(preview.canMigrate, true)
  assert.equal(preview.conflicts.length, 0)
  // Preview is strictly zero-write
  assert.equal(await exists(join(root, '总纲.md')), false)
  assert.equal(await exists(join(root, '大纲', '总纲.md')), true)

  const result = await service.execute(root, preview.previewDigest)
  assert.equal(result.migrated, true)
  assert.equal(result.relocatedCount, 4)
  assert.ok(result.backupRelativeDirectory)
  assert.equal(await exists(join(root, ...result.backupRelativeDirectory!.split('/'), 'workspace.sqlite')), true)

  // New 1:1 volume directories exist with exact content
  assert.equal(await readFile(join(root, '总纲.md'), 'utf8'), '# 全书总纲\n五卷百章蒸汽港城悬疑。')
  assert.equal(await readFile(join(root, '卷纲', '第01卷-雾港篇.md'), 'utf8'), '# 第一卷 雾港篇\n查清第七泊位旧账。')
  assert.equal(
    await readFile(join(root, '章纲', '第01卷-雾港篇', '第01章-雾起旧港.md'), 'utf8'),
    '# 第一章 雾起旧港 章纲\n子夜灯塔拾获信筒。'
  )
  assert.equal(
    await readFile(join(root, '正文', '第01卷-雾港篇', '第01章-雾起旧港.md'), 'utf8'),
    '十一月的海雾漫过防波堤。'
  )

  // Old flat mirror files and empty 大纲 directory were pruned
  assert.equal(await exists(join(root, '大纲')), false)
  assert.equal(await exists(join(root, '正文', '第1章-雾起旧港.md')), false)
  assert.equal(result.preview.required, false)
})

test('MirrorLayoutMigrationService refuses migration on external unsynced Markdown edits and rolls back cleanly on failure', async (context) => {
  const root = await mkdtemp(join(tmpdir(), 'lanjian-mirror-rollback-'))
  context.after(async () => rm(root, { recursive: true, force: true }))
  const factory = new SqliteWorkspaceDatabaseFactory(() => new Date('2026-12-24T10:00:00.000Z'))
  await seedLegacyFlatSqliteBook(root, factory)

  // 1. Simulated fault after SQLite commit triggers full file + SQLite rollback
  const failingService = new MirrorLayoutMigrationService(
    factory,
    undefined,
    () => new Date('2026-12-24T10:10:00.000Z'),
    async (stage) => {
      if (stage === 'after-sqlite-commit') throw new Error('simulated disk error')
    }
  )
  const preview = await failingService.preview(root)
  await assert.rejects(() => failingService.execute(root, preview.previewDigest), /simulated disk error/)

  // Original flat files and SQLite mirror paths remain untouched
  assert.equal(await exists(join(root, '大纲', '总纲.md')), true)
  assert.equal(await exists(join(root, '正文', '第1章-雾起旧港.md')), true)
  assert.equal(await exists(join(root, '总纲.md')), false)
  const db = (await factory.openExisting(root))!
  assert.equal(db.formalChapters()[0]?.mirrorRelativePath, '正文/第1章-雾起旧港.md')
  db.close()

  // 2. External modification blocks migration without overwriting user edits
  await writeFile(join(root, '正文', '第1章-雾起旧港.md'), '外部编辑器手改的新内容。', 'utf8')
  const normalService = new MirrorLayoutMigrationService(factory)
  const conflictedPreview = await normalService.preview(root)
  assert.equal(conflictedPreview.canMigrate, false)
  assert.equal(conflictedPreview.conflicts.length, 1)
  assert.equal(conflictedPreview.conflicts[0]?.status, 'external-conflict')
})

test('V3 volume-grouped mirror paths never report false legacy flat-mirror migration required', async (context) => {
  const root = await mkdtemp(join(tmpdir(), 'lanjian-v3-no-false-mirror-'))
  context.after(async () => rm(root, { recursive: true, force: true }))
  await mkdir(join(root, '.webnovel', 'manuscript'), { recursive: true })
  await mkdir(join(root, '正文', '未分卷'), { recursive: true })

  const bodyText = '新建作品第一章正文。'
  const orderJson = '{"version":1,"chapterIds":[1]}\n'
  await writeFile(join(root, '正文', '未分卷', '第01章-序幕.md'), bodyText, 'utf8')
  await writeFile(join(root, '.webnovel', 'manuscript', 'chapter-order.json'), orderJson, 'utf8')

  const factory = new SqliteWorkspaceDatabaseFactory()
  const snapshot: LegacyWorkspaceSnapshot = {
    workItemId: root,
    projectName: '新书无误报',
    projectManifestHash: hash('manifest-v3'),
    sourceFingerprint: hash('source-v3'),
    totalWords: 9,
    chapters: [
      {
        legacyChapterId: 1,
        position: 1,
        title: '序幕',
        content: bodyText,
        contentHash: hash(bodyText),
        wordCount: 9,
        mirrorRelativePath: '正文/未分卷/第01章-序幕.md'
      }
    ],
    outlines: [
      {
        legacyKey: 'total',
        nodeType: 'summary',
        seq: 1,
        title: '总纲',
        content: '',
        contentHash: hash(''),
        mirrorRelativePath: '总纲.md'
      },
      {
        legacyKey: 'volume-1',
        parentLegacyKey: 'total',
        nodeType: 'volume',
        seq: 1,
        title: '第一卷',
        content: '',
        contentHash: hash(''),
        mirrorRelativePath: '卷纲/第01卷-第一卷.md'
      },
      {
        legacyKey: 'chapter-1',
        parentLegacyKey: 'volume-1',
        nodeType: 'chapter',
        seq: 1,
        title: '序幕',
        content: '开篇章纲',
        contentHash: hash('开篇章纲'),
        mirrorRelativePath: '章纲/第01卷-第一卷/第01章-序幕.md'
      }
    ],
    chapterOrderMirror: {
      relativePath: '.webnovel/manuscript/chapter-order.json',
      content: orderJson,
      contentHash: hash(orderJson),
      observedHash: hash(orderJson)
    }
  }

  const db = await factory.open(root)
  try {
    db.importSnapshot(snapshot)
    db.activateSqlite(snapshot)
  } finally {
    db.close()
  }

  const service = new MirrorLayoutMigrationService(factory)
  const preview = await service.preview(root)
  assert.equal(preview.required, false, 'V3 volume-grouped paths must never trigger legacy flat mirror banner')
})

test('SqliteManuscriptService.updateChapterOutline auto-seeds missing total/volume nodes on a brand-new book without throwing parent-missing error', async (context) => {
  const parent = await mkdtemp(join(tmpdir(), 'lanjian-chapter-outline-autoseed-'))
  context.after(async () => rm(parent, { recursive: true, force: true }))

  const factory = new SqliteWorkspaceDatabaseFactory()
  const storage = new NewFileProjectStorage(factory)
  const settings = new SettingsStore(join(parent, 'settings'), {
    available: () => false,
    encrypt: () => assert.fail(),
    decrypt: () => assert.fail()
  })
  const projects = new ProjectService(
    settings,
    undefined,
    path => factory.readProjectIdentity(path),
    path => storage.initialize(path)
  )
  const { project } = await projects.create({ parentPath: parent, name: '新书无总纲建章纲验证', genre: '奇幻' })
  const authority = new SqliteManuscriptService(factory)

  // Saving chapter 1 outline with plannedVolume = 1 on a brand-new book (before 总纲.md or 卷纲/第01卷.md was ever saved)
  // must auto-initialize total + volume-1 cleanly instead of throwing "大纲父节点不存在"
  const saved = await authority.updateChapterOutline(project.path, 1, '沈砚夜抵旧码头，拾获星枢铜匣。', 1)
  assert.equal(saved.content, '沈砚夜抵旧码头，拾获星枢铜匣。')
  assert.equal((await authority.outline(project.path, 1)).content, '')
  assert.equal((await authority.outline(project.path, 'total')).content, '')

  // And MirrorLayoutMigrationService must NOT report false legacy flat-mirror migration required!
  const migration = new MirrorLayoutMigrationService(factory)
  const preview = await migration.preview(project.path)
  assert.equal(preview.required, false)
})

test('ProjectService.list summarizes chapterCount and wordCount across V3 volume-grouped 正文/第XX卷-*/*.md folders', async (context) => {
  const parent = await mkdtemp(join(tmpdir(), 'lanjian-shelf-vol-summary-'))
  context.after(async () => rm(parent, { recursive: true, force: true }))

  const factory = new SqliteWorkspaceDatabaseFactory()
  const storage = new NewFileProjectStorage(factory)
  const settings = new SettingsStore(join(parent, 'settings'), {
    available: () => false,
    encrypt: () => assert.fail(),
    decrypt: () => assert.fail()
  })
  const projects = new ProjectService(
    settings,
    undefined,
    path => factory.readProjectIdentity(path),
    path => storage.initialize(path)
  )
  const { project } = await projects.create({ parentPath: parent, name: '分卷书架计数验证', genre: '都市' })
  const volDir = join(project.path, '正文', '第01卷-破产景区里跪了三千宗师')
  await mkdir(volDir, { recursive: true })
  await writeFile(join(volDir, '第01章-电诈都卷到公证处了.md'), '陆老板推开公证处大门。', 'utf8')
  await writeFile(join(volDir, '第02章-闹鬼了.md'), '雾气漫过荒山石阶。', 'utf8')

  const listed = await projects.list()
  const item = listed.projects.find(p => p.path === project.path)
  assert.ok(item, 'project appears on shelf')
  assert.equal(item.manuscript.chapterCount, 2, 'counts chapters inside per-volume prose subdirectories')
  assert.ok(item.manuscript.wordCount > 10, 'aggregates word count across per-volume prose subdirectories')
})
