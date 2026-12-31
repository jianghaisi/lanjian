import assert from 'node:assert/strict'
import test from 'node:test'
// @ts-expect-error Renderer composition module has no declaration emit.
import { createEventAutosave, canAutosaveEventRows } from '../../../src/renderer/features/timeline/composables/create-event-autosave.js'

const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

test('debounces edits, gates incomplete drafts and scopes pending saves to the book', async () => {
  let book = 'a', valid = false, count = 0
  const errors: string[] = []
  const queue = createEventAutosave({ identity: () => book, eligible: () => valid, save: async () => { count++; return true }, onError: (error: string) => errors.push(error), delay: 15 })
  queue.changed(); await pause(25); assert.equal(count, 0)
  valid = true
  queue.changed(); queue.changed(); await pause(30); assert.equal(count, 1)
  queue.changed(); book = 'b'; await pause(30); assert.equal(count, 1)
  queue.changed(); queue.dispose(); await pause(30); assert.equal(count, 1)
  assert.ok(errors.every(error => !error))
})

test('edits during an in-flight save persist in a second pass; failures never spin', async () => {
  let release!: (result: boolean) => void
  let calls = 0
  const errors: string[] = []
  const queue = createEventAutosave({ identity: () => 'a', eligible: () => true,
    save: () => { calls++; return calls === 1 ? new Promise<boolean>(resolve => { release = resolve }) : Promise.resolve(false) },
    onError: (error: string) => errors.push(error), delay: 15 })
  queue.changed(); await pause(25)
  assert.equal(calls, 1)
  queue.changed(); release(true)
  await pause(35)
  assert.equal(calls, 2)
  assert.match(errors.at(-1)!, /自动保存失败/)
  await pause(40); assert.equal(calls, 2)
  queue.dispose()
})

test('complete author-created unified events autosave; incomplete rows and separate candidates do not', () => {
  const toContent = (row: any) => row
  const newRow = { id: 'manual-new', _new: true, time: '今日', characters: ['甲'], location: '城门', event: '抵达' }
  assert.equal(canAutosaveEventRows([newRow], 'manual-new', true, true, toContent), true)
  assert.equal(canAutosaveEventRows([{ ...newRow, event: '' }], 'manual-new', true, true, toContent), false)
  assert.equal(canAutosaveEventRows([newRow], 'unselected-candidate', true, true, toContent), false)
  assert.equal(canAutosaveEventRows([newRow], 'manual-new', true, false, toContent), false)
})
