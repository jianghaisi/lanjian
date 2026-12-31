import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream, rmSync, rmdirSync } from 'node:fs'
import { mkdtemp, open, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { pipeline } from 'node:stream/promises'
import { AppError } from '../../../core/errors/app-error'
import { isChangingWorkspaceSnapshot, workspaceSnapshotConflict as changedSnapshot } from '../../../core/errors/workspace-snapshot-error'
import { WORKSPACE_DATABASE_RELATIVE_PATH } from '../../../core/ports/workspace-database'
import { canonicalDirectory, projectExistingPath, projectTargetPath } from '../../../platform/storage/project-path'

type FileStamp = { size: number; hash: string } | null
type SnapshotStamp = { database: FileStamp; wal: FileStamp; journal: FileStamp }

const QUICK_SAMPLE_BYTES = 4096
const SHARED_SNAPSHOT_IDLE_MS = 250
const MAX_SHARED_SNAPSHOT_ROOTS = 32

type SharedSnapshotEntry = {
  root: string
  key: string
  path: string
  sourceFingerprint: string
  anchorDb: DatabaseSync | null
  rawDispose: () => void
  refCount: number
  evicted: boolean
  idleTimer: ReturnType<typeof setTimeout> | null
}

function disposeSharedEntryResources(entry: SharedSnapshotEntry): void {
  if (entry.anchorDb) {
    try {
      entry.anchorDb.close()
    } catch {
      /* ignore anchor close failure */
    }
    entry.anchorDb = null
  }
  entry.rawDispose()
}

const sharedSnapshots = new Map<string, SharedSnapshotEntry>()
const inflightSnapshots = new Map<string, Promise<SharedSnapshotEntry | null>>()

function scheduleOrDisposeEntry(entry: SharedSnapshotEntry): void {
  if (entry.idleTimer) {
    clearTimeout(entry.idleTimer)
    entry.idleTimer = null
  }
  if (entry.refCount > 0) return
  if (entry.evicted) {
    if (sharedSnapshots.get(entry.root) === entry) sharedSnapshots.delete(entry.root)
    disposeSharedEntryResources(entry)
    return
  }
  const timer = setTimeout(() => {
    entry.idleTimer = null
    if (entry.refCount <= 0) {
      if (sharedSnapshots.get(entry.root) === entry) sharedSnapshots.delete(entry.root)
      disposeSharedEntryResources(entry)
    }
  }, SHARED_SNAPSHOT_IDLE_MS)
  timer.unref?.()
  entry.idleTimer = timer
}

function evictSharedEntry(root: string): void {
  const prev = sharedSnapshots.get(root)
  if (!prev) return
  sharedSnapshots.delete(root)
  prev.evicted = true
  if (prev.refCount <= 0) scheduleOrDisposeEntry(prev)
}

function leaseSharedEntry(entry: SharedSnapshotEntry): {
  path: string
  sourceFingerprint: string
  dispose(): void
} {
  if (entry.idleTimer) {
    clearTimeout(entry.idleTimer)
    entry.idleTimer = null
  }
  entry.refCount += 1
  let released = false
  return {
    path: entry.path,
    sourceFingerprint: entry.sourceFingerprint,
    dispose() {
      if (released) return
      released = true
      entry.refCount = Math.max(0, entry.refCount - 1)
      if (entry.refCount <= 0) scheduleOrDisposeEntry(entry)
    }
  }
}

async function quickFileSignature(path: string, includeTail: boolean): Promise<{ size: number; token: string } | null> {
  let handle: Awaited<ReturnType<typeof open>> | undefined
  try {
    handle = await open(path, 'r')
    const info = await handle.stat({ bigint: true })
    if (!info.isFile()) throw changedSnapshot()
    const size = Number(info.size)
    const digest = createHash('sha256')
    digest.update(`${info.size}:${info.mtimeNs}:${info.ctimeNs}:`)
    if (size > 0) {
      const headLen = Math.min(QUICK_SAMPLE_BYTES, size)
      const headBuf = Buffer.allocUnsafe(headLen)
      const headRead = await handle.read(headBuf, 0, headLen, 0)
      digest.update(headBuf.subarray(0, headRead.bytesRead))
      if (includeTail && size > QUICK_SAMPLE_BYTES) {
        const tailLen = Math.min(QUICK_SAMPLE_BYTES, size - QUICK_SAMPLE_BYTES)
        const tailPos = size - tailLen
        const tailBuf = Buffer.allocUnsafe(tailLen)
        const tailRead = await handle.read(tailBuf, 0, tailLen, tailPos)
        digest.update(':tail:')
        digest.update(tailBuf.subarray(0, tailRead.bytesRead))
      }
    }
    return { size, token: digest.digest('hex') }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw error
  } finally {
    await handle?.close().catch(() => undefined)
  }
}

async function quickSourceSignature(workItemId: string): Promise<{ root: string; key: string | null }> {
  const root = await canonicalDirectory(workItemId)
  const databasePath = await projectTargetPath(root, join(root, ...WORKSPACE_DATABASE_RELATIVE_PATH.split('/')))
  const sourcePaths = {
    database: databasePath,
    wal: await projectTargetPath(root, `${databasePath}-wal`),
    journal: await projectTargetPath(root, `${databasePath}-journal`)
  }
  const [dbSig, walSig, journalSig] = await Promise.all([
    containedSource(root, sourcePaths.database).then((p) => quickFileSignature(p, false)),
    containedSource(root, sourcePaths.wal).then((p) => quickFileSignature(p, true)),
    containedSource(root, sourcePaths.journal).then((p) => quickFileSignature(p, false))
  ])
  if (!dbSig) {
    if (walSig || journalSig) throw changedSnapshot('recovery-required')
    return { root, key: null }
  }
  if (journalSig && journalSig.size > 0) throw changedSnapshot('recovery-required')
  return { root, key: `${dbSig.token}:${walSig?.token ?? 'no-wal'}:${journalSig?.token ?? 'no-journal'}` }
}

/**
 * SQLite readOnly still creates WAL sidecars in a writable source directory.
 * Inspect a private, byte-verified copy instead. This is not a backup API: any
 * concurrent source change or hot rollback journal fails closed for a fresh read.
 */
export async function eventReadSnapshot(workItemId: string, afterCopy?: (privatePath: string) => Promise<void>): Promise<{
  path: string
  sourceFingerprint: string
  dispose(): void
} | null> {
  const root = await canonicalDirectory(workItemId)
  const databasePath = await projectTargetPath(root, join(root, ...WORKSPACE_DATABASE_RELATIVE_PATH.split('/')))
  // Validate each sidecar independently: a sidecar itself can be a link outside the book.
  const sourcePaths = {
    database: databasePath,
    wal: await projectTargetPath(root, `${databasePath}-wal`),
    journal: await projectTargetPath(root, `${databasePath}-journal`)
  }
  const inspect = async (): Promise<SnapshotStamp> => ({
    database: await fileStamp(await containedSource(root, sourcePaths.database)),
    wal: await fileStamp(await containedSource(root, sourcePaths.wal)),
    journal: await fileStamp(await containedSource(root, sourcePaths.journal))
  })
  const before = await inspect()
  if (!before.database) {
    if (before.wal || before.journal) throw changedSnapshot('recovery-required')
    return null
  }
  if (before.journal && before.journal.size > 0) throw changedSnapshot('recovery-required')
  const temporaryRoot = await mkdtemp(join(tmpdir(), 'lanjian-event-read-'))
  const path = join(temporaryRoot, 'snapshot.sqlite')
  let disposed = false
  const dispose = () => {
    if (disposed) return
    disposed = true
    // Exact owned files only; never recursively clean a book, temp root or unknown file.
    for (const suffix of ['-shm', '-wal', '-journal', '']) {
      try { rmSync(`${path}${suffix}`, { force: true }) } catch { /* retained private snapshot on cleanup failure */ }
    }
    try { rmdirSync(temporaryRoot) } catch { /* do not remove unrecognized contents */ }
  }
  try {
    // Windows CopyFile can temporarily deny writable opens of its source.
    // Stream with normal read sharing; the byte checks below still reject races.
    await pipeline(createReadStream(await containedSource(root, sourcePaths.database)), createWriteStream(path, { flags: 'wx' }))
    if (before.wal) await pipeline(createReadStream(await containedSource(root, sourcePaths.wal)), createWriteStream(`${path}-wal`, { flags: 'wx' }))
    await afterCopy?.(path)
    const copied = { database: await fileStamp(path), wal: await fileStamp(`${path}-wal`) }
    // Two source observations plus the actual copied bytes must agree. This rejects
    // checkpoint/copy races rather than assuming that copying the main DB is enough.
    const after = await inspect()
    if (JSON.stringify(before) !== JSON.stringify(after)
      || JSON.stringify(copied.database) !== JSON.stringify(before.database)
      || JSON.stringify(copied.wal) !== JSON.stringify(before.wal)) throw changedSnapshot()
    for (const source of Object.values(sourcePaths)) {
      await containedSource(root, source)
    }
    return { path, sourceFingerprint: createHash('sha256').update(JSON.stringify(before)).digest('hex'), dispose }
  } catch (error) {
    dispose()
    if (error instanceof AppError) throw error
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw changedSnapshot()
    throw new AppError('STORAGE_ERROR', '暂时无法建立只读事件快照；作品文件没有被改写。', { recoverable: true, cause: error })
  }
}

/** Initial inspection may race a normal checkpoint. Retry only acquisition, never a reviewed commit. */
export async function stableEventReadSnapshot(workItemId: string) {
  for (let attempt = 0; ; attempt += 1) {
    try {
      const probe = await quickSourceSignature(workItemId)
      if (!probe.key) {
        evictSharedEntry(probe.root)
        return null
      }
      const cached = sharedSnapshots.get(probe.root)
      if (cached && !cached.evicted && cached.key === probe.key) {
        const alive = await stat(cached.path).then((s) => s.isFile()).catch(() => false)
        if (alive) return leaseSharedEntry(cached)
        evictSharedEntry(probe.root)
      } else if (cached && cached.key !== probe.key) {
        evictSharedEntry(probe.root)
      }

      const inflightKey = `${probe.root}\u0000${probe.key}`
      const existingInflight = inflightSnapshots.get(inflightKey)
      if (existingInflight) {
        const shared = await existingInflight
        if (!shared) return null
        if (shared.evicted) throw changedSnapshot()
        const confirm = await quickSourceSignature(workItemId)
        if (confirm.key !== shared.key) throw changedSnapshot()
        return leaseSharedEntry(shared)
      }

      const createTask = (async (): Promise<SharedSnapshotEntry | null> => {
        const raw = await eventReadSnapshot(workItemId)
        if (!raw) return null
        try {
          const postProbe = await quickSourceSignature(workItemId)
          if (!postProbe.key) throw changedSnapshot()
          if (sharedSnapshots.size >= MAX_SHARED_SNAPSHOT_ROOTS && !sharedSnapshots.has(probe.root)) {
            const oldestRoot = sharedSnapshots.keys().next().value
            if (oldestRoot) evictSharedEntry(oldestRoot)
          }
          evictSharedEntry(probe.root)
          // Keep an anchor readOnly connection open for the lifetime of the shared
          // entry so Windows SQLite WAL never unlinks and re-opens `.sqlite-shm`
          // (`DELETE_PENDING` -> `unable to open database file`) across concurrent
          // or back-to-back read-only facades.
          let anchorDb: DatabaseSync | null = null
          try {
            anchorDb = new DatabaseSync(raw.path, { readOnly: true, allowExtension: false })
            anchorDb.exec('PRAGMA query_only = ON; PRAGMA busy_timeout = 100;')
            anchorDb.prepare('PRAGMA user_version').get()
          } catch {
            try { anchorDb?.close() } catch { /* ignore */ }
            anchorDb = null
          }
          const entry: SharedSnapshotEntry = {
            root: probe.root,
            key: postProbe.key,
            path: raw.path,
            sourceFingerprint: raw.sourceFingerprint,
            anchorDb,
            rawDispose: raw.dispose,
            refCount: 0,
            evicted: false,
            idleTimer: null
          }
          sharedSnapshots.set(probe.root, entry)
          return entry
        } catch (err) {
          raw.dispose()
          throw err
        }
      })()

      inflightSnapshots.set(inflightKey, createTask)
      try {
        const created = await createTask
        return created ? leaseSharedEntry(created) : null
      } finally {
        if (inflightSnapshots.get(inflightKey) === createTask) {
          inflightSnapshots.delete(inflightKey)
        }
      }
    } catch (error) {
      if (!isChangingWorkspaceSnapshot(error) || attempt >= 2) throw error
    }
  }
}

async function containedSource(root: string, path: string): Promise<string> {
  await projectTargetPath(root, path)
  try { return await projectExistingPath(root, path) } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return path
    throw error
  }
}

async function fileStamp(path: string): Promise<FileStamp> {
  try {
    const info = await stat(path)
    if (!info.isFile()) throw changedSnapshot()
    const hash = createHash('sha256')
    let size = 0
    for await (const chunk of createReadStream(path)) {
      size += chunk.length
      hash.update(chunk)
    }
    if (size !== info.size) throw changedSnapshot()
    return { size, hash: hash.digest('hex') }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw error
  }
}
