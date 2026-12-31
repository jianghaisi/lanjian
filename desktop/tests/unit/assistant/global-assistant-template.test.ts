import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { compileScript, parse } from '@vue/compiler-sfc'

test('global assistant template parses and compiles with its composer toolbar', async () => {
  const filename = new URL('../../../src/renderer/features/assistant/components/GlobalAssistantHost.vue', import.meta.url)
  const source = await readFile(filename, 'utf8')
  const { descriptor, errors } = parse(source, { filename: filename.pathname })

  assert.deepEqual(errors, [], 'The assistant template must have balanced tags')
  assert.doesNotThrow(() => compileScript(descriptor, {
    id: 'global-assistant-template-regression',
    inlineTemplate: true,
  }))
  assert.match(source, /data-testid="assistant-field-task-status"/)
  assert.match(source, /assistant-chat-message assistant assistant-task-status-card/)
  assert.match(source, /暂无新进展，状态待核实/)
  assert.match(source, /正在停止…/)
  assert.doesNotMatch(source, /取回原要求/)
  assert.doesNotMatch(source, /assistant-recovery-guidance/)
})
