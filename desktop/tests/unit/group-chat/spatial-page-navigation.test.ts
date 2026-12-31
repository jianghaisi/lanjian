import assert from 'node:assert/strict'
import test from 'node:test'
import { effectScope, ref } from 'vue'
import { useGroupPageNavigation } from '../../../src/renderer/app/composables/use-group-page-navigation'
import { useInspirationNavigation } from '../../../src/renderer/app/composables/use-inspiration-navigation'

const deferred = <T>() => { let resolve!: (value: T) => void; const promise = new Promise<T>(done => { resolve = done }); return { promise, resolve } }
function setup() {
  const scope = effectScope(), book = ref<string | null>('id-a:path-a')
  let groupAllowed = true, workspaceAllowed = true, busy = false
  let groupGuard = async () => groupAllowed, workspaceGuard = async () => workspaceAllowed
  const state = scope.run(() => {
    const overlay = useInspirationNavigation({ bookKey: () => book.value, blocked: () => busy, prepare: () => group.prepareOverlay() })
    const group = useGroupPageNavigation({ bookKey: () => book.value, blocked: () => busy, prepareGroup: () => groupGuard(), prepareWorkspace: () => workspaceGuard(), invalidateOverlay: overlay.invalidate, closeOverlay: overlay.close })
    const navigate = (action: () => Promise<boolean>) => group.navigate(() => overlay.navigate(action, Boolean), Boolean)
    const showOverlay = () => { group.invalidate(); return overlay.show() }
    return { group, overlay, navigate, showOverlay }
  })!
  return { ...state, book, stop: () => scope.stop(), refuseGroup: () => { groupAllowed = false }, refuseWorkspace: () => { workspaceAllowed = false }, block: () => { busy = true }, groupGuard: (guard: () => Promise<boolean>) => { groupGuard = guard }, workspaceGuard: (guard: () => Promise<boolean>) => { workspaceGuard = guard } }
}

test('discussion requires a real book and the existing workspace leave guard', async () => {
  const s = setup()
  try {
    s.refuseWorkspace(); assert.equal(await s.group.show(), false)
    s.book.value = null; assert.equal(await s.group.show(), false)
    assert.equal(s.group.selected.value, false)
  } finally { s.stop() }
})

test('inspiration returns to discussion only while physical book scope is unchanged', async () => {
  const s = setup()
  try {
    await s.group.show(); await s.showOverlay()
    assert.equal(s.group.selected.value, true); assert.equal(s.overlay.visible.value, true)
    s.overlay.close(); assert.equal(s.group.selected.value, true)
    await s.showOverlay(); s.book.value = 'id-a:path-clone'; s.overlay.close()
    assert.equal(s.group.selected.value, false)
  } finally { s.stop() }
})

test('dirty group blocks both navigation and inspiration before original work can execute', async () => {
  const s = setup(); let calls = 0
  try {
    await s.group.show(); s.refuseGroup()
    assert.equal(await s.navigate(async () => { calls++; return true }), false)
    assert.equal(await s.showOverlay(), false)
    assert.equal(calls, 0); assert.equal(s.group.selected.value, true)
  } finally { s.stop() }
})

test('a refused original domain guard preserves discussion and an open library', async () => {
  const s = setup()
  try {
    await s.group.show(); await s.showOverlay()
    assert.equal(await s.navigate(async () => false), false)
    assert.equal(s.overlay.visible.value, true); assert.equal(s.group.selected.value, true)
    assert.equal(await s.navigate(async () => true), true)
    assert.equal(s.overlay.visible.value, false); assert.equal(s.group.selected.value, false)
  } finally { s.stop() }
})

test('a newer inspiration intent survives completion of an older workspace navigation', async () => {
  const s = setup(), wait = deferred<boolean>()
  try {
    await s.group.show()
    const leaving = s.navigate(() => wait.promise)
    await Promise.resolve(); await Promise.resolve(); await Promise.resolve()
    await s.showOverlay(); wait.resolve(true); await leaving
    assert.equal(s.overlay.visible.value, true); assert.equal(s.group.selected.value, true)
  } finally { s.stop() }
})

test('book changes or newer intents invalidate pending discussion opens and group draft saves', async () => {
  for (const change of ['book', 'overlay'] as const) {
    const s = setup(), wait = deferred<boolean>()
    try {
      s.workspaceGuard(() => wait.promise); const opening = s.group.show()
      if (change === 'book') s.book.value = 'id-b:path-b'
      else { s.group.invalidate(); s.overlay.invalidate() }
      wait.resolve(true); assert.equal(await opening, false); assert.equal(s.group.selected.value, false)
      s.workspaceGuard(async () => true); await s.group.show()
      const save = deferred<boolean>(); s.groupGuard(() => save.promise); let executed = false
      const leaving = s.navigate(async () => { executed = true; return true })
      s.book.value = 'id-c:path-c'; save.resolve(true); await leaving
      assert.equal(executed, false); assert.equal(s.group.selected.value, false)
    } finally { s.stop() }
  }
})

test('a pending library open cannot overtake a newer rejected navigation', async () => {
  const s = setup(), wait = deferred<boolean>()
  try {
    s.workspaceGuard(() => wait.promise)
    const opening = s.showOverlay()
    assert.equal(await s.navigate(async () => false), false)
    wait.resolve(true); assert.equal(await opening, false); assert.equal(s.overlay.visible.value, false)
  } finally { s.stop() }
})
