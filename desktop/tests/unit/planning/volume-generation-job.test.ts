import assert from 'node:assert/strict'
import test from 'node:test'
import { VolumeGenerationJobService } from '../../../src/main/modules/planning/application/volume-generation-job-service'
import { decodeVolumeGenerationArgs } from '../../../src/contracts/planning/ipc'
import type { PlanningDraftService } from '../../../src/main/modules/planning/application/planning-draft-service'
import type { PlanningPackageService } from '../../../src/main/modules/planning/application/planning-package-service'
import type { PlanningVolumeProposal } from '../../../src/contracts/planning/types'

const source = (order: number) => ({ order, title: `第${order}卷`, goal: '目标', summary: '事件', ending: '结尾', storyContent: '旧候选' })
const pending = (order: number): PlanningVolumeProposal => { const { storyContent: _content, ...volume } = source(order); return { ...volume, outlinePending: true } }
const written = (text: string) => `简要说明：事件\n\n卷纲正文：${text}\n`
const setup = (initial = ['', written('已保存的正式卷纲'), '']) => {
  const contents = [...initial], calls: number[] = [], saved: number[] = [], rewrites: Array<string | null> = []
  const proposal = { id: 'proposal', workItemId: 'book', volumes: [pending(1), pending(2), pending(3)] as PlanningVolumeProposal[], totalOutline: { content: '总纲' } }
  let generate: (order: number, signal?: AbortSignal) => Promise<ReturnType<typeof source>> = async order => { calls.push(order); return { ...source(order), storyContent: '新候选' } }
  const drafts = {
    generateVolume: (_proposal: unknown, order: number, signal?: AbortSignal, _materialIds?: string[] | null, previousOutline?: string | null) => {
      rewrites.push(previousOutline ?? null)
      return generate(order, signal)
    }
  } as unknown as PlanningDraftService
  const packages = {
    get: async () => proposal,
    storeGeneratedVolume: async (_id: string, order: number, previous: PlanningVolumeProposal, next: PlanningVolumeProposal) => {
      assert.deepEqual(previous, proposal.volumes[order - 1])
      proposal.volumes[order - 1] = next
      saved.push(order)
      return proposal
    },
    writeGeneratedVolumeOutline: async () => {}
  } as unknown as PlanningPackageService
  const jobs = new VolumeGenerationJobService(packages, drafts, async () => 'book', async order => ({ content: contents[order - 1] }), async () => 3)
  const wait = async (id: string) => {
    for (let i = 0; i < 100; i++) {
      const job = await jobs.status(id)
      if (job.status !== 'running') return job
      await new Promise(resolve => setTimeout(resolve, 2))
    }
    throw new Error('timed out')
  }
  return { jobs, wait, contents, calls, saved, rewrites, proposal, setGenerate: (fn: typeof generate) => { generate = fn } }
}

test('skip mode keeps author-written outlines and only fills blank volumes', async () => {
  const { jobs, wait, calls, saved } = setup()
  const done = await wait((await jobs.start('proposal', [1, 2, 3], 'skip')).id)
  assert.equal(done.status, 'completed')
  assert.deepEqual(done.skipped, [2])
  assert.deepEqual(done.completed, [1, 3])
  assert.deepEqual(calls, [1, 3])
  assert.deepEqual(saved, [1, 3])
})

test('skip mode rechecks formal content after the model call and never stores a newly nonempty volume', async () => {
  const { jobs, wait, contents, saved, setGenerate } = setup(['', '', ''])
  setGenerate(async order => { contents[order - 1] = written('another editor wrote an outline'); return source(order) })
  const done = await wait((await jobs.start('proposal', [1], 'skip')).id)
  assert.deepEqual(done.skipped, [1]); assert.deepEqual(saved, [])
})

test('overwrite mode regenerates volumes that already contain outline text', async () => {
  const { jobs, wait, calls, saved, rewrites } = setup()
  const done = await wait((await jobs.start('proposal', [2], 'overwrite')).id)
  assert.deepEqual(done.skipped, [])
  assert.deepEqual(done.completed, [2])
  assert.deepEqual(calls, [2])
  assert.deepEqual(saved, [2])
  // 覆盖模式不把原文当作改写依据。
  assert.deepEqual(rewrites, [null])
})

test('rewrite mode passes the existing outline text as the basis for improvement', async () => {
  const { jobs, wait, saved, rewrites } = setup()
  const done = await wait((await jobs.start('proposal', [2], 'rewrite')).id)
  assert.deepEqual(done.completed, [2])
  assert.deepEqual(saved, [2])
  assert.deepEqual(rewrites, ['已保存的正式卷纲'])
})

test('an adopted volume with empty outline text can still generate', async () => {
  // 卷名已采用为正式分卷（没有 outlinePending），但正文为空时仍应允许生成。
  const { jobs, wait, proposal, saved } = setup([written(''), '', ''])
  proposal.volumes[0] = source(1)
  delete (proposal.volumes[0] as { storyContent?: string }).storyContent
  const done = await wait((await jobs.start('proposal', [1], 'skip')).id)
  assert.deepEqual(done.skipped, [])
  assert.deepEqual(saved, [1])
})

test('overwrite mode supports several volumes at once and stays sequential', async () => {
  const { jobs, wait, saved } = setup()
  const done = await wait((await jobs.start('proposal', [1, 2], 'overwrite')).id)
  assert.deepEqual(done.completed, [1, 2])
  assert.deepEqual(saved, [1, 2])
})

test('cancellation prevents further candidate writes', async () => {
  const { jobs, wait, saved, setGenerate } = setup()
  let release!: () => void
  setGenerate(async order => { await new Promise<void>(resolve => { release = resolve }); return source(order) })
  const started = await jobs.start('proposal', [2], 'overwrite')
  await jobs.cancel(started.id)
  release()
  assert.equal((await wait(started.id)).status, 'cancelled')
  assert.deepEqual(saved, [])
})

test('IPC validates duplicated, out-of-range and unknown modes', () => {
  assert.deepEqual(decodeVolumeGenerationArgs([{ proposalId: 'proposal', orders: [1, 100], mode: 'skip' }]), ['proposal', [1, 100], 'skip', null])
  assert.deepEqual(decodeVolumeGenerationArgs([{ proposalId: 'proposal', orders: [1], mode: 'rewrite' }]), ['proposal', [1], 'rewrite', null])
  for (const orders of [[0], [101], [1, 1], []]) assert.throws(() => decodeVolumeGenerationArgs([{ proposalId: 'proposal', orders, mode: 'skip' }]))
  assert.throws(() => decodeVolumeGenerationArgs([{ proposalId: 'proposal', orders: [1] }]))
  assert.throws(() => decodeVolumeGenerationArgs([{ proposalId: 'proposal', orders: [1], mode: 'replace-all' }]))
})
