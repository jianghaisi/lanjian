import { readdir, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type { ProjectSummary } from '../../../../contracts/index'
import { measureManuscript } from '../../../../contracts/manuscript/manuscript-metrics'
import { parseChapterFileName } from '../../manuscript/domain/chapter-file'
import { projectExistingPath } from '../../../platform/storage/project-path'
import { stableEventReadSnapshot } from '../../timeline/adapters/event-read-snapshot'

type LastEditedChapter = ProjectSummary['manuscript']['lastEditedChapter']

export type LibraryShelfSqliteMetadata = {
  lastEditedChapter: LastEditedChapter
  authoritativeCounts?: {
    chapterCount: number
    wordCount: number
  }
}
const missing = (error: unknown) => (error as NodeJS.ErrnoException)?.code === 'ENOENT'

/** Shelf metadata never activates a workspace or creates/migrates a database. */
export async function readLibraryShelfMetadata(root: string): Promise<LibraryShelfSqliteMetadata> {
  const databasePath = join(root, '.webnovel', 'workspace.sqlite')
  let hasDatabase = false
  try {
    await projectExistingPath(root, databasePath)
    for (const suffix of ['-wal', '-shm']) {
      try { await projectExistingPath(root, databasePath + suffix) } catch (error) { if (!missing(error)) throw error }
    }
    hasDatabase = true
  } catch (error) { if (!missing(error)) throw error }
  if (hasDatabase) {
    const snapshot = await stableEventReadSnapshot(root)
    if (!snapshot) throw new Error('Shelf database changed while reading')
    let database: DatabaseSync | undefined
    try {
      database = new DatabaseSync(snapshot.path, { readOnly: true, allowExtension: false })
      const projects = database.prepare('SELECT * FROM projects LIMIT 2').all()
      if (projects.length !== 1) throw new Error('Ambiguous shelf authority')
      if (projects[0]!.storage_mode === 'sqlite') {
        const projectId = String(projects[0]!.id)
        const isFilesAuthority = projects[0]!.text_authority === 'files-v1'
        const row = database.prepare(`SELECT c.legacy_chapter_id, c.title, c.updated_at,
          (SELECT count(*) FROM chapters before WHERE before.project_id = c.project_id AND before.status <> 'archived' AND before.seq <= c.seq) AS position
          FROM chapters c WHERE c.project_id = ? AND c.status <> 'archived'
          ORDER BY c.updated_at DESC, c.seq DESC LIMIT 1`).get(projectId)
        const head = row && isFilesAuthority
          ? database.prepare("SELECT h.title FROM manuscript_file_heads h JOIN chapters c ON c.id = h.document_id WHERE c.project_id = ? AND c.legacy_chapter_id = ? AND h.kind = 'body'").get(projectId, Number(row.legacy_chapter_id)) : null
        const lastEditedChapter = row
          ? { id: Number(row.legacy_chapter_id), position: Number(row.position), title: String(head?.title ?? row.title).slice(0, 500), updatedAt: String(row.updated_at) }
          : null

        if (!isFilesAuthority) {
          const bodies = database
            .prepare(
              `SELECT v.content FROM chapters c
               LEFT JOIN body_versions v ON v.id = c.current_body_version_id
               WHERE c.project_id = ? AND c.status <> 'archived'`
            )
            .all(projectId)
          let wordCount = 0
          for (const item of bodies) {
            if (typeof item.content === 'string' && item.content.length > 0) {
              wordCount += measureManuscript(item.content).wordCount
            }
          }
          return {
            lastEditedChapter,
            authoritativeCounts: {
              chapterCount: bodies.length,
              wordCount
            }
          }
        }
        return { lastEditedChapter }
      }
      if (projects[0]!.storage_mode !== 'shadow') throw new Error('Unknown shelf authority')
    } finally { try { database?.close() } finally { snapshot.dispose() } }
  }
  let proseRoot: string
  try { proseRoot = await projectExistingPath(root, join(root, '正文')) }
  catch (error) { if (!missing(error)) throw error; return { lastEditedChapter: null } }
  const discovered: Array<{ fullPath: string; baseName: string }> = []
  const topEntries = await readdir(proseRoot, { withFileTypes: true })
  for (const entry of topEntries) {
    if (entry.isFile()) {
      discovered.push({ fullPath: join(proseRoot, entry.name), baseName: entry.name })
    } else if (entry.isDirectory()) {
      try {
        const subDir = await projectExistingPath(root, join(proseRoot, entry.name))
        const subEntries = await readdir(subDir, { withFileTypes: true })
        for (const sub of subEntries) {
          if (sub.isFile()) discovered.push({ fullPath: join(subDir, sub.name), baseName: sub.name })
        }
      } catch (error) {
        if (!missing(error)) throw error
      }
    }
  }
  const indexed = discovered.map(item => ({ ...item, chapter: parseChapterFileName(item.baseName) })).filter(item => item.chapter)
  const ids = [...new Set(indexed.map(item => item.chapter!.id))].sort((a, b) => a - b)
  let latest: LastEditedChapter = null
  for (let offset = 0; offset < indexed.length; offset += 24) {
    const batch = await Promise.all(indexed.slice(offset, offset + 24).map(async item => {
      const metadata = await stat(await projectExistingPath(root, item.fullPath))
      return metadata.isFile() ? { id: item.chapter!.id, position: ids.indexOf(item.chapter!.id) + 1, title: item.chapter!.title.slice(0, 500), updatedAt: metadata.mtime.toISOString() } : null
    }))
    for (const chapter of batch) if (chapter && (!latest || chapter.updatedAt > latest.updatedAt || (chapter.updatedAt === latest.updatedAt && chapter.position > latest.position))) latest = chapter
  }
  return { lastEditedChapter: latest }
}

export async function readLibraryLastEditedChapter(root: string): Promise<LastEditedChapter> {
  return (await readLibraryShelfMetadata(root)).lastEditedChapter
}
