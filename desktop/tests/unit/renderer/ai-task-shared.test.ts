import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import {
  aiTaskDetailLabel, aiTaskPercentLabel, aiTaskProgressValue, aiTaskViewFromJob,
  createPreviewPoller, createRunGuard, isAiTaskActive, normalizeAiTaskStatus
} from '../../../src/renderer/shared/ai-task'

test('各领域任务状态归一到同一组界面状态', () => {
  assert.equal(normalizeAiTaskStatus('succeeded'), 'completed')
  assert.equal(normalizeAiTaskStatus('completed'), 'completed')
  assert.equal(normalizeAiTaskStatus('streaming'), 'running')
  assert.equal(normalizeAiTaskStatus('queued'), 'running')
  assert.equal(normalizeAiTaskStatus('paused-limit'), 'paused')
  assert.equal(normalizeAiTaskStatus('interrupted'), 'failed')
  assert.equal(normalizeAiTaskStatus('cancelled'), 'cancelled')
  assert.equal(normalizeAiTaskStatus('something-new'), 'idle')
  assert.equal(normalizeAiTaskStatus(undefined), 'idle')
  assert.equal(isAiTaskActive('paused'), true)
  assert.equal(isAiTaskActive('failed'), false)
})

test('进度文案与进度条数值只由状态和真实进度决定', () => {
  assert.equal(aiTaskPercentLabel({ status: 'running', percent: null }), '进行中')
  assert.equal(aiTaskPercentLabel({ status: 'running', percent: 42.6 }), '43%')
  assert.equal(aiTaskPercentLabel({ status: 'completed', percent: 10 }), '100%')
  assert.equal(aiTaskPercentLabel({ status: 'failed', percent: 80 }), '未完成')
  assert.equal(aiTaskProgressValue({ status: 'running', percent: null }), null)
  assert.equal(aiTaskProgressValue({ status: 'running', percent: 140 }), 100)
  assert.equal(aiTaskProgressValue({ status: 'cancelled', percent: 60 }), 0)
  assert.equal(aiTaskDetailLabel({ status: 'running', detail: '' }), '正在生成…')
  assert.equal(aiTaskDetailLabel({ status: 'running', detail: '第 2 批' }), '第 2 批')
})

test('任务快照适配器读取进度、失败原因与自定义阶段文案', () => {
  assert.deepEqual(aiTaskViewFromJob(null), { status: 'idle', detail: '', percent: null, error: '' })
  const job = { status: 'failed', progress: { completed: 1, total: 4, message: '正在生成' }, error: { message: '模型超时' } }
  assert.deepEqual(aiTaskViewFromJob(job), { status: 'failed', detail: '正在生成', percent: 25, error: '模型超时' })
  assert.equal(aiTaskViewFromJob({ status: 'failed', errorMessage: '已过期' }).error, '已过期')
  assert.equal(aiTaskViewFromJob(job, { detail: item => `${item.progress?.completed} 批` }).detail, '1 批')
  assert.equal(aiTaskViewFromJob({ status: 'running', progress: { completed: 0, total: 0 } }).percent, null)
})

test('运行守卫让旧轮次与切换作品后的迟到结果失效', () => {
  let book = 'a'
  const guard = createRunGuard(() => book)
  const first = guard.begin()
  assert.equal(first.isCurrent(), true)
  const captured = guard.capture()
  assert.equal(captured.isCurrent(), true)
  const second = guard.begin()
  assert.equal(first.isCurrent(), false)
  assert.equal(captured.isCurrent(), false)
  assert.equal(second.isCurrent(), true)
  book = 'b'
  assert.equal(second.isCurrent(), false)
  book = 'a'
  guard.invalidate()
  assert.equal(second.isCurrent(), false)
})

test('预览轮询停止后丢弃迟到结果，重新开始会替换上一路轮询', async () => {
  const poller = createPreviewPoller<string>({ intervalMs: 5, immediate: true })
  const applied: string[] = []
  let release!: (value: string) => void
  poller.start(() => new Promise<string>(resolve => { release = resolve }), value => applied.push(value))
  assert.equal(poller.active, true)
  poller.stop()
  release('late')
  await new Promise(resolve => setTimeout(resolve, 15))
  assert.equal(applied.length, 0)
  assert.equal(poller.active, false)

  let reads = 0
  poller.start(async () => `tick-${++reads}`, value => applied.push(value))
  await new Promise(resolve => setTimeout(resolve, 20))
  poller.stop()
  assert.ok(applied.length >= 2)
  assert.ok(applied.every(value => value.startsWith('tick-')))

  const failing = createPreviewPoller<string>({ intervalMs: 5, immediate: true, stopOnError: true })
  failing.start(async () => { throw new Error('预览不可用') }, () => assert.fail('不应写入'))
  await new Promise(resolve => setTimeout(resolve, 10))
  assert.equal(failing.active, false)
})

test('AI 任务弹窗只有一套实现：外壳、进度和标准按钮集中在共享组件', async () => {
  const base = new URL('../../../src/renderer/', import.meta.url)
  const read = (path: string) => readFile(new URL(path, base), 'utf8')
  const dialog = await read('ui/AiTaskDialog.vue')
  assert.match(dialog, /import UiDialog from '\.\/UiDialog\.vue'/)
  // 运行中关闭 = 后台运行，只有“停止任务”会终止。
  assert.match(dialog, /function dismiss\(\) \{ if \(active\.value\) emit\('background'\); else emit\('close'\) \}/)
  for (const path of ['app/AppShell.vue', 'features/planning/components/PlanningTaskModal.vue', 'features/planning/components/VolumeGenerationControls.vue']) {
    const source = await read(path)
    assert.doesNotMatch(source, /AiTaskModal|planning-volume-plan-modal|class="planning-modal"/, `${path} 不应再手写 AI 任务或选择弹窗`)
  }
})
