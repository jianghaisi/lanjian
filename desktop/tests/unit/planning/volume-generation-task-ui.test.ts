import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { ref } from 'vue'
import { parse, compileScript } from '@vue/compiler-sfc'
import { aiTaskPercentLabel, aiTaskProgressValue } from '../../../src/renderer/shared/ai-task/status'
const root = new URL('../../../src/renderer/', import.meta.url)

test('详细卷纲任务使用共享 AiTaskDialog、真实 job 进度和标准停止/后台按钮', async () => {
  const [dialogs, composable, controls] = await Promise.all([
    readFile(new URL('app/components/AppAiTaskDialogs.vue', root), 'utf8'),
    readFile(new URL('app/composables/use-shell-ai-task-dialogs.ts', root), 'utf8'),
    readFile(new URL('features/planning/components/VolumeGenerationControls.vue', root), 'utf8')
  ])
  assert.match(composable, /volumeGenerationJob = computed\(\(\) => volumeGeneration\?\.job\?\.value/)
  assert.match(composable, /function cancelVolumeGeneration\(\)/)
  assert.match(dialogs, /<AiTaskDialog[^>]*test-id="volume-outline-task-modal"/)
  assert.match(dialogs, /:view="volumeGenerationTaskView"/)
  assert.match(dialogs, /@cancel="cancelVolumeGeneration"/)
  assert.match(dialogs, /@background="backgroundVolumeGeneration"/)
  assert.doesNotMatch(controls, /逐卷生成中：.*停止生成/)
})

test('VolumeGenerationControls emits prepare with user-selected range/mode and does not auto-start a wider chain', async () => {
  const source = await readFile(new URL('features/planning/components/VolumeGenerationControls.vue', root), 'utf8')
  const { descriptor } = parse(source, { filename: 'VolumeGenerationControls.vue' })
  const script = compileScript(descriptor, { id: 'volume-controls' }).content
  assert.match(script, /emit\('prepare', selected\.value\.length \? selected\.value : eligible\(\), outlineMode\.value/)
  assert.match(script, /function requestSelected\(\)[\s\S]*rangeOpen\.value = true/)
  assert.doesNotMatch(script, /startVolumePlan\(\)|requestPlanningChapterDetail\(/)
})

test('shared task progress normalizes detailed volume job lifecycle for the modal', () => {
  const running = { status: 'running' as const, detail: '逐卷生成中：2/5，当前第 3 卷', percent: 40, error: '' }
  const completed = { status: 'completed' as const, detail: '已生成 5 卷详细卷纲，跳过 0 卷', percent: 100, error: '' }
  assert.equal(aiTaskPercentLabel(running), '40%')
  assert.equal(aiTaskProgressValue(running), 40)
  assert.equal(aiTaskPercentLabel(completed), '100%')
  assert.equal(aiTaskProgressValue(completed), 100)
})

test('detailed volume job writes only via existing planning-service guarded write path', async () => {
  const source = await readFile(new URL('features/planning/composables/use-volume-generation.js', root), 'utf8')
  assert.match(source, /volumeGenerationJob\(job\.value\.id\)/)
  assert.doesNotMatch(source, /desktop\.outlines\.update\(/)
  assert.match(source, /prepareAndStart\(orders, mode/)
})
