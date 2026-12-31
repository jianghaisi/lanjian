import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { unwrapValidatedIpcResponse } from '../../../src/contracts/core/ipc-response'
import { ProjectService } from '../../../src/main/modules/library/application/project-service'
import { WorkspaceService } from '../../../src/main/modules/library/application/workspace-service'
import { SettingsStore } from '../../../src/main/platform/settings/settings-store'
import type { OutlinePlanningStatus } from '../../../src/contracts/index'

test('long books keep every chapter in the readiness gate without exceeding workflow response limits', async t => {
  const parent = await mkdtemp(join(tmpdir(), 'lanjian-long-workflow-'))
  t.after(() => rm(parent, { recursive: true, force: true }))
  const settings = new SettingsStore(join(parent, 'settings'), {
    available: () => false, encrypt: () => '', decrypt: () => ''
  })
  const projects = new ProjectService(settings)
  await projects.create({ parentPath: parent, name: '长篇章节缺口隔离测试' })
  const seen: number[][] = []
  const planning = {
    status: async (chapterId?: number) => ({
      chapter: chapterId ? { chapterId, hasContent: false, stale: false, review: { status: 'missing' } } : undefined
    } as OutlinePlanningStatus),
    chapterStatuses: async (ids: number[]) => {
      seen.push(ids)
      return ids.map(chapterId => ({ chapterId, hasContent: false, stale: false, review: { status: 'missing' } }))
    }
  }
  const workspace = new WorkspaceService(projects, planning as ConstructorParameters<typeof WorkspaceService>[1])
  Object.assign(workspace, {
    bookProfile: async () => ({ genre: '悬疑', subgenre: '', coreIdea: '隔离测试', plannedVolumes: 8,
      chaptersPerVolume: 50, targetWordsPerChapter: 3000 }),
    foundation: async () => ({ creationPath: 'materials', worldView: '', useRealms: false, useSystem: false }),
    realms: async () => ({ levels: [] }),
    systemTemplate: async () => ({ template: '' }),
    effectiveTimeline: async () => ({ mode: 'compatibility', approvedRevision: null, approved: [], direct: [] }),
    materialSources: async () => [],
    approvedIdeas: async () => [],
    formalStoryEntities: async () => ({ entities: [], relations: [], unnamedCharacters: 0 })
  })
  const workflow = await workspace.workflowStatus()
  assert.equal(seen.length, 1)
  assert.equal(seen[0].length, 400)
  assert.equal(workflow.readyForProse, false)
  assert.match(workflow.steps.find(step => step.id === 'chapterPlan')!.detail, /400 章/)
  assert.ok(workflow.missingForProse.some(item => item.includes('另有 388 章')))
  assert.ok(workflow.steps.find(step => step.id === 'chapterPlan')!.missing.length <= 100)
  assert.deepEqual(unwrapValidatedIpcResponse('workspace:get-workflow-status', { ok: true, value: workflow }), workflow)
  const foundation = await workspace.foundationStatus()
  assert.ok(foundation.missing.length <= 100)
})

