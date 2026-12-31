import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'

const renderer = (path: string) => readFileSync(new URL(`../../../src/renderer/${path}`, import.meta.url), 'utf8')

test('settings workbench locks a single four-level sans-serif typography scale', () => {
  const workbenchCss = renderer('assets/astryx-vscode-workbench.css')
  assert.ok(workbenchCss.includes('--settings-title-size: 1rem;'), 'L1 page heading must be 1rem (16px)')
  assert.ok(workbenchCss.includes('--form-heading: 0.875rem;'), 'L2 card heading must be 0.875rem (14px)')
  assert.ok(workbenchCss.includes('--form-text: 0.8125rem;'), 'L3 label/control text must be 0.8125rem (13px)')
  assert.ok(workbenchCss.includes('--form-help: 0.75rem;'), 'L4 helper/meta text must be 0.75rem (12px)')
  assert.ok(workbenchCss.includes('--form-control-height: 2rem;'), 'unified control height must be 2rem (32px)')
  assert.ok(workbenchCss.includes('--radius-panel: 0.375rem;'), 'unified card radius must be 0.375rem (6px)')

  const catalogPicker = renderer('features/models/components/ModelCatalogPicker.vue')
  assert.ok(!catalogPicker.includes('var(--serif)'), 'teleported model catalog picker must not mix serif headings')
  assert.ok(!/font(-size)?:\s*(9|10|11|15|18)px/.test(catalogPicker), 'model catalog picker must not use outlier pixel font sizes')
})

test('Magpie-style API providers pool offers one-click vendor presets, endpoint copy, and horizontal routing bindings', () => {
  const connections = renderer('features/models/components/ModelConnectionsSettings.vue')
  for (const presetId of [
    'deepseek',
    'siliconflow',
    'openrouter',
    'gemini',
    'anthropic',
    'openai',
    'moonshot',
    'zhipu',
    'dashscope',
    'ark',
    'minimax',
    'fastaitoken',
    'ollama',
    'lmstudio',
    'custom'
  ]) {
    assert.ok(connections.includes(`id: '${presetId}'`), `VENDOR_PRESETS must include ${presetId}`)
  }
  assert.ok(connections.includes('provider-preset-${preset.id}'), 'preset chips must expose testable data-testid')
  assert.ok(connections.includes('data-testid="copy-connection-endpoint"'), 'inspector must expose copyable endpoint bar')
  assert.ok(connections.includes('class="magpie-provider-shell"'), 'providers pool must use Magpie master-detail shell')

  const routing = renderer('features/models/components/ModelRoutingForm.vue')
  assert.ok(routing.includes('class="magpie-binding-bar"'), 'task routing must render horizontal Provider -> Model binding bar')
  assert.ok(routing.includes('把统一选择复制到四项任务'), 'task copy action must remain intact')
})
