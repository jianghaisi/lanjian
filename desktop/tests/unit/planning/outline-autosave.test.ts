import assert from 'node:assert/strict'
import test from 'node:test'
import { randomUUID } from 'node:crypto'
// @ts-expect-error Plain JS module is exercised through its public callbacks.
import { createOutlineAutosave } from '../../../src/renderer/features/planning/composables/create-outline-autosave.js'

const draft = (content: string) => ({ owner: 'book::total', key: 'total', mode: 'total', title: '总纲', content,
  baseline: 'old', value: JSON.stringify(['总纲', content]) })

test('outline autosave stages a durable draft and merges typing without creating a version until finalize', async () => {
  let current = draft('one')
  let checkpoint: any
  let stages = 0
  let versions = 0
  const errors: string[] = []
  const lane = createOutlineAutosave({
    api: {
      stageAutosave: async (input: any) => {
        stages += 1
        checkpoint = { id: checkpoint?.id || randomUUID(), legacyKey: 'total', baseVersionId: input.baseVersionId,
          title: input.title, content: input.content, status: 'staged', windowEndsAt: new Date(Date.now() + 60_000).toISOString() }
        return { checkpoint }
      },
      finalizeAutosave: async () => { versions += 1; return { checkpoint: { ...checkpoint, status: 'finalized' }, outline: { content: checkpoint.content } } }
    },
    read: () => current, loadBase: async () => ({ content: 'old', currentVersionId: randomUUID() }),
    manual: async () => assert.fail('formal outline should stage'), finalized: () => {},
    error: (value: string) => errors.push(value), delay: () => 10, mergeWindow: () => 60_000
  })
  try {
    lane.changed(current)
    await new Promise(resolve => setTimeout(resolve, 40))
    assert.equal(stages, 1)
    assert.equal(versions, 0)
    current = draft('two')
    lane.changed(current)
    await new Promise(resolve => setTimeout(resolve, 40))
    assert.equal(stages, 2)
    assert.equal(checkpoint.content, 'two')
    assert.equal(versions, 0)
    assert.equal(await lane.flush(current), true)
    assert.equal(versions, 1)
    assert.deepEqual(errors, [])
  } finally { lane.reset() }
})

test('stale outline response cannot stage another document; failed stage remains available to retry', async () => {
  let current: ReturnType<typeof draft> | null = draft('one')
  let attempts = 0
  const errors: string[] = []
  const lane = createOutlineAutosave({
    api: { stageAutosave: async () => { attempts += 1; throw new Error('storage unavailable') } },
    read: () => current, loadBase: async () => ({ currentVersionId: randomUUID() }),
    manual: async () => {}, finalized: () => {}, error: (value: string) => errors.push(value),
    delay: () => 10, mergeWindow: () => 60_000
  })
  try {
    lane.changed(current)
    await new Promise(resolve => setTimeout(resolve, 40))
    assert.equal(attempts, 1)
    assert.equal(errors.length, 1)
    current = null
    lane.changed(draft('new'))
    await new Promise(resolve => setTimeout(resolve, 40))
    assert.equal(attempts, 1)
  } finally { lane.reset() }
})
