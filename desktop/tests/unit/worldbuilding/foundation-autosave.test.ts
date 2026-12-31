import assert from 'node:assert/strict'
import test from 'node:test'
import { effectScope, nextTick, ref } from 'vue'
import * as Vue from 'vue'
import { useFoundationAutosave } from '../../../src/renderer/features/worldbuilding/composables/use-foundation-autosave.js'
// @ts-expect-error Renderer helper is JavaScript and has no declaration emit.
import { createWorldbuildingFoundationActions } from '../../../src/renderer/features/worldbuilding/composables/create-foundation-actions.js'
import { readFile } from 'node:fs/promises'
import { parse, compileScript } from '@vue/compiler-sfc'
import { transformWithEsbuild } from 'vite'

function fixture(save: (...args: any[]) => Promise<void>) {
  const current = ref({ path: 'book-a' })
  const active = ref('world')
  const foundation = ref({ worldView: '', useRealms: false, useSystem: false, characters: [] as Array<{ id: string, name: string, introduction: string }> })
  const realms = ref([])
  const powerSystem = ref({ overview: '' })
  const cheatSystem = ref({ overview: '' })
  const systemTemplate = ref('')
  const errors: string[] = []
  const scope = effectScope()
  const actions = scope.run(() => useFoundationAutosave({ current, active, foundation, realms, powerSystem, cheatSystem, systemTemplate, save, notice: (message: string) => errors.push(message) }))!
  return { current, active, foundation, realms, powerSystem, cheatSystem, systemTemplate, errors, actions, stop: () => scope.stop() }
}

test('definition-style autosave uses a snapshot, not later text, and follows up a write in flight', async () => {
  let release!: () => void
  const first = new Promise<void>(resolve => { release = resolve })
  const writes: string[] = []
  const view = fixture(async (_, payload) => {
    writes.push(payload.foundation.worldView)
    if (writes.length === 1) await first
  })
  try {
    view.foundation.value.worldView = 'first'
    const saving = view.actions.flush()
    view.foundation.value.worldView = 'second'
    release()
    await saving
    await new Promise(resolve => setTimeout(resolve, 750))
    assert.deepEqual(writes, ['first', 'second'])
  } finally { view.stop() }
})

test('switching foundation pages flushes the previous page without writing to a different book', async () => {
  const writes: Array<[string, string, string]> = []
  const view = fixture(async (type, payload, scope) => { writes.push([type, payload.foundation.worldView, scope]) })
  try {
    view.foundation.value.worldView = 'kept'
    view.active.value = 'realms'
    await nextTick()
    assert.deepEqual(writes, [['world', 'kept', 'book-a::world']])
  } finally { view.stop() }
})

test('a failed save after switching pages keeps the old page dirty and reports the failure', async () => {
  let rejectWrite!: (error: Error) => void
  const firstWrite = new Promise<void>((_, reject) => { rejectWrite = reject })
  const attempts: string[] = []
  const view = fixture(async (type, payload) => {
    attempts.push(`${type}:${payload.foundation.worldView}`)
    if (attempts.length === 1) await firstWrite
  })
  try {
    view.foundation.value.worldView = 'unsaved'
    const saving = view.actions.flush()
    view.active.value = 'realms'
    rejectWrite(new Error('disk offline'))
    await saving
    assert.deepEqual(view.errors, ['disk offline'])
    view.active.value = 'world'
    assert.equal(await view.actions.flush(true), true)
    assert.deepEqual(attempts, ['world:unsaved', 'world:unsaved'])
  } finally { view.stop() }
})

test('immediate save retries a failed unchanged draft once without an automatic retry loop', async () => {
  let calls = 0
  const view = fixture(async () => { if (++calls === 1) throw new Error('temporarily offline') })
  try {
    view.foundation.value.worldView = 'one draft'
    assert.equal(await view.actions.flush(), false)
    assert.equal(calls, 1)
    assert.equal(await view.actions.flush(true), true)
    assert.equal(calls, 2)
  } finally { view.stop() }
})

test('character changes wait for explicit save instead of entering the definition autosave queue', async () => {
  const writes: string[] = []
  const view = fixture(async (type) => { writes.push(type) })
  try {
    view.active.value = 'characters'
    const { addCharacter } = createWorldbuildingFoundationActions({ foundation: view.foundation })
    assert.equal(addCharacter('', '简介'), null)
    const id = addCharacter('  楚小菲  ', '人物简介')
    assert.equal(view.foundation.value.characters[0].id, id)
    assert.equal(view.foundation.value.characters[0].name, '楚小菲')
    assert.equal(await view.actions.flush(), true)
    view.active.value = 'world'
    await nextTick()
    assert.deepEqual(writes, [])
  } finally { view.stop() }
})

type Setup = {
  addNewCharacter: () => Promise<void>
  saveNewCharacter: () => Promise<void>
  creatingCharacter: boolean
  characterDraft: { name: string, introduction: string }
  selectCharacter: (id: string) => void
  requestCharacterDeletion: () => void
  cancelCharacterDeletion: () => void
  confirmCharacterDeletion: () => Promise<void>
  deleteTarget: { id: string, name: string } | null
}

async function mountCharacterWorkbench() {
  const source = await readFile(new URL('../../../src/renderer/features/worldbuilding/components/CharacterWorkbench.vue', import.meta.url), 'utf8')
  let code = compileScript(parse(source).descriptor, { id: 'character-workbench-test' }).content
  code = code.replace(/import\s*\{([^}]+)\}\s*from\s*['"]vue['"];?/g, (_, names: string) => `const { ${names.replace(/\s+as\s+/g, ': ')} } = Vue;`)
    .replace(/import StudioIcon[^\n]+/, 'const StudioIcon = { render: () => null };')
    .replace(/import ArchivePageHeader[^\n]+/, 'const ArchivePageHeader = { render: () => null };')
    .replace(/import UiButton[^\n]+/, 'const UiButton = { inheritAttrs: false, props: ["variant", "size", "type", "disabled"], setup: (props: any, { attrs, slots }: any) => () => Vue.h("button", { ...attrs, disabled: props.disabled }, slots.default?.()) };')
    .replace(/import DeleteConfirmDialog[^\n]+/, 'const DeleteConfirmDialog = { render: () => null };')
    .replace(/import CatalogEntryActions[^\n]+/, 'const CatalogEntryActions = { render: () => null };')
  const compiled = await transformWithEsbuild(code, 'character-workbench-test.ts', { loader: 'ts' })
  const component = new Function('Vue', compiled.code.replace('export default', 'return'))(Vue)
  component.render = () => Vue.h('div')
  return component
}

test('the create form submits the draft only after a name is entered', async () => {
  const source = await mountCharacterWorkbench()
  const props = Vue.reactive({ characters: [], busy: false, saveLabel: '', drafting: false })
  const added: Array<{ characters: Array<{ id: string, name: string, introduction: string }> }> = []
  const renderer = Vue.createRenderer({
    createElement: () => ({}), createText: () => ({}), createComment: () => ({}),
    insert() {}, remove() {}, patchProp() {}, setElementText() {}, setText() {},
    parentNode: () => null, nextSibling: () => null
  })
  const app = renderer.createApp({ render: () => Vue.h(source, {
    ...props,
    generateCharacters: () => {}, saveCharacter: async (input: { characters: Array<{ id: string, name: string, introduction: string }> }) => { added.push(input); return input }
  }) })
  const wrapper = app.mount({})
  const state = (wrapper.$.subTree.component! as Vue.ComponentInternalInstance & { setupState: Setup }).setupState
  try {
    await state.addNewCharacter()
    assert.equal(state.creatingCharacter, true)
    await Vue.nextTick()
    state.characterDraft.name = '楚小菲'
    state.characterDraft.introduction = '人物简介'
    await state.saveNewCharacter()
    assert.deepEqual(added.map((input) => input.characters.map((item) => [item.name, item.introduction])), [[['楚小菲', '人物简介']]])
    assert.equal(state.creatingCharacter, false)
  } finally { app.unmount() }
})

test('deleting a character requires confirmation and cancellation keeps the character', async () => {
  const source = await mountCharacterWorkbench()
  const characters = [{ id: 'first', name: '楚小菲', introduction: '人物简介' }]
  const saved: Array<{ characters: Array<{ id: string }> }> = []
  const messages: string[] = []
  const renderer = Vue.createRenderer({
    createElement: () => ({}), createText: () => ({}), createComment: () => ({}),
    insert() {}, remove() {}, patchProp() {}, setElementText() {}, setText() {},
    parentNode: () => null, nextSibling: () => null
  })
  const app = renderer.createApp({ render: () => Vue.h(source, {
    characters, generateCharacters: () => {},
    saveCharacter: async (input: { characters: Array<{ id: string }> }) => { saved.push(input); return input },
    onDeleted: (message: string) => messages.push(message)
  }) })
  const wrapper = app.mount({})
  const state = (wrapper.$.subTree.component! as Vue.ComponentInternalInstance & { setupState: Setup }).setupState
  try {
    state.selectCharacter('first')
    state.requestCharacterDeletion()
    assert.equal(state.deleteTarget?.id, 'first')
    assert.deepEqual(saved, [])
    state.cancelCharacterDeletion()
    assert.equal(state.deleteTarget, null)
    assert.deepEqual(saved, [])
    state.requestCharacterDeletion()
    await state.confirmCharacterDeletion()
    assert.deepEqual(saved, [{ characters: [] }])
    assert.deepEqual(messages, ['已删除人物「楚小菲」'])
    assert.equal(state.deleteTarget, null)
  } finally { app.unmount() }
})
