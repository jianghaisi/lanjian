import { access, copyFile, mkdir, mkdtemp, rename, rm } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { AppError } from '../../../core/errors/app-error'
import {
  WORKSPACE_DATABASE_RELATIVE_PATH,
  type LegacyWorkspaceSource,
  type ShadowImportPreview,
  type ShadowImportResult,
  type WorkspaceDatabaseFactory
} from '../../../core/ports/workspace-database'
import { WorkspaceWriteCoordinator } from '../../../core/application/workspace-write-coordinator'
import { replaceWithRetry } from '../../../platform/storage/atomic-file'

export class ShadowImportService {
  private mutation: Promise<void> = Promise.resolve()

  constructor(
    private readonly source: LegacyWorkspaceSource,
    private readonly databases: WorkspaceDatabaseFactory,
    private readonly writes: WorkspaceWriteCoordinator = new WorkspaceWriteCoordinator()
  ) {}

  async preview(): Promise<ShadowImportPreview> {
    try {
      const snapshot = await this.source.snapshot()
      return {
        targetRelativePath: WORKSPACE_DATABASE_RELATIVE_PATH,
        sourceFingerprint: snapshot.sourceFingerprint,
        chapterCount: snapshot.chapters.length,
        totalWords: snapshot.totalWords,
        rebuildRequired: snapshot.rebuildRequired,
        blockers: []
      }
    } catch (error) {
      if (!(error instanceof AppError) || !['CONFLICT', 'INVALID_PROJECT_STATE', 'PATH_ESCAPE', 'UNSUPPORTED_PROJECT_VERSION'].includes(error.code)) throw error
      return {
        targetRelativePath: WORKSPACE_DATABASE_RELATIVE_PATH,
        sourceFingerprint: '',
        chapterCount: 0,
        totalWords: 0,
        blockers: [{ code: error.code, message: error.message }]
      }
    }
  }

  async import(preview: ShadowImportPreview): Promise<ShadowImportResult> {
    if (preview.targetRelativePath !== WORKSPACE_DATABASE_RELATIVE_PATH || preview.blockers.length || !/^[0-9a-f]{64}$/.test(preview.sourceFingerprint)) {
      throw new AppError('CONFLICT', '影子导入预检没有通过，未创建数据库。', { recoverable: true })
    }
    return this.serialize(() => this.importWithinLock(preview))
  }

  private async importWithinLock(preview: ShadowImportPreview): Promise<ShadowImportResult> {
    const snapshot = await this.source.snapshot()
    if (snapshot.sourceFingerprint !== preview.sourceFingerprint
      || snapshot.chapters.length !== preview.chapterCount
      || snapshot.totalWords !== preview.totalWords) {
      throw new AppError('CONFLICT', '预检后书稿发生了变化，请重新检查后再导入；原稿没有改动。', { recoverable: true })
    }
    return this.writes.run(snapshot.workItemId, async () => {
        const rebuildRequired = Boolean(preview.rebuildRequired || snapshot.rebuildRequired)
        const isolated = this.databases.openIsolated
        if (!rebuildRequired || !isolated) {
          const database = await this.databases.open(snapshot.workItemId)
          try {
            const result = database.importSnapshot(snapshot)
            database.verifySnapshot(snapshot)
            return result
          } finally { database.close() }
        }
        const sourceRoot = snapshot.workItemId
        const metadataRoot = join(sourceRoot, '.webnovel')
        const targetPath = join(metadataRoot, 'workspace.sqlite')
        const stageRoot = await mkdtemp(join(dirname(sourceRoot), `.lanjian-rebuild-${randomUUID()}-`))
        let database: import('../../../core/ports/workspace-database').WorkspaceDatabasePort | undefined
        try {
          database = await isolated.call(this.databases, stageRoot)
          const importInput = snapshot.rebuildRequired ? snapshot : { ...snapshot, rebuildRequired: true }
          const result = database.importSnapshot(importInput)
          database.verifySnapshot(importInput)
          database.activateSqlite(importInput)
          database.close()
          database = undefined
          await replaceDatabaseFiles(targetPath, metadataRoot, stageRoot)
          await rm(stageRoot, { recursive: true, force: true })
          return result
        } catch (error) {
          try { database?.close() } catch { /* best effort */ }
          await rm(stageRoot, { recursive: true, force: true }).catch(() => undefined)
          throw error
        }
    })
  }

  private async serialize<T>(operation: () => Promise<T>): Promise<T> {
    const previous = this.mutation
    let release!: () => void
    this.mutation = new Promise<void>((resolve) => { release = resolve })
    await previous
    try {
      return await operation()
    } finally {
      release()
    }
  }
}

type DatabaseReplacementFs = {
  copyFile: typeof copyFile
  mkdir: typeof mkdir
  mkdtemp: typeof mkdtemp
  rename: typeof rename
  replace: typeof replaceWithRetry
  rm: typeof rm
}

const databaseReplacementFs: DatabaseReplacementFs = {
  copyFile,
  mkdir,
  mkdtemp,
  rename,
  replace: replaceWithRetry,
  rm
}

export async function replaceDatabaseFiles(
  targetPath: string,
  metadataRoot: string,
  stageRoot: string,
  fs: DatabaseReplacementFs = databaseReplacementFs
): Promise<string> {
  const backupRoot = join(
    metadataRoot,
    'backups',
    'rebuild-' + new Date().toISOString().replace(/[:.]/g, '-')
  )
  await fs.mkdir(metadataRoot, { recursive: true })
  const rollbackRoot = await fs.mkdtemp(join(metadataRoot, '.lanjian-rebuild-rollback-'))
  const suffixes = ['', '-wal', '-shm']
  const movedOld: string[] = []
  const installedNew: string[] = []

  try {
    await fs.mkdir(metadataRoot, { recursive: true })
    await fs.mkdir(backupRoot, { recursive: true })

    const stagedDatabase = join(stageRoot, '.webnovel', 'workspace.sqlite')
    if (!await pathExists(stagedDatabase)) {
      throw new AppError('DATABASE_MIGRATION_FAILED', '隔离数据库缺少主文件，未替换正式数据库。', { recoverable: true })
    }

    for (const suffix of suffixes) {
      const target = `${targetPath}${suffix}`
      if (!await pathExists(target)) continue
      const rollback = join(rollbackRoot, `workspace.sqlite${suffix}`)
      await fs.rename(target, rollback)
      movedOld.push(suffix)
      await fs.copyFile(rollback, join(backupRoot, `workspace.sqlite${suffix}`))
    }

    for (const suffix of suffixes) {
      const staged = `${join(stageRoot, '.webnovel', 'workspace.sqlite')}${suffix}`
      const target = `${targetPath}${suffix}`
      if (!await pathExists(staged)) continue
      await fs.replace(staged, target)
      installedNew.push(suffix)
    }

    await fs.rm(rollbackRoot, { recursive: true, force: true })
    return backupRoot
  } catch (error) {
    let restored = true
    for (const suffix of installedNew) {
      await fs.rm(`${targetPath}${suffix}`, { force: true }).catch(() => { restored = false })
    }
    for (const suffix of [...movedOld].reverse()) {
      const rollback = join(rollbackRoot, `workspace.sqlite${suffix}`)
      if (await pathExists(rollback)) {
        try {
          await fs.replace(rollback, `${targetPath}${suffix}`)
        } catch {
          restored = false
        }
      }
    }
    if (!restored) {
      throw new AppError(
        'STORAGE_ERROR',
        `正式数据库替换失败，旧数据库保留在 ${rollbackRoot}，请保留该目录后重试。`,
        { recoverable: false, cause: error }
      )
    }
    throw error
  } finally {
    if (await pathExists(rollbackRoot)) {
      const rollbackFiles = await Promise.all(suffixes.map(async (suffix) => pathExists(join(rollbackRoot, `workspace.sqlite${suffix}`))))
      if (rollbackFiles.every((exists) => !exists)) await fs.rm(rollbackRoot, { recursive: true, force: true }).catch(() => undefined)
    }
  }
}

async function pathExists(path: string): Promise<boolean> {
  try { await access(path); return true } catch { return false }
}
