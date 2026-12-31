import assert from 'node:assert/strict'
import test from 'node:test'
import { ref } from 'vue'
// @ts-expect-error Renderer helper is JavaScript and has no declaration emit.
import { createPlanningIdeasActions } from '../../../src/renderer/features/planning/composables/create-ideas-actions.js'

function fixture(options: { deleteFails?: boolean } = {}) {
  const kept = { id: 'keep', title: '保留', content: '内容', targetType: '', updatedAt: '2026-11-02T00:00:00.000Z' }
  const ideas = ref([{ id: 'gone', title: '要删的', content: '内容', targetType: '', updatedAt: '2026-11-01T00:00:00.000Z' }, kept])
  const selectedIdeaId = ref('gone')
  const creatingIdea = ref(false)
  const ideaDraft = ref({ title: '要删的', content: '内容', targetType: '' })
  let resets = 0
  const actions = createPlanningIdeasActions({
    ideaDraftDirty: ref(false),
    selectedIdeaId,
    ideaGenerationSource: ref(null),
    creatingIdea,
    ideaDraft,
    ideaSourceLoad: 0,
    ideaSourceTask: ref(null),
    ideaSourceIssue: ref(''),
    current: ref({ path: 'book-a' }),
    workspaceRequests: { capture: () => ({}), isCurrent: () => true },
    desktop: {
      workspace: {
        deleteIdea: async () => {
          if (options.deleteFails) throw new Error('删除请求失败')
          return { deleted: true }
        }
      }
    },
    ideas,
    guard: async (run: () => Promise<unknown>) => run(),
    notice: () => {},
    plainDto: (value: unknown) => value,
    refreshWorkflow: async () => {},
    resetIdeaDraft: () => { resets += 1; ideaDraft.value = { title: '', content: '', targetType: '' } },
    selectedIdea: ref(null),
    ideaGenerationInstruction: ref(''),
    ideaGenerationRunning: ref(false),
    ideaGenerations: ref([])
  } as never)
  return { actions, ideas, selectedIdeaId, creatingIdea, ideaDraft, resets: () => resets }
}

test('deleting an idea removes it from the list and resets the editor', async () => {
  const view = fixture()
  assert.equal(await view.actions.deleteIdea('gone'), true)
  assert.deepEqual(view.ideas.value.map((item: { id: string }) => item.id), ['keep'])
  assert.equal(view.selectedIdeaId.value, '')
  assert.equal(view.creatingIdea.value, false)
  assert.deepEqual(view.ideaDraft.value, { title: '', content: '', targetType: '' })
})

test('a failed deletion keeps the existing idea and editor intact', async () => {
  const view = fixture({ deleteFails: true })
  await assert.rejects(() => view.actions.deleteIdea('gone'), /删除请求失败/u)
  assert.deepEqual(view.ideas.value.map((item: { id: string }) => item.id), ['gone', 'keep'])
  assert.equal(view.selectedIdeaId.value, 'gone')
  assert.equal(view.creatingIdea.value, false)
  assert.equal(view.resets(), 0)
})
