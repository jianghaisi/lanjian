import assert from 'node:assert/strict'
import test from 'node:test'
import { effectScope, nextTick, ref } from 'vue'
// @ts-expect-error Plain JS composable is exercised through its public UI contract.
import { useOutlineAutosave } from '../../../src/renderer/features/planning/composables/use-outline-autosave.js'

test('conflicted outline recovery requires an explicit manual save and never silently stages over newer formal text', async () => {
  const priorWindow = globalThis.window
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { confirm: () => true } })
  const current = ref({ path: 'book' }), active = ref('outline'), mode = ref('total')
  const total = ref('formal'), savedTotal = ref('formal'), volume = ref(''), savedVolume = ref(''), chapter = ref(''), savedChapter = ref('')
  const staged: unknown[] = [], discarded: string[] = []
  const recovery = { id: 'checkpoint', legacyKey: 'total', status: 'conflict', title: '总纲', content: 'recovered' }
  const scope = effectScope()
  try {
    const actions = scope.run(() => useOutlineAutosave({
      desktop: { outlines: {
        autosaveRecoveries: async () => [recovery],
        discardAutosaveRecovery: async (id: string) => { discarded.push(id) },
        stageAutosave: async (item: unknown) => { staged.push(item) },
        finalizeAutosave: async () => assert.fail('conflict cannot finalize'),
        get: async () => ({ content: 'formal', currentVersionId: 'base' })
      } },
      current, active, mode, selectedVolume: ref(null), selectedId: ref(null), plannedChapter: ref(null),
      total, volume, chapter, plannedContent: ref(''), plannedTitle: ref(''), volumeMeta: ref(null),
      savedTotal, savedVolume, savedChapter, bookProfile: ref({ autosaveEnabled: true, autosaveDelayMs: 250, autosaveMergeWindowMs: 300000 }),
      composing: ref(false), locked: ref(false), manual: async () => { savedTotal.value = total.value; return true },
      notice: () => {}, refreshWorkflow: async () => {}, onPlannedFinalized: () => {}
    }))!
    await nextTick()
    await Promise.resolve()
    assert.equal(actions.selectedRecovery.value.id, recovery.id)
    await actions.applyRecovery()
    assert.equal(total.value, 'recovered')
    assert.equal(await actions.flush(), false)
    assert.deepEqual(staged, [])
    assert.equal(await actions.saveRecoveredDraft(), true)
    assert.equal(savedTotal.value, 'recovered')
    assert.deepEqual(discarded, ['checkpoint'])
  } finally {
    scope.stop()
    Object.defineProperty(globalThis, 'window', { configurable: true, value: priorWindow })
  }
})
