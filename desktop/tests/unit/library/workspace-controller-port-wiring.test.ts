import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { NewFileProjectStorage } from '../../../src/main/modules/library/application/new-file-project-storage'
import { ProjectService } from '../../../src/main/modules/library/application/project-service'
import { stableEventReadSnapshot } from '../../../src/main/modules/timeline/adapters/event-read-snapshot'
import { SettingsStore } from '../../../src/main/platform/settings/settings-store'
import { SqliteWorkspaceDatabaseFactory } from '../../../src/main/platform/storage/workspace-database'

function extractFactoryBlock(controllerSource: string, callName: string): string {
  const start = controllerSource.indexOf(`${callName}({`)
  assert.ok(start >= 0, `${callName}({ must exist in use-workspace-controller.js`)
  let depth = 0
  for (let i = start; i < controllerSource.length; i++) {
    const ch = controllerSource[i]
    if (ch === '{') depth += 1
    else if (ch === '}') {
      depth -= 1
      if (depth === 0) return controllerSource.slice(start, i + 1)
    }
  }
  throw new Error(`Unclosed ${callName} block`)
}

test('use-workspace-controller supplies every port read or assigned by createLibraryProjectsActions and createLibraryWorkspaceLoadingActions', async () => {
  const rendererRoot = resolve(import.meta.dirname, '../../../src/renderer')
  const controllerSource = await readFile(join(rendererRoot, 'app/use-workspace-controller.js'), 'utf8')

  const specs = [
    {
      file: join(rendererRoot, 'features/library/composables/create-projects-actions.js'),
      callName: 'createLibraryProjectsActions'
    },
    {
      file: join(rendererRoot, 'features/library/composables/create-workspace-loading-actions.js'),
      callName: 'createLibraryWorkspaceLoadingActions'
    }
  ]

  for (const spec of specs) {
    const composableSource = await readFile(spec.file, 'utf8')
    const block = extractFactoryBlock(controllerSource, spec.callName)
    const usedProps = [...new Set([...composableSource.matchAll(/ports\.([A-Za-z0-9_]+)/g)].map((m) => m[1]!))]
    const assignedProps = [
      ...new Set([...composableSource.matchAll(/ports\.([A-Za-z0-9_]+)\s*(?:=|\+=|-=)/g)].map((m) => m[1]!))
    ]

    const missingGetters = usedProps.filter(
      (prop) => !new RegExp(`(?:get\\s+${prop}\\b|\\b${prop}\\s*[(:])`).test(block)
    )
    const missingSetters = assignedProps.filter((prop) => !new RegExp(`set\\s+${prop}\\b`).test(block))

    assert.deepEqual(
      missingGetters,
      [],
      `${spec.callName} missing port getters in use-workspace-controller.js: ${missingGetters.join(', ')}`
    )
    assert.deepEqual(
      missingSetters,
      [],
      `${spec.callName} missing port setters in use-workspace-controller.js: ${missingSetters.join(', ')}`
    )
  }
})

test('concurrent read-only WAL snapshots across >10 books never trigger Windows sqlite-shm delete-pending open errors', async () => {
  const root = await mkdtemp(join(tmpdir(), 'lanjian-wal-snap-'))
  const databases = new SqliteWorkspaceDatabaseFactory()
  const codec = {
    available: () => true,
    encrypt: (v: string) => Buffer.from(v).toString('base64'),
    decrypt: (v: string) => Buffer.from(v, 'base64').toString()
  }
  try {
    const storage = new NewFileProjectStorage(databases)
    const settings = new SettingsStore(join(root, 'ud'), codec)
    const projects = new ProjectService(settings, undefined, undefined, (p) => storage.initialize(p))
    const paths: string[] = []
    for (let i = 1; i <= 12; i++) {
      const created = await projects.create({ parentPath: root, name: `并发测试书_${i}`, genre: '玄幻' })
      paths.push(created.project.path)
    }

    // Hammer concurrent list() + overlapping readOnly DatabaseSync opens/closes on the same book
    await Promise.all([
      projects.list(),
      ...Array.from({ length: 16 }, async (_, idx) => {
        const target = paths[idx % paths.length]!
        const snap = await stableEventReadSnapshot(target)
        assert.ok(snap)
        try {
          const db = new DatabaseSync(snap.path, { readOnly: true, allowExtension: false })
          try {
            db.exec('PRAGMA query_only = ON;')
            const v = db.prepare('PRAGMA user_version').get()
            assert.ok(v)
          } finally {
            db.close()
          }
        } finally {
          snap.dispose()
        }
      })
    ])
  } finally {
    await rm(root, { recursive: true, force: true }).catch(() => {})
  }
})
