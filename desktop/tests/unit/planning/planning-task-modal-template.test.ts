import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { readAppShellFiles, readAppShellSource } from '../../helpers/app-shell-source'
import { compileScript, parse } from '@vue/compiler-sfc'

test('planning tasks share a centered progress modal and have no bottom-right planning toast', async () => {
  const base = new URL('../../../src/renderer/', import.meta.url)
  const componentPath = new URL('features/planning/components/PlanningTaskModal.vue', base)
  const cssPath = new URL('assets/planning.css', base)
  const app = await readAppShellSource()
  const component = await readFile(componentPath, 'utf8')
  const css = await readFile(cssPath, 'utf8')

  for (const { source, path: filename } of [...await readAppShellFiles(), { source: component, path: componentPath.pathname }]) {
    const parsed = parse(source, { filename })
    assert.deepEqual(parsed.errors, [])
    assert.doesNotThrow(() => compileScript(parsed.descriptor, { id: 'planning-task-modal', inlineTemplate: true }))
  }
  assert.match(app, /<PlanningTaskModal[^>]*:title="planningJob\?\.stage === 'volumePlan'/)
  assert.match(app, /planningProgressVisible && Boolean\(planningJob\)/)
  // 外壳、进度、停止 / 后台运行 / 错误都来自统一的 AiTaskDialog；这里只补失败候选的取回与丢弃。
  assert.match(component, /import AiTaskDialog from '\.\.\/\.\.\/\.\.\/ui\/AiTaskDialog\.vue'/)
  assert.match(component, /test-id="planning-task-modal" action-test-id-prefix="planning-task"/)
  assert.match(component, /data-testid="planning-task-recover"/)
  assert.match(component, /data-testid="planning-task-discard-recovery"/)
  assert.match(component, /:preview="job\?\.preview"/)
  assert.doesNotMatch(component, /<pre>\{\{ job\.rawResult \}\}<\/pre>/)
  assert.doesNotMatch(component, /<progress|role="dialog"/)
  const dialog = await readFile(new URL('ui/AiTaskDialog.vue', base), 'utf8')
  assert.match(dialog, /当前模型不支持流式预览/)
  assert.match(dialog, /`\$\{prefix\}-cancel`/)
  assert.match(dialog, /`\$\{prefix\}-background`/)
  assert.match(dialog, /v-if="view\.error" class="ai-task-error" role="alert"/)
  assert.doesNotMatch(app, /planningStartError && planningJob\?\.stage !== 'volumePlan'/)
  assert.doesNotMatch(app + css, /planning-progress-toast/)
})

test('deprecated candidate workspace label is absent from the preparation screen', async () => {
  const path = new URL('../../../src/renderer/features/worldbuilding/components/DefinitionWorkbench.vue', import.meta.url)
  const source = await readFile(path, 'utf8')
  assert.doesNotMatch(source, /自动谋篇\s*·\s*候选工作区/)
  assert.doesNotMatch(source, /preparation-automatic|planning-run|start-planning/)
})
