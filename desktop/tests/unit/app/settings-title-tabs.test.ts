import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { settingsSectionTabs, searchSettingsSections } from '../../../src/renderer/app/services/settings-navigation'

/**
 * 纯单窗口 VS Code 工作台布局下，模拟浮动窗口标题栏（WindowChrome）已彻底下线；
 * 设置中心标签页统一由 SettingsWorkbench 内容区标题行（settings-section-tab-*）直接渲染，
 * 口径继续由 settingsSectionTabs 唯一提供。
 */
const renderer = (path: string) => readFileSync(new URL(`../../../src/renderer/${path}`, import.meta.url), 'utf8')
const shell = renderer('app/AppShell.vue')
const workbench = renderer('app/components/SettingsWorkbench.vue')

test('the shared tab helper filters and orders the category sections', () => {
  assert.deepEqual(settingsSectionTabs('common').map((section) => section.id), ['appearance'])
  assert.deepEqual(settingsSectionTabs('common').map((section) => section.label), ['外观与画面'])
  assert.deepEqual(settingsSectionTabs('ai').map((section) => section.id), ['connection', 'routing', 'local-models', 'context'])
  assert.deepEqual(settingsSectionTabs('writing').map((section) => section.id), ['writing', 'prompts'])
  assert.deepEqual(settingsSectionTabs('data').map((section) => section.id), ['project'])
  assert.deepEqual(settingsSectionTabs('advanced').map((section) => section.id), ['advanced'])
  assert.deepEqual(settingsSectionTabs('unknown'), [])
  for (const category of ['common', 'ai', 'writing', 'data', 'advanced']) {
    assert.deepEqual(
      settingsSectionTabs(category).map((section) => section.id).sort(),
      searchSettingsSections('', category).map((section) => section.id).sort(),
      category
    )
  }
})

test('single-window shell mounts zero WindowChrome headers and SettingsWorkbench owns section tabs', () => {
  assert.equal((shell.match(/<WindowChrome\b/g) || []).length, 0, '单窗工作台壳层不再挂载任何模拟浮动窗标题栏')
  assert.ok(
    workbench.includes("import { settingsCategories, settingsSectionTabs as tabsForSettingsCategory } from '../services/settings-navigation'"),
    'SettingsWorkbench 复用 settingsSectionTabs 口径'
  )
  assert.match(
    workbench,
    /const settingsSectionTabs = computed\(\(\) => (settingsSection\.value === 'story' \? \[\] : )?tabsForSettingsCategory\(activeSettingsCategory\.value\.id\)\)/,
    '内容区标签由同一份 settingsSectionTabs 计算'
  )
  assert.ok(workbench.includes(':data-testid="`settings-section-tab-${tab.id}`"'))
})
