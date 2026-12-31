import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { LOCAL_CONNECTION_ID } from '../../../src/contracts/models/local-model-contracts'
// @ts-expect-error Renderer helpers are JavaScript modules.
import { resolveFindModelProfile } from '../../../src/renderer/features/worldbuilding/services/find-model-profile.js'
// @ts-expect-error Renderer helpers are JavaScript modules.
import { beginAiTask, updateAiTask, aiTaskSummaries, aiTaskView, findAiSession } from '../../../src/renderer/features/assistant/services/ai-task-session.js'

test('找情节沿用本书统一模型或谋篇模型，并解析全局接口引用', () => {
  const shared = { connectionId: 'book-ref', model: 'shared-model', parameterPolicy: { version: 2, mode: 'auto' } }
  const outline = { connectionId: 'book-ref', model: 'outline-model', parameterPolicy: { version: 2, mode: 'auto' } }
  const settings = { routingMode: 'shared', shared, tasks: { outline }, references: [{ kind: 'global', id: 'book-ref', globalConnectionId: 'global-id' }] }
  assert.deepEqual(resolveFindModelProfile(settings), { ...shared, connectionId: 'global-id' })
  assert.deepEqual(resolveFindModelProfile({ ...settings, routingMode: 'perTask' }), { ...outline, connectionId: 'global-id' })
  assert.deepEqual(resolveFindModelProfile({ ...settings, shared: { ...shared, connectionId: LOCAL_CONNECTION_ID } }), { ...shared, connectionId: LOCAL_CONNECTION_ID })
  assert.throws(() => resolveFindModelProfile({ ...settings, references: [] }), /模型设置/)
  assert.throws(() => resolveFindModelProfile({ ...settings, references: [{ kind: 'legacy-private', id: 'book-ref' }] }), /全局接口/)
})

test('会话任务在后台仍可从任务列表回看所属作品和状态', () => {
  const id = randomUUID(), book = { id, path: `book-${id}`, title: '会话作品' }
  const taskId = beginAiTask(book, 'AI 起草世界观', 'worldView', '正在起草…')
  assert.equal(aiTaskView(taskId), 'worldView')
  assert.equal(aiTaskSummaries().find((item: { taskId: string }) => item.taskId === taskId)?.status, 'running')
  updateAiTask(taskId, 'completed', '已写入')
  assert.equal(aiTaskSummaries().find((item: { taskId: string }) => item.taskId === taskId)?.progress.message, '已写入')
  assert.equal(findAiSession(id), findAiSession(id))
  assert.notEqual(findAiSession(id), findAiSession('other-book'))
})
