import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { parse } from '@vue/compiler-sfc'

const root = new URL('../../../src/renderer/', import.meta.url)
const read = (path: string) => readFile(new URL(path, root), 'utf8')

function returnedNames(source: string, functionName: string): Set<string> {
  const start = source.indexOf(`function ${functionName}`)
  assert.notEqual(start, -1, `${functionName} must be declared`)
  const returnAt = source.indexOf('\n  return {', start)
  assert.notEqual(returnAt, -1, `${functionName} must return actions`)
  const end = source.indexOf('\n  }', returnAt)
  assert.notEqual(end, -1, `${functionName} return object must close`)
  return new Set(source.slice(returnAt, end).match(/[A-Za-z_$][\w$]*/g) || [])
}

test('planning selection handlers are returned by the action factory and forwarded by controller', async () => {
  const [actions, controller, state] = await Promise.all([
    read('features/planning/composables/create-generation-actions.js'),
    read('app/use-workspace-controller.js'),
    read('features/planning/composables/create-workspace-state.js')
  ])
  for (const name of ['chooseTotalOutlineDraft', 'requestPlanningChapterDetail', 'choosePlanningChapterDetail']) {
    assert.ok(actions.includes(`function ${name}(`), `${name} action exists`)
    assert.ok(actions.slice(actions.lastIndexOf('\n  return {')).includes(name), `${name} is returned by createPlanningGenerationActions`)
    assert.ok(controller.includes(`    ${name},`), `${name} is destructured from the planning generation factory`)
    assert.ok(controller.slice(controller.lastIndexOf('\n  return {')).includes(name), `${name} is exposed on useWorkspaceController`)
  }
  assert.ok(state.includes('const chapterDetailChoice = ref(null)'), 'chapter detail choice state is owned by planning state')
})

test('shell-only foundation choices are merged into workspace and invoked by the shared choice dialogs', async () => {
  const [shell, composable, dialogs] = await Promise.all([
    read('app/AppShell.vue'), read('app/composables/use-shell-ai-task-dialogs.ts'), read('app/components/AppAiTaskDialogs.vue')
  ])
  assert.match(shell, /Object\.assign\(workspace, shellAiTasks\)/)
  assert.match(composable, /function chooseWorldViewDraft\(/)
  assert.match(composable, /function chooseCharacterDraft\(/)
  assert.match(composable, /return \{[\s\S]*chooseWorldViewDraft,[\s\S]*chooseCharacterDraft/)
  assert.match(dialogs, /@choose="chooseWorldViewDraft"/)
  assert.match(dialogs, /@choose="chooseCharacterDraft"/)
})

test('detailed volume job is connected to the shared AI task dialog with progress and stop/background actions', async () => {
  const [shell, composable, dialogs, controls] = await Promise.all([
    read('app/AppShell.vue'), read('app/composables/use-shell-ai-task-dialogs.ts'),
    read('app/components/AppAiTaskDialogs.vue'), read('features/planning/components/VolumeGenerationControls.vue')
  ])
  assert.match(shell, /Object\.assign\(workspace, shellAiTasks\)/)
  assert.match(composable, /volumeGenerationJob = computed\(\(\) => volumeGeneration\?\.job\?\.value/)
  assert.match(composable, /cancelVolumeGeneration\(\)/)
  assert.match(dialogs, /<AiTaskDialog[^>]*test-id="volume-outline-task-modal"/)
  assert.match(dialogs, /:view="volumeGenerationTaskView"/)
  assert.match(dialogs, /@cancel="cancelVolumeGeneration"/)
  assert.match(dialogs, /@background="backgroundVolumeGeneration"/)
  assert.doesNotMatch(controls, /逐卷生成中：.*停止生成/)
})

test('generation prompts are connected to job completion and never skip directly from chapter plans into factual timeline', async () => {
  const [volumeGeneration, foundation, extraction] = await Promise.all([
    read('features/planning/composables/use-volume-generation.js'),
    read('features/worldbuilding/composables/create-foundation-actions.js'),
    read('../main/modules/timeline/application/prose-event-extraction-service.ts')
  ])
  // Detailed volume already persists through the planning package service; renderer polls that same job.
  assert.match(volumeGeneration, /volumeGenerationJob\(job\.value\.id\)/)
  assert.match(foundation, /saveGeneratedCharacters\(draft, mode, baseline, run, ownerBookId\)/)
  // A factual timeline extraction must continue to consume confirmed prose and evidence quotes.
  assert.match(extraction, /从本版正文提取实际发生的事件/)
  assert.match(extraction, /quotes 为 1 至 5 段连续原句/)
  assert.doesNotMatch(extraction, /从章纲生成.*正式纪事/)
})

test('the shared AI choice dialog forwards the selected option value', async () => {
  const source = await read('ui/UiChoiceDialog.vue')
  const { descriptor } = parse(source, { filename: 'UiChoiceDialog.vue' })
  assert.match(descriptor.scriptSetup?.content || '', /choose: \[value: T\]/)
  assert.match(descriptor.template?.content || '', /@click="emit\('choose', option\.value\)"/)
})
