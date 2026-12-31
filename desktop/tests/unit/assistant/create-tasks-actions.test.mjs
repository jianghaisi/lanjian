import assert from 'node:assert/strict'
import test from 'node:test'
import { createAssistantTasksActions } from '../../../src/renderer/features/assistant/composables/create-tasks-actions.js'

test('a late A preview cannot replace the view after A to B to A navigation', async () => {
  let completePreview
  let generation = 1
  const notices = []
  const submitted = []
  const ports = {
    selectedId: { value: 7 },
    current: { value: { id: 'book-a', path: 'C:/books/a' } },
    chapterContent: { value: '' },
    manuscriptEditor: { value: null },
    manuscriptInsertionAnchor: { value: null },
    writingAgentContextPreviewRequest: 0,
    writingAgentContextPreviewBusy: { value: false },
    writingAgentContextPreview: { value: null },
    get chapterSelectionGeneration() { return generation },
    desktop: { ai: { previewWritingAgentContext(input) {
      submitted.push(input)
      return new Promise(resolve => { completePreview = resolve })
    } } },
    notice(message) { notices.push(message) }
  }
  const actions = createAssistantTasksActions(ports)
  const request = actions.previewWritingAgentContext({ message: '核对当前章' })
  assert.equal(submitted[0].expectedWorkItemId, 'book-a')
  ports.current.value = { id: 'book-b', path: 'C:/books/b' }
  generation += 1
  ports.current.value = { id: 'book-a', path: 'C:/books/a' }
  generation += 1
  completePreview({ workItemId: 'book-a', contentHash: 'old' })
  await request
  assert.equal(ports.writingAgentContextPreview.value, null)
  assert.deepEqual(notices, [])
})

test('按批注润色只为能在正文中唯一定位的引文发起选段任务', async () => {
  const draft = '开头一句。她把门推开，屋里没有人。结尾一句。'
  const quote = '她把门推开，屋里没有人。'
  const notices = []
  const started = []
  const ports = {
    selectedId: { value: 7 },
    current: { value: { id: 'book-a', path: 'C:/books/a' } },
    chapterContent: { value: draft },
    manuscriptEditor: { value: null },
    manuscriptInsertionAnchor: { value: null },
    writingAgentRunning: { value: false },
    writingAgentTasks: { value: [] },
    writingAgentTurns: { value: [] },
    get chapterSelectionGeneration() { return 1 },
    desktop: { ai: {
      async startWritingAgent(input) {
        started.push(input.request)
        return { id: `task-${started.length}`, workItemId: 'book-a', chapterId: 7, status: 'succeeded', message: input.request.message, baseDraft: input.request.currentDraft, turn: { id: `turn-${started.length}` } }
      },
      async writingAgentTask() { throw new Error('已完成的任务不应再轮询') }
    } },
    notice(message) { notices.push(message) }
  }
  const actions = createAssistantTasksActions(ports)
  await actions.polishReviewFindings([
    { reason: '动作太抽象', correction: '写成可见动作', candidateQuote: quote },
    { reason: '引文不在正文中', correction: '', candidateQuote: '这句话不在正文里。' }
  ])
  assert.equal(started.length, 1)
  assert.equal(started[0].preferredSkill, 'polish')
  assert.equal(draft.slice(started[0].selection.start, started[0].selection.end), quote)
  assert.match(started[0].message, /动作太抽象/)
  assert.match(started[0].message, /写成可见动作/)
  assert.equal(notices.length, 1)
  assert.match(notices[0], /已为 1 条批注生成润色候选/)
  assert.match(notices[0], /1 条引文不在正文中/)
})

test('引文都定位不到时不发起任何任务，并说明原因', async () => {
  const notices = []
  let started = 0
  const ports = {
    selectedId: { value: 7 },
    current: { value: { id: 'book-a', path: 'C:/books/a' } },
    chapterContent: { value: '只有这一段。' },
    manuscriptEditor: { value: null },
    manuscriptInsertionAnchor: { value: null },
    writingAgentRunning: { value: false },
    writingAgentTasks: { value: [] },
    writingAgentTurns: { value: [] },
    get chapterSelectionGeneration() { return 1 },
    desktop: { ai: { async startWritingAgent() { started += 1; throw new Error('不应调用') } } },
    notice(message) { notices.push(message) }
  }
  const actions = createAssistantTasksActions(ports)
  await actions.polishReviewFindings([{ reason: '不在正文', correction: '', candidateQuote: '候选里的句子。' }])
  assert.equal(started, 0)
  assert.equal(notices.length, 1)
  assert.match(notices[0], /没有可润色的批注/)
  assert.match(notices[0], /1 条引文不在正文中/)
})
