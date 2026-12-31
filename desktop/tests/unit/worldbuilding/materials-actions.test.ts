import assert from 'node:assert/strict'
import test from 'node:test'
import { computed, effectScope, ref } from 'vue'
// @ts-expect-error Renderer helper is JavaScript and has no declaration emit.
import { useSourceAutosave } from '../../../src/renderer/features/worldbuilding/composables/use-source-autosave.js'
// @ts-expect-error Renderer helper is JavaScript and has no declaration emit.
import { createWorldbuildingMaterialsActions } from '../../../src/renderer/features/worldbuilding/composables/create-materials-actions.js'

function fixture() {
  const source = { id: 'source-1', title: '参考稿摘要（仅供参考）', excerpt: '摘录', userNotes: '笔记', sourceType: 'manual' }
  const sourceCards = ref([source])
  const selectedSourceId = ref(source.id)
  const creatingSource = ref(false)
  const sourceDraft = ref({ title: source.title, excerpt: source.excerpt, userNotes: source.userNotes })
  const deleting: string[] = []
  const actions = createWorldbuildingMaterialsActions({
    foundationDraft: ref(null),
    foundation: ref({}),
    realms: ref([]),
    systemTemplate: ref(''),
    active: ref('research'),
    notice: () => {},
    guard: async (run: () => Promise<unknown>) => run(),
    desktop: { research: { deleteSource: async (id: string) => { deleting.push(id); return { deleted: true } } } },
    researchSettings: ref({}),
    researchQuery: ref(''),
    researchProgress: ref({}),
    researchContinuation: ref(''),
    researchResult: ref(null),
    sourceCards,
    plainDto: (value: unknown) => value,
    refreshWorkflow: async () => {},
    sourceDraft,
    selectedSourceId,
    selectedSource: ref(source),
    creatingSource,
    materialSection: ref('manual'),
    materialSearch: ref(''),
    requestSourceDiscard: async () => true,
    sourceDraftDirty: ref(false),
    canLeaveIdeaDraft: () => true,
    ideaGenerationSource: ref(null),
    ideaSourceLoad: 0,
    ideaSourceTask: ref(null),
    ideaSourceIssue: ref(''),
    ideaDraft: ref({ title: '', content: '', targetType: '' }),
    eventDraft: ref({})
  })
  return { actions, source, sourceCards, selectedSourceId, creatingSource, sourceDraft, deleting }
}

test('deleting the only material clears the editor and leaves the create state', async () => {
  const view = fixture()
  view.creatingSource.value = true
  assert.equal(await view.actions.deleteSourceCard(view.source), true)
  assert.deepEqual(view.deleting, ['source-1'])
  assert.deepEqual(view.sourceCards.value, [])
  assert.equal(view.selectedSourceId.value, '')
  assert.equal(view.creatingSource.value, false)
  assert.deepEqual(view.sourceDraft.value, { title: '', excerpt: '', userNotes: '' })
})

test('a failed material deletion keeps the selected card editable', async () => {
  const view = fixture()
  const failing = createWorldbuildingMaterialsActions({
    foundationDraft: ref(null), foundation: ref({}), realms: ref([]), systemTemplate: ref(''), active: ref('research'),
    notice: () => {}, guard: async () => { throw new Error('这条资料已经被正式事件当作证据引用') },
    desktop: { research: { deleteSource: async () => ({ deleted: true }) } },
    researchSettings: ref({}), researchQuery: ref(''), researchProgress: ref({}), researchContinuation: ref(''),
    researchResult: ref(null), sourceCards: view.sourceCards, plainDto: (value: unknown) => value,
    refreshWorkflow: async () => {}, sourceDraft: view.sourceDraft, selectedSourceId: view.selectedSourceId,
    selectedSource: ref(view.source), creatingSource: view.creatingSource, materialSection: ref('manual'),
    materialSearch: ref(''), requestSourceDiscard: async () => true, sourceDraftDirty: ref(false),
    canLeaveIdeaDraft: () => true, ideaGenerationSource: ref(null), ideaSourceLoad: 0, ideaSourceTask: ref(null),
    ideaSourceIssue: ref(''), ideaDraft: ref({ title: '', content: '', targetType: '' }), eventDraft: ref({})
  })
  await assert.rejects(() => failing.deleteSourceCard(view.source), /证据引用/u)
  assert.equal(view.selectedSourceId.value, 'source-1')
  assert.deepEqual(view.sourceCards.value.map((item: { id: string }) => item.id), ['source-1'])
})

test('source autosave never treats an unsaved new card as an existing one', async () => {
  const current = ref({ path: 'book-a' })
  const selectedSource = ref(null)
  const sourceDraft = ref({ title: '新建中的资料', excerpt: '内容', userNotes: '' })
  const saves: string[] = []
  const scope = effectScope()
  const autosave = scope.run(() => useSourceAutosave({
    current, selectedSource, sourceDraft,
    save: async ({ source }: { source: { id: string } }) => { saves.push(source.id); return { id: source.id, title: '新建中的资料', excerpt: '内容', userNotes: '' } }
  }))!
  try {
    await new Promise((resolve) => setTimeout(resolve, 800))
    assert.deepEqual(saves, [], '没有正式 id 的新建资料只能由“建立资料卡”提交，不能被自动保存回写')
    assert.equal(autosave.state.value, 'idle')
  } finally { scope.stop() }
})

test('建立资料卡成功后选中新卡片并退出新建状态', async () => {
  const sourceCards = ref<Array<{ id: string, title: string, excerpt: string, userNotes: string, sourceType: string }>>([])
  const selectedSourceId = ref('')
  const creatingSource = ref(true)
  const sourceDraft = ref({ title: '新资料', excerpt: '内容', userNotes: '' })
  const created = { id: 'created-1', title: '新资料', excerpt: '内容', userNotes: '', sourceType: 'manual' }
  const actions = createWorldbuildingMaterialsActions({
    foundationDraft: ref(null), foundation: ref({}), realms: ref([]), systemTemplate: ref(''), active: ref('research'),
    notice: () => {}, guard: async (run: () => Promise<unknown>) => run(),
    desktop: { research: { createSource: async () => created, updateSource: async () => created } },
    researchSettings: ref({}), researchQuery: ref(''), researchProgress: ref({}), researchContinuation: ref(''),
    researchResult: ref(null), sourceCards, plainDto: (value: unknown) => value, refreshWorkflow: async () => {},
    sourceDraft, selectedSourceId, selectedSource: computed(() => sourceCards.value.find((item) => item.id === selectedSourceId.value) || null),
    creatingSource, materialSection: ref('manual'), materialSearch: ref(''), requestSourceDiscard: async () => true,
    sourceDraftDirty: ref(false), canLeaveIdeaDraft: () => true, ideaGenerationSource: ref(null), ideaSourceLoad: 0,
    ideaSourceTask: ref(null), ideaSourceIssue: ref(''), ideaDraft: ref({ title: '', content: '', targetType: '' }), eventDraft: ref({})
  } as never)
  await actions.saveSourceCard()
  assert.deepEqual(sourceCards.value.map((item: { id: string }) => item.id), ['created-1'])
  assert.equal(selectedSourceId.value, 'created-1', '建立后保持选中，保存和删除按钮继续可用')
  assert.equal(creatingSource.value, false)
})

test('editing an existing reference waits for explicit save even beyond the former debounce', async () => {
  const source = { id: 'saved-source', title: '参考资料', excerpt: '原摘录', userNotes: '' }
  const selectedSource = ref(source)
  const sourceDraft = ref({ title: source.title, excerpt: source.excerpt, userNotes: source.userNotes })
  const writes: string[] = []
  const scope = effectScope()
  const persistence = scope.run(() => useSourceAutosave({
    current: ref({ path: 'book-a' }), selectedSource, sourceDraft,
    save: async ({ draft }: { draft: typeof sourceDraft.value }) => {
      writes.push(draft.excerpt)
      selectedSource.value = { ...source, ...draft }
      return selectedSource.value
    }
  }))!
  try {
    sourceDraft.value.excerpt = '修改但还没有点保存'
    await new Promise((resolve) => setTimeout(resolve, 850))
    assert.deepEqual(writes, [])
    assert.equal(persistence.state.value, 'pending')
    assert.equal(await persistence.flush(true), true)
    assert.deepEqual(writes, ['修改但还没有点保存'])
  } finally { scope.stop() }
})
