import { createHash } from 'node:crypto'
import { copyFile, mkdir, readFile, readdir, rmdir, stat, unlink } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { AppError } from '../../../core/errors/app-error'
import { WorkspaceWriteCoordinator } from '../../../core/application/workspace-write-coordinator'
import type { WorkspaceDatabaseFactory, WorkspaceVolumeMirrorRelocationInput } from '../../../core/ports/workspace-database'
import { atomicWriteText } from '../../../platform/storage/atomic-file'
import { canonicalDirectory, projectDirectory, projectExistingPath, projectTargetPath } from '../../../platform/storage/project-path'
import { isLegacyFlatMirrorRelativePath } from '../domain/mirror-paths'

export type MirrorLayoutMigrationItem = {
  kind: 'body' | 'outline'
  sourceId: string
  identityKey: string
  title: string
  fromRelativePath: string
  toRelativePath: string
  status: 'already-migrated' | 'ready' | 'missing-recreate' | 'external-conflict' | 'target-collision'
  contentHash: string
}

export type MirrorLayoutMigrationPreview = {
  workItemId: string
  required: boolean
  canMigrate: boolean
  previewDigest: string
  items: MirrorLayoutMigrationItem[]
  conflicts: MirrorLayoutMigrationItem[]
}

export type MirrorLayoutMigrationResult = {
  migrated: boolean
  backupRelativeDirectory: string | null
  relocatedCount: number
  preview: MirrorLayoutMigrationPreview
}

/**
 * Safe volume-structured readable `.md` mirror migration for existing SQLite-authoritative projects.
 * Enforces: zero-write preview -> external conflict check -> pre-migration backup -> atomic file + SQLite commit -> full rollback on failure.
 */
export class MirrorLayoutMigrationService {
  constructor(
    private readonly databases: WorkspaceDatabaseFactory,
    private readonly writes: WorkspaceWriteCoordinator = new WorkspaceWriteCoordinator(),
    private readonly now: () => Date = () => new Date(),
    /** Test injection hook to verify failure rollback guarantees. */
    private readonly faultHook?: (stage: 'after-target-write' | 'after-sqlite-commit') => Promise<void> | void
  ) {}

  async preview(rootValue: string): Promise<MirrorLayoutMigrationPreview> {
    const root = await canonicalDirectory(rootValue)
    const db = await this.databases.openExisting(root)
    if (!db || db.storageMode() !== 'sqlite') {
      return {
        workItemId: root,
        required: false,
        canMigrate: false,
        previewDigest: sha256('non-sqlite'),
        items: [],
        conflicts: []
      }
    }
    try {
      return await this.computePreview(root, db)
    } finally {
      db.close()
    }
  }

  async execute(rootValue: string, expectedPreviewDigest: string): Promise<MirrorLayoutMigrationResult> {
    const root = await canonicalDirectory(rootValue)
    return this.writes.run(root, async () => {
      const db = await this.databases.openExisting(root)
      if (!db || db.storageMode() !== 'sqlite') {
        throw new AppError('CONFLICT', '作品尚未启用 SQLite 正式存储，无法执行分卷镜像目录迁移。', { recoverable: true })
      }
      try {
        db.recoverManuscriptCommits()
        const currentPreview = await this.computePreview(root, db)
        if (currentPreview.previewDigest !== expectedPreviewDigest) {
          throw new AppError('CONFLICT', '作品内容或镜像文件在预览后发生变化，请刷新预览后再迁移。', { recoverable: true })
        }
        if (!currentPreview.required) {
          return { migrated: false, backupRelativeDirectory: null, relocatedCount: 0, preview: currentPreview }
        }
        if (!currentPreview.canMigrate) {
          throw new AppError('CONFLICT', '存在未同步的外部 Markdown 修改或目标路径冲突，未覆盖任何原文件。', { recoverable: true })
        }

        const actionable = currentPreview.items.filter(
          (item) => item.status === 'ready' || item.status === 'missing-recreate'
        )
        const stamp = this.now().toISOString().replace(/[:.]/g, '-')
        const backupRelativeDirectory = `.webnovel/backups/mirror-layout-${stamp}`
        const backupRoot = await projectTargetPath(root, join(root, ...backupRelativeDirectory.split('/')))
        await mkdir(backupRoot, { recursive: true })

        // 1. Pre-migration backup of SQLite database + every existing source mirror file
        const sqliteBackupPath = join(backupRoot, 'workspace.sqlite')
        db.backupTo(sqliteBackupPath)
        const backedUpSources = new Map<string, string>()
        for (const item of actionable) {
          const existing = await this.readDiskBytes(root, item.fromRelativePath)
          if (existing !== null) {
            const backupFile = join(backupRoot, 'files', ...item.fromRelativePath.split('/'))
            await mkdir(dirname(backupFile), { recursive: true })
            const sourceFullPath = await projectExistingPath(root, join(root, ...item.fromRelativePath.split('/')))
            await copyFile(sourceFullPath, backupFile)
            backedUpSources.set(item.fromRelativePath, backupFile)
          }
        }
        await atomicWriteText(
          join(backupRoot, 'manifest.json'),
          `${JSON.stringify({ version: 1, createdAt: this.now().toISOString(), previewDigest: expectedPreviewDigest, items: actionable }, null, 2)}\n`
        )

        // 2. Write target volume-structured `.md` files & track newly created files for rollback
        const expectedEntries = db.expectedVolumeMirrorPlans()
        const contentByKey = new Map(expectedEntries.map((e) => [`${e.kind}:${e.sourceId}`, e.content]))
        const createdTargets: string[] = []
        const removedSources: string[] = []
        let sqliteCommitted = false

        try {
          for (const item of actionable) {
            const content = contentByKey.get(`${item.kind}:${item.sourceId}`) ?? ''
            const targetPath = await projectTargetPath(root, join(root, ...item.toRelativePath.split('/')))
            const preExistingTarget = await this.readDiskHash(root, item.toRelativePath)
            if (preExistingTarget !== null && preExistingTarget !== item.contentHash) {
              throw new AppError('CONFLICT', `目标路径已存在不同内容的文件：${item.toRelativePath}`, { recoverable: true })
            }
            await mkdir(dirname(targetPath), { recursive: true })
            if (preExistingTarget === null) {
              await atomicWriteText(targetPath, content)
              createdTargets.push(item.toRelativePath)
            }
            const verifyHash = await this.readDiskHash(root, item.toRelativePath)
            if (verifyHash !== item.contentHash) {
              throw new AppError('STORAGE_ERROR', `迁移目标文件校验未通过：${item.toRelativePath}`, { recoverable: true })
            }
          }

          await this.faultHook?.('after-target-write')

          // 3. Atomic SQLite relocation commit
          const relocations: WorkspaceVolumeMirrorRelocationInput[] = actionable.map((item) => ({
            kind: item.kind,
            sourceId: item.sourceId,
            fromRelativePath: item.fromRelativePath,
            toRelativePath: item.toRelativePath,
            contentHash: item.contentHash
          }))
          db.applyVolumeMirrorLayoutRelocation(relocations)
          sqliteCommitted = true

          await this.faultHook?.('after-sqlite-commit')

          // 4. Clean up old flat mirror files & empty legacy directories
          const activeTargetSet = new Set(expectedEntries.map((e) => e.targetRelativePath.toLocaleLowerCase('en-US')))
          for (const item of actionable) {
            if (item.fromRelativePath.toLocaleLowerCase('en-US') === item.toRelativePath.toLocaleLowerCase('en-US')) continue
            if (activeTargetSet.has(item.fromRelativePath.toLocaleLowerCase('en-US'))) continue
            const currentOldHash = await this.readDiskHash(root, item.fromRelativePath)
            if (currentOldHash !== null) {
              if (currentOldHash !== item.contentHash) {
                throw new AppError('CONFLICT', `迁移清理前原文件已被外部修改：${item.fromRelativePath}`, { recoverable: true })
              }
              const oldPath = await projectExistingPath(root, join(root, ...item.fromRelativePath.split('/')))
              await unlink(oldPath)
              removedSources.push(item.fromRelativePath)
            }
          }
          await this.pruneEmptyLegacyOutlineDirs(root)

          const afterPreview = await this.computePreview(root, db)
          return {
            migrated: true,
            backupRelativeDirectory,
            relocatedCount: actionable.length,
            preview: afterPreview
          }
        } catch (error) {
          // Full Rollback: restore any removed source files, revert SQLite relocation if committed, and delete newly written target files
          for (const oldRel of removedSources) {
            const backupCopy = backedUpSources.get(oldRel)
            if (backupCopy) {
              const restoreTarget = await projectTargetPath(root, join(root, ...oldRel.split('/')))
              await mkdir(dirname(restoreTarget), { recursive: true }).catch(() => undefined)
              await copyFile(backupCopy, restoreTarget).catch(() => undefined)
            }
          }
          if (sqliteCommitted) {
            try {
              db.applyVolumeMirrorLayoutRelocation(
                actionable.map((item) => ({
                  kind: item.kind,
                  sourceId: item.sourceId,
                  fromRelativePath: item.toRelativePath,
                  toRelativePath: item.fromRelativePath,
                  contentHash: item.contentHash
                }))
              )
            } catch { /* retain root error */ }
          }
          for (const targetRel of createdTargets) {
            const createdPath = await projectTargetPath(root, join(root, ...targetRel.split('/'))).catch(() => null)
            if (createdPath) await unlink(createdPath).catch(() => undefined)
          }
          throw error
        }
      } finally {
        db.close()
      }
    })
  }

  private async computePreview(root: string, db: import('../../../core/ports/workspace-database').WorkspaceDatabasePort): Promise<MirrorLayoutMigrationPreview> {
    const plans = db.expectedVolumeMirrorPlans()
    const targetPathsSeen = new Map<string, string>()
    const items: MirrorLayoutMigrationItem[] = []

    for (const entry of plans) {
      const normalizedTarget = entry.targetRelativePath.toLocaleLowerCase('en-US')
      const normalizedCurrent = entry.currentRelativePath.toLocaleLowerCase('en-US')
      const duplicateOwner = targetPathsSeen.get(normalizedTarget)
      targetPathsSeen.set(normalizedTarget, entry.identityKey)

      const sourceDiskHash = await this.readDiskHash(root, entry.currentRelativePath)
      const targetDiskHash = normalizedCurrent === normalizedTarget
        ? sourceDiskHash
        : await this.readDiskHash(root, entry.targetRelativePath)

      let status: MirrorLayoutMigrationItem['status']
      if (duplicateOwner && duplicateOwner !== entry.identityKey) {
        status = 'target-collision'
      } else if (entry.mirrorStatus === 'conflict') {
        status = 'external-conflict'
      } else if (sourceDiskHash !== null && sourceDiskHash !== entry.contentHash && (entry.observedHash === null || sourceDiskHash !== entry.observedHash)) {
        status = 'external-conflict'
      } else if (normalizedCurrent === normalizedTarget) {
        status = sourceDiskHash === null ? 'missing-recreate' : 'already-migrated'
      } else if (targetDiskHash !== null && targetDiskHash !== entry.contentHash) {
        status = 'target-collision'
      } else if (sourceDiskHash === null) {
        status = 'missing-recreate'
      } else {
        status = 'ready'
      }

      items.push({
        kind: entry.kind,
        sourceId: entry.sourceId,
        identityKey: entry.identityKey,
        title: entry.title,
        fromRelativePath: entry.currentRelativePath,
        toRelativePath: entry.targetRelativePath,
        status,
        contentHash: entry.contentHash
      })
    }

    const conflicts = items.filter((item) => item.status === 'external-conflict' || item.status === 'target-collision')
    const required = items.some(
      (item) => item.status !== 'already-migrated' && isLegacyFlatMirrorRelativePath(item.fromRelativePath, item.kind)
    )
    const canMigrate = required && conflicts.length === 0
    const previewDigest = sha256(JSON.stringify(items))
    return {
      workItemId: root,
      required,
      canMigrate,
      previewDigest,
      items,
      conflicts
    }
  }

  private async readDiskBytes(root: string, relativePath: string): Promise<Buffer | null> {
    try {
      const target = await projectExistingPath(root, join(root, ...relativePath.split('/')))
      const detail = await stat(target)
      if (!detail.isFile()) return null
      return await readFile(target)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
      throw error
    }
  }

  private async readDiskHash(root: string, relativePath: string): Promise<string | null> {
    const bytes = await this.readDiskBytes(root, relativePath)
    return bytes ? createHash('sha256').update(bytes).digest('hex') : null
  }

  private async pruneEmptyLegacyOutlineDirs(root: string): Promise<void> {
    for (const rel of ['大纲/章纲', '大纲']) {
      try {
        const dir = await projectDirectory(root, join(root, ...rel.split('/')))
        const remaining = await readdir(dir)
        if (remaining.length === 0) await rmdir(dir)
      } catch {
        // Non-existent or non-empty directory is safely left untouched.
      }
    }
  }
}

function sha256(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}
