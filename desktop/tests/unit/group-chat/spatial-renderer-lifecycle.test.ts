import test from 'node:test'
import assert from 'node:assert/strict'
import { createRenderer, defineComponent, h, nextTick, reactive, shallowRef } from 'vue'
import { useGroupDialogs } from '../../../src/renderer/features/group-chat/composables/use-group-dialogs'

const settle = async () => { await nextTick(); await new Promise(resolve => setImmediate(resolve)) }
function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(yes => { resolve = yes })
  return { promise, resolve }
}
function mount<T>(t: test.TestContext, setup: () => T) {
  const renderer = createRenderer<object, object>({
    createElement: () => ({}), createText: () => ({}), createComment: () => ({}),
    insert() {}, remove() {}, setText() {}, setElementText() {}, patchProp() {},
    parentNode: () => null, nextSibling: () => null
  })
  let state!: T
  const app = renderer.createApp(defineComponent({ setup() { state = setup(); return () => h('div') } }))
  app.mount({})
  let mounted = true
  const unmount = () => { if (mounted) { mounted = false; app.unmount() } }
  t.after(unmount)
  return { state, unmount }
}

// Native dialog and focus ports are faked; no browser, model endpoint, or book data.
function focusFixture() {
  let active: HTMLElement | null = null
  function element() {
    const node = {
      isConnected: true, hidden: false, inert: false, focuses: 0,
      closest: () => node.inert ? node : null,
      getClientRects: () => node.hidden ? [] : [{}],
      focus: () => { node.focuses++; active = node as unknown as HTMLElement }
    }
    return node
  }
  function dialog() {
    const field = element(), outer = element()
    let nativeTrigger: HTMLElement | null = null
    const node = {
      ...outer, open: false, shows: 0, closes: 0,
      contains: (target: unknown) => target === field || target === node,
      showModal() { assert.equal(node.open, false); nativeTrigger = active; node.open = true; node.shows++; field.focus() },
      close() { node.open = false; node.closes++; if (nativeTrigger && !nativeTrigger.inert) nativeTrigger.focus() },
      focus: () => { node.focuses++; active = node as unknown as HTMLElement }
    }
    return { node, field, ref: shallowRef(node as unknown as HTMLDialogElement) }
  }
  return { element, dialog, active: () => active }
}

test('hidden group never opens a top-layer modal; suspended member form and focus resume in the same scope', async t => {
  const dom = focusFixture(), settings = dom.dialog(), trigger = dom.element()
  const state = reactive({ visible: false, requested: true, scope: 'book-a/discussion-a' })
  trigger.focus()
  mount(t, () => useGroupDialogs({
    visible: () => state.visible, scope: () => state.scope,
    dialogs: [{ element: settings.ref, requested: () => state.requested }],
    invalidateBookDialogs() { state.requested = false }, blockedReason: () => '', onBlocked() {},
    saveDraft: async () => true, activeElement: dom.active
  }))
  await settle(); assert.equal(settings.node.shows, 0)
  state.visible = true; await settle()
  assert.equal(settings.node.open, true); assert.equal(settings.node.shows, 1)
  assert.equal(dom.active(), settings.field)
  state.visible = false
  assert.equal(settings.node.open, false); assert.equal(state.requested, true)
  assert.equal(trigger.focuses, 1, 'hiding must not steal focus back into a hidden page')
  state.visible = true; await settle()
  assert.equal(settings.node.shows, 2); assert.equal(dom.active(), settings.field)
  state.requested = false
  assert.equal(settings.node.open, false, 'close synchronously before v-if removes its ref')
  assert.equal(dom.active(), trigger)
})

test('scope change invalidates book-owned modal intent and cannot reopen after nextTick', async t => {
  const dom = focusFixture(), settings = dom.dialog(), trigger = dom.element()
  const state = reactive({ visible: true, requested: true, scope: 'book-a' })
  let invalidations = 0
  trigger.focus()
  mount(t, () => useGroupDialogs({
    visible: () => state.visible, scope: () => state.scope,
    dialogs: [{ element: settings.ref, requested: () => state.requested }],
    invalidateBookDialogs() { invalidations++; state.requested = false },
    blockedReason: () => '', onBlocked() {}, saveDraft: async () => true, activeElement: dom.active
  }))
  await settle(); assert.equal(settings.node.open, true)
  state.scope = 'book-b'
  assert.equal(settings.node.open, false); assert.equal(trigger.focuses, 1)
  await settle()
  assert.equal(invalidations, 1); assert.equal(settings.node.shows, 1)
  state.requested = true; state.scope = 'book-c'
  await settle()
  assert.equal(settings.node.shows, 1, 'scheduled open from old scope was cancelled')
})

test('switching to global model management suspends rather than discards a dirty member form', async t => {
  const dom = focusFixture(), member = dom.dialog(), models = dom.dialog()
  const state = reactive({ visible: true, models: false, member: true })
  const trigger = dom.element(); trigger.focus()
  mount(t, () => useGroupDialogs({
    visible: () => state.visible, scope: () => 'book-a',
    dialogs: [
      { element: models.ref, requested: () => state.models },
      { element: member.ref, requested: () => state.member && !state.models }
    ],
    invalidateBookDialogs() {}, blockedReason: () => '', onBlocked() {},
    saveDraft: async () => true, activeElement: dom.active
  }))
  await settle()
  state.models = true; await settle()
  assert.equal(member.node.open, false); assert.equal(models.node.open, true); assert.equal(state.member, true)
  state.models = false; await settle()
  assert.equal(models.node.open, false); assert.equal(member.node.open, true)
  assert.equal(dom.active(), member.field)
})

test('leave guard blocks dirty forms before persistence and honors save failure or a changed scope', async t => {
  const dom = focusFixture(), modal = dom.dialog()
  const state = reactive({ scope: 'a', reason: '请保存成员设置' })
  const messages: string[] = []
  let saves = 0, result = false, pending: ReturnType<typeof deferred<boolean>> | undefined
  const { state: lifecycle } = mount(t, () => useGroupDialogs({
    visible: () => true, scope: () => state.scope,
    dialogs: [{ element: modal.ref, requested: () => true }], invalidateBookDialogs() {},
    blockedReason: () => state.reason, onBlocked: reason => messages.push(reason),
    saveDraft: () => { saves++; return pending?.promise ?? Promise.resolve(result) }, activeElement: dom.active
  }))
  await settle()
  assert.equal(await lifecycle.prepareLeave(), false); assert.equal(saves, 0)
  assert.deepEqual(messages, ['请保存成员设置'])
  state.reason = ''; assert.equal(await lifecycle.prepareLeave(), false)
  result = true; assert.equal(await lifecycle.prepareLeave(), true)
  pending = deferred<boolean>()
  const editedWhileSaving = lifecycle.prepareLeave(); state.reason = '接口设置有新修改'; pending.resolve(true)
  assert.equal(await editedWhileSaving, false, 'new edits during draft persistence must still block leaving')
  state.reason = ''
  pending = deferred<boolean>()
  const leaving = lifecycle.prepareLeave(); state.scope = 'b'; pending.resolve(true)
  assert.equal(await leaving, false, 'old draft acknowledgement cannot approve leaving a new scope')
})

test('unmount closes native top layer and invalidates pending leave without refocusing the removed page', async t => {
  const dom = focusFixture(), modal = dom.dialog(), trigger = dom.element(), saving = deferred<boolean>()
  trigger.focus()
  const { state: lifecycle, unmount } = mount(t, () => useGroupDialogs({
    visible: () => true, scope: () => 'a', dialogs: [{ element: modal.ref, requested: () => true }],
    invalidateBookDialogs() {}, blockedReason: () => '', onBlocked() {},
    saveDraft: () => saving.promise, activeElement: dom.active
  }))
  await settle(); const leaving = lifecycle.prepareLeave(); unmount(); saving.resolve(true)
  assert.equal(modal.node.open, false); assert.equal(trigger.focuses, 1)
  assert.equal(await leaving, false)
})
