import assert from 'node:assert/strict'
import test from 'node:test'
import { ref } from 'vue'
// @ts-expect-error Renderer composable is JavaScript and has no declaration emit.
import { createWorldbuildingMaterialsActions } from '../../../src/renderer/features/worldbuilding/composables/create-materials-actions.js'

test('暂停旧采风后旧请求的非 AbortError 不覆盖新采风进度', async () => {
  const requests: Array<{ resolve: (value: unknown) => void; reject: (error: Error) => void }> = []
  const researchProgress = ref({ visible: false, status: 'idle', percent: 0, detail: '' })
  const researchResult = ref<{ content: string; sources: unknown[]; webSearchCalls: number } | null>(null)
  const notices: string[] = []
  const actions = createWorldbuildingMaterialsActions({
    current: ref({ id: crypto.randomUUID(), path: 'book-race', title: '测试作品' }),
    researchSettings: ref({ apiKeyConfigured: true }),
    researchQuery: ref('测试采风'), researchProgress, researchResult, researchContinuation: ref(''),
    desktop: { research: { search: () => new Promise((resolve, reject) => requests.push({ resolve, reject })), cancelSearch: async () => true } },
    notice: (message: string) => notices.push(message)
  })
  const first = actions.runResearch()
  actions.pauseResearch()
  const second = actions.continueResearch()
  requests[0].reject(new Error('旧请求迟到失败'))
  await first
  assert.equal(researchProgress.value.status, 'running')
  assert.equal(notices.includes('旧请求迟到失败'), false)
  requests[1].resolve({ content: '新采风结果', sources: [], webSearchCalls: 1 })
  await second
  assert.equal(researchProgress.value.status, 'succeeded')
  assert.equal((researchResult.value as { content: string } | null)?.content, '新采风结果')
})
