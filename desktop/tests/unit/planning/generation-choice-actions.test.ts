import assert from 'node:assert/strict'
import test from 'node:test'
import { ref } from 'vue'
import { WorkspaceRequestGuard } from '../../../src/contracts/library/workspace-request-guard'
const { createPlanningGenerationActions } = await import(new URL('../../../src/renderer/features/planning/composables/create-generation-actions.js', import.meta.url).href)

function fixture() {
  const calls: string[] = [], notices: string[] = []
  const outline = ref('已有总纲')
  const choiceOpen = ref(true)
  const assistantOpen = ref(false)
  const planningJob = ref<any>(null)
  const workspaceRequests = new WorkspaceRequestGuard()
  const ports: any = {
    current: ref({ id: 'book', path: 'book-path' }), workspaceRefreshGeneration: 0, workspaceRequests,
    planningRunning: ref(false), planningDraft: ref({ id: 'proposal', volumes: [], totalOutline: { title: '新题目', content: '模型生成的新总纲内容' } }),
    planningDraftSaveState: ref('saved'), planningMaterialsReady: ref(true), planningStartState: ref('idle'), planningStartError: ref(''),
    planningJob, planningPollTimer: null, planningProgressVisible: ref(false), planningOutlineChoiceOpen: choiceOpen,
    totalOutline: outline, selectedId: ref(null), selectedVolume: ref(null), suppressNextPlanningDraftSave: false,
    ai: ref({ modelConfigured: true }), bookProfile: ref({ plannedVolumes: 1, genre: '玄幻' }), notice: (message: string) => notices.push(message),
    plainDto: (value: unknown) => value, guard: (fn: () => unknown) => fn(),
    desktop: { workspace: { saveBookProfile: async () => undefined }, planning: {
      draft: async () => ports.planningDraft.value,
      discardDraft: async () => undefined,
      cancel: async (id: string) => ({ id, status: 'cancelled' }),
      start: async () => { calls.push('planning.start'); return { id: 'job', status: 'running' } },
      job: async () => ({ id: 'job', status: 'running' })
    }, outlines: { update: async (...args: unknown[]) => { calls.push(`outlines.update:${args[0]}`); return {} } } },
    assistantOpen,
    globalAssistantHost: ref(null),
    refreshWorkflow: async () => undefined,
    saveOutline: async () => { calls.push('saveOutline') },
    plainDtoUnused: undefined,
    noticeUnused: undefined,
    get planningDetailRunning() { return ref(false) },
    get planningDetailJob() { return ref(null) },
    get planningDetailGenerationPreview() { return ref(null) },
    get planningDraftSaveStateRef() { return ref('saved') },
    get planningDetailStatuses() { return ref([]) },
    get selectedIdRef() { return ref(null) },
    get chapterOutline() { return ref('') },
    get lastSavedChapterOutline() { return ref('') },
    get outlinePlanning() { return ref({}) },
    get planningAdoptionBusy() { return ref(false) },
    get planningChapterDetailPreview() { return ref(null) },
    get planningDetailPollTimer() { return null },
    set planningDetailPollTimer(_value: unknown) {},
    get suppressNextPlanningDraftSaveRef() { return false },
    set suppressNextPlanningDraftSaveRef(_value: boolean) {},
    get noticeCalls() { return notices }
  }
  return { actions: createPlanningGenerationActions(ports), ports, calls, notices, outline, choiceOpen, assistantOpen }
}

test('总纲“根据现有总纲改写”关闭选择框并启动改写生成', async () => {
  const f = fixture()
  await f.actions.chooseTotalOutlineDraft('append')
  assert.equal(f.choiceOpen.value, false)
  assert.equal(f.ports.planningProgressVisible.value, true)
  assert.equal(f.ports.planningJob.value?.stage, 'totalOutline')
  assert.equal(f.ports.planningJob.value?.status, 'running')
})

test('总纲“直接覆盖”关闭选择框并启动覆盖生成', async () => {
  const f = fixture()
  await f.actions.chooseTotalOutlineDraft('replace')
  assert.equal(f.choiceOpen.value, false)
  assert.equal(f.ports.planningProgressVisible.value, true)
  assert.equal(f.ports.planningJob.value?.status, 'running')
})

test('智能助笔尚未挂载时明确提示，不静默丢弃按钮动作', async () => {
  const f = fixture()
  const result = await f.actions.chooseTotalOutlineDraft('assistant')
  assert.equal(result, false)
  assert.equal(f.choiceOpen.value, false)
  assert.equal(f.assistantOpen.value, true)
  assert.match(f.notices.join(' '), /智能助笔尚未就绪/)
})

test('智能助笔就绪时由同一个选项回调打开并发送总纲修改要求', async () => {
  const f = fixture()
  let prompt = ''
  f.ports.globalAssistantHost.value = { compose: async (value: string) => { prompt = value } }
  const result = await f.actions.chooseTotalOutlineDraft('assistant')
  assert.equal(result, true)
  assert.equal(f.assistantOpen.value, true)
  assert.match(prompt, /基于当前总纲继续修改/)
})
