import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { readAppShellSource } from '../../helpers/app-shell-source'
import { compileScript, parse } from '@vue/compiler-sfc'

test('chapter detail generation reports real progress through the app-level AI task modal', async () => {
  const base = new URL('../../../src/renderer/', import.meta.url)
  const appPath = new URL('app/AppShell.vue', base)
  const definitionPath = new URL('features/worldbuilding/components/DefinitionWorkbench.vue', base)
  const app = await readAppShellSource()
  const definition = await readFile(definitionPath, 'utf8')

  // 任务由卷纲页启动，弹窗必须挂在始终存在的应用壳层，而不是只在筹备页挂载的工作台。
  assert.match(app, /import AiTaskDialog from '\.\.\/\.\.\/ui\/AiTaskDialog\.vue'/)
  assert.match(app, /watch\(planningDetailRunning,[\s\S]*?immediate: true/)
  assert.match(app, /<AiTaskDialog :open="chapterDetailModalOpen && Boolean\(planningDetailJob\)" test-id="chapter-detail-task-modal"/)
  // 进度百分比与失败原因由统一状态适配器从任务快照计算，页面不再手写。
  assert.match(app, /const chapterDetailTaskView = computed<AiTaskView>\(\(\) => aiTaskViewFromJob\(planningDetailJob\.value,[\s\S]*?已完成 \$\{job\.progress\.completed\} \/ \$\{job\.progress\.total\} 批/)
  assert.match(app, /:view="chapterDetailTaskView"/)
  assert.match(app, /@cancel="cancelPlanningChapterDetail\(\)"/)
  assert.match(definition, /openChapterDetailTaskModal/)
  assert.doesNotMatch(definition, /AiTaskDialog|chapterDetailModalOpen/)

  // 筹备工作台仍必须是合法 SFC。
  const parsed = parse(definition, { filename: definitionPath.pathname })
  assert.deepEqual(parsed.errors, [])
  assert.doesNotThrow(() => compileScript(parsed.descriptor, { id: 'definition-workbench', inlineTemplate: true }))
})

test('后台详细章纲任务从任务列表恢复进度弹窗和失败原因', async () => {
  const base = new URL('../../../src/renderer/', import.meta.url)
  const app = await readAppShellSource()
  const controller = await readFile(new URL('app/use-workspace-controller.js', base), 'utf8')
  const tabs = await readFile(new URL('features/library/components/BookTabs.vue', base), 'utf8')
  const route = app.slice(app.indexOf('async function openAiBackgroundTask('), app.indexOf('const volumeGenerationControls ='))
  assert.match(route, /task\.kind === '详细章纲'/)
  assert.ok(route.indexOf("task.kind === '详细章纲'") < route.indexOf('if (!view) return openBackgroundTask(task)'))
  assert.match(route, /planningDetailJob\.value = \{[\s\S]*?task\.errorMessage/)
  assert.match(route, /chapterDetailModalOpen\.value = true/)
  assert.match(route, /desktop\.planning\.chapterDetailJob\(task\.taskId\)[\s\S]*?pollPlanningChapterDetail\(\)/)
  assert.match(controller, /\r?\n    pollPlanningChapterDetail,\r?\n    cancelWorkspaceOpening,/)
  assert.match(app, /aiTaskViewFromJob\(planningDetailJob\.value/)
  assert.match(tabs, /task\.status === 'failed' && task\.errorMessage/)
})

test('详细章纲失败时保留模型原文，并在弹窗提供查看入口', async () => {
  const base = new URL('../../../src/renderer/', import.meta.url)
  const app = await readAppShellSource()
  const service = await readFile(new URL('../../../src/main/modules/planning/application/chapter-detail-job-service.ts', import.meta.url), 'utf8')
  const detail = await readFile(new URL('../../../src/main/modules/planning/application/chapter-detail-service.ts', import.meta.url), 'utf8')
  const review = await readFile(new URL('../../../src/main/modules/planning/application/story-outline-review.ts', import.meta.url), 'utf8')
  // 模型原文在解析前被捕获，失败时写入任务快照。
  assert.match(review, /onRawReply\?: \(text: string\) => void/)
  assert.match(detail, /onRawReply: \(content\) =>/)
  assert.match(service, /lastRawReply\?: string/)
  assert.match(service, /rawReply \? \{ rawResult: rawReply\.slice\(0, 200_000\) \}/)
  // 弹窗只在失败且有原文时展示，且不覆盖既有错误文案。
  assert.match(app, /data-testid="chapter-detail-raw-result"/)
  assert.match(app, /planningDetailJob\?\.status === 'failed' && planningDetailJob\?\.rawResult/)
  assert.match(app, /<summary>查看模型原文/)
})
