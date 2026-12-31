import assert from 'node:assert/strict'
import test from 'node:test'
import { BookTaskRegistry } from '../../../src/main/modules/library/application/book-task-registry'
import { AppError } from '../../../src/contracts/core/app-error'
import { PlanningJobService } from '../../../src/main/modules/planning/application/planning-job-service'

test('volume plan stays in task tab until explicitly closed after completion', async () => {
  const tasks = new BookTaskRegistry()
  const book = { id: 'book-a', path: '/book-a', title: '第一部' }
  const first = { id: 'job-a', status: 'running', progress: { completed: 2, total: 5, message: '正在请求模型' } }
  const second = { id: 'job-b', status: 'failed', error: { message: '模型服务返回 524' } }
  tasks.track(first, book, '生成卷名候选', () => first)
  tasks.track(second, book, '生成卷名候选', () => second)
  await assert.rejects(tasks.dismissVolumePlan(first.id), /仍在运行/)
  assert.equal((await tasks.list()).length, 2)
  first.status = 'completed'
  assert.equal((await tasks.list()).find(item => item.taskId === first.id)?.status, 'completed')
  assert.equal((await tasks.list()).find(item => item.taskId === second.id)?.errorMessage, '模型服务返回 524')
  assert.equal(await tasks.dismissVolumePlan(second.id), true)
  assert.deepEqual((await tasks.list()).map(item => item.taskId), [first.id])
  assert.equal(await tasks.dismissVolumePlan(first.id), true)
  assert.deepEqual(await tasks.list(), [])
})

test('provider 524 remains visible on the volume job until it is dismissed', async () => {
  const message = '模型请求连续 5 次失败，已停止自动重试：模型服务返回 524'
  const jobs = new PlanningJobService({ generate: async () => {
    throw new AppError('FEATURE_UNAVAILABLE', message, { recoverable: true })
  } })
  const tasks = new BookTaskRegistry()
  const job = jobs.start('book-a', 'volumePlan')
  tasks.track(job, { id: 'book-a', path: '/book-a', title: '第一部' }, '生成卷名候选', () => jobs.status(job.id))
  await new Promise(resolve => setImmediate(resolve))
  assert.match(jobs.status(job.id).error?.message || '', /模型服务返回 524/)
  assert.doesNotMatch(jobs.status(job.id).error?.message || '', /请检查作品资料/)
  assert.match((await tasks.list())[0]?.errorMessage || '', /模型服务返回 524/)
  assert.equal(await tasks.dismissVolumePlan(job.id), true)
  assert.deepEqual(await tasks.list(), [])
})
