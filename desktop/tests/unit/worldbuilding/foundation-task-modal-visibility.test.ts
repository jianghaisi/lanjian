import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { readAppShellFiles, readAppShellSource } from '../../helpers/app-shell-source'
import { compileScript, parse } from '@vue/compiler-sfc'


test('人物等设定 AI 任务的进度弹窗在流式生成时仍然可见', async () => {
  const source = await readAppShellSource()

  for (const file of await readAppShellFiles()) {
    const parsed = parse(file.source, { filename: file.path })
    assert.deepEqual(parsed.errors, [], file.path)
    assert.doesNotThrow(() => compileScript(parsed.descriptor, { id: 'app-shell', inlineTemplate: true }), file.path)
  }

  // 任务弹窗只承载生命周期、取消与错误；流式运行不得把整个弹窗排除掉，
  // 否则任务通知里的“前往查看”会点到一片空白。
  const modal = source.match(/<AiTaskDialog\b[^>]*foundation-section-modal[\s\S]*?<\/AiTaskDialog>/)
  assert.ok(modal, '设定 AI 任务弹窗应挂在应用壳层')
  assert.match(modal[0], /:open="foundationSectionProgressVisible"/)
  assert.doesNotMatch(modal[0], /transport === 'stream'\)\)/)
  // “如何生成”选择框与任务进度弹窗分开，不再共用一个实例。
  assert.match(source, /<UiChoiceDialog :open="worldViewChoiceOpen"[^>]*test-id="world-view-generation-dialog"/)
  assert.match(source, /<UiChoiceDialog :open="characterChoiceOpen"[^>]*test-id="character-generation-dialog"/)

  // 原始增量预览仍只在页面只读区域，不进模态框；弹窗只给出去哪里看的提示。
  assert.match(modal[0], /:preview="foundationSectionRunning \? foundationGenerationPreview : null"/)
  assert.doesNotMatch(modal[0], /<pre>\{\{ foundationGenerationPreview/)
})

test('人物页的流式预览落在工作台只读区域而不是任务弹窗', async () => {
  const source = await readAppShellSource()
  assert.match(source, /<GenerationPreviewPanel v-if="foundationSectionRunning === 'characters'" :preview="foundationGenerationPreview" label="人物名单"/)
})
