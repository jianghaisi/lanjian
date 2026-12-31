import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import {
  defaultSectionForScope,
  searchSettingsCards,
  sectionMatchesScope,
  settingsCardCatalog
} from '../../../src/renderer/app/services/settings-navigation'

const renderer = (path: string) => readFileSync(new URL(`../../../src/renderer/${path}`, import.meta.url), 'utf8')

test('composite search inputs inside settings carry bare-input reset without double borders', () => {
  const workbench = renderer('app/components/SettingsWorkbench.vue')
  const modelStore = renderer('features/models/components/LocalModelStore.vue')
  const css = renderer('assets/astryx-vscode-workbench.css')

  assert.ok(workbench.includes('class="vsc-bare-search-input"'), 'settings search input must opt into bare-input style')
  assert.ok(modelStore.includes('class="vsc-bare-search-input"'), 'model store search input must opt into bare-input style')
  assert.ok(
    css.includes(":not(.vsc-bare-search-input)"),
    'global settings input border rule must exclude bare search inputs'
  )
  assert.ok(
    css.includes('.vsc-settings-search-bar > input') && css.includes('border: 0 !important'),
    'composite search bar inner input must enforce zero inner border'
  )
  assert.ok(
    css.includes('.vsc-settings-workbench.settings-editor') && css.includes('border-inline: 0 !important'),
    'legacy .settings-editor double side frame must be neutralised'
  )
})

test('settings scope tabs replace ambiguous "用户全局设置" pills with clickable VS Code scope tabs', () => {
  const workbench = renderer('app/components/SettingsWorkbench.vue')
  const shell = renderer('app/AppShell.vue')
  const connections = renderer('features/models/components/ModelConnectionsSettings.vue')

  for (const source of [workbench, shell, connections]) {
    assert.ok(!source.includes('用户全局设置'), 'ambiguous "用户全局设置" jargon must be removed')
  }

  assert.ok(workbench.includes('data-testid="settings-scope-tab-global"'), 'global scope tab must exist')
  assert.ok(workbench.includes('data-testid="settings-scope-tab-book"'), 'book scope tab must exist')
  assert.ok(workbench.includes('data-testid="settings-scope-explanation"'), 'inline scope explanation must exist')
  assert.ok(workbench.includes('通用设置'), 'global scope tab uses plain Chinese "通用设置"')
  assert.ok(workbench.includes('当前作品设置'), 'book scope tab uses plain Chinese "当前作品设置"')
})

test('card-level settings search locates concrete inner cards across both global and book scopes', () => {
  assert.ok(settingsCardCatalog.length >= 20, 'card catalog must index all major settings cards')

  const cases: Array<[string, 'global' | 'book', string, string]> = [
    ['音效', 'global', 'appearance', 'sound-preferences'],
    ['壁纸', 'global', 'appearance', 'appearance-backdrop-settings'],
    ['字号', 'global', 'appearance', 'appearance-reading-settings'],
    ['语音 Skydive', 'global', 'advanced', 'settings-page-mcp-voice'],
    ['联网采风', 'global', 'advanced', 'settings-page-research'],
    ['从备份包恢复', 'global', 'project', 'workspace-restore-global-card'],
    ['自动保存', 'book', 'writing', 'settings-page-autosave-preferences'],
    ['提示词', 'book', 'prompts', 'prompt-workshop'],
    ['导出 阅读稿', 'book', 'project', 'workspace-backup-section'],
    ['300K', 'book', 'context', 'settings-page-context-budget']
  ]

  for (const [query, expectedScope, expectedSection, expectedTestId] of cases) {
    const hits = searchSettingsCards(query)
    assert.ok(
      hits.some(hit => hit.scope === expectedScope && hit.sectionId === expectedSection && hit.testId === expectedTestId),
      `query "${query}" should match ${expectedScope}/${expectedSection}/${expectedTestId}, got ${JSON.stringify(hits.map(h => h.id))}`
    )
  }

  // Specific card keywords must isolate only the matching card, not every sibling card on the same section page
  assert.deepEqual(
    searchSettingsCards('音效').map(hit => hit.testId),
    ['sound-preferences'],
    'searching "音效" must isolate only sound-preferences instead of matching every appearance card'
  )
  assert.deepEqual(
    searchSettingsCards('壁纸').map(hit => hit.testId),
    ['appearance-backdrop-settings'],
    'searching "壁纸" must isolate only appearance-backdrop-settings'
  )
})

test('scope matching and default scope transitions route cleanly', () => {
  assert.equal(sectionMatchesScope('appearance', 'global'), true)
  assert.equal(sectionMatchesScope('appearance', 'book'), false)
  assert.equal(sectionMatchesScope('routing', 'book'), true)
  assert.equal(sectionMatchesScope('routing', 'global'), false)
  assert.equal(sectionMatchesScope('project', 'global'), true)
  assert.equal(sectionMatchesScope('project', 'book'), true)

  assert.equal(defaultSectionForScope('book', 'connection'), 'routing')
  assert.equal(defaultSectionForScope('global', 'routing'), 'connection')
  assert.equal(defaultSectionForScope('global', 'writing'), 'appearance')
  assert.equal(defaultSectionForScope('book', 'project'), 'project')
})
