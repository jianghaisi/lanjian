import assert from 'node:assert/strict'
import test from 'node:test'
import { ref } from 'vue'
import { WorkspaceRequestGuard } from '../../../src/contracts/library/workspace-request-guard'
const { createAppNavigationActions } = await import(new URL('../../../src/renderer/app/composables/create-navigation-actions.js', import.meta.url).href)

test('returning home preserves outline, model, map and manuscript leave protections', async () => {
  for (const refusal of ['outline','model','map','manuscript',null]) {
    const ports = {
      active: ref(refusal === 'manuscript' ? 'desk' : 'outline'),
      current: ref({ id: 'book-1', path: 'C:/books/book-1' }), workspaceRequests: new WorkspaceRequestGuard(),
      prepareOutlineLeave: async () => refusal !== 'outline', modelSettingsDirty: ref(refusal === 'model'),
      notice() {}, worldMapWorkspace: { canLeave: () => refusal !== 'map' },
      flushPlannedChapterSave: async () => true, flushChapterSaveSafely: async () => refusal !== 'manuscript',
      editorFocusMode: ref(false), invalidateOutlineRead() {}
    }
    const old = ports.active.value
    const actions = createAppNavigationActions(ports)
    await actions.selectWorkspaceLeaf('book-home')
    assert.equal(ports.active.value, refusal ? old : 'book-home')
  }
})

test('leaf navigation awaits deferred owners and propagates refusal or error', async () => {
  let finish!: (result: boolean) => void
  let reject!: (reason: Error) => void
  const ports = { openTotalOutline: () => new Promise<boolean>(resolve => { finish = resolve }),
    outlinePlanning: ref({ volumes: [{ volume: 1 }] }), selectedVolume: ref(1),
    openVolumeOutline: () => new Promise<boolean>((_, fail) => { reject = fail }) }
  const actions = createAppNavigationActions(ports)
  const first = actions.selectWorkspaceLeaf('total-outline')
  const second = actions.selectWorkspaceLeaf('volume-outline')
  finish(false)
  assert.equal(await first, false)
  reject(new Error('read failed'))
  await assert.rejects(second, /read failed/)
  assert.equal(await actions.selectWorkspaceLeaf('unknown-leaf'), undefined)
})

test('an open group finishes leaving before the outline owner runs', async () => {
  const order: string[] = []
  const ports = {
    groupWorkspace: { open: ref(true), leaveAfter: async (operation: () => unknown) => { order.push('leave'); return operation() } },
    openTotalOutline: async () => { order.push('open'); return true }
  }
  const actions = createAppNavigationActions(ports)
  assert.equal(await actions.selectWorkspaceLeaf('total-outline'), true)
  assert.deepEqual(order, ['leave', 'open'])
})
