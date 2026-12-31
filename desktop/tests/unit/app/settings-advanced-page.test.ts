import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import {
  categoryForSettingsSection,
  firstSettingsSection,
  normalizeSettingsSectionId,
  searchSettingsSections,
  settingsCategories,
  settingsSections
} from '../../../src/renderer/app/services/settings-navigation'
/**
 * 「高级」分类曾把「联网采风」与「关于岚笺」拆成两个子页；现在合并成单页，
 * 一页里两张独立功能卡，旧定位仍要落到这页上。
 */
const renderer = (path: string) => readFileSync(new URL(`../../../src/renderer/${path}`, import.meta.url), 'utf8')
const workbench = renderer('app/components/SettingsWorkbench.vue')
const navigationActions = renderer('app/composables/create-navigation-actions.js')

test('the advanced category is a single page instead of two subpages', () => {
  const advanced = settingsCategories.find((category) => category.id === 'advanced')
  assert.ok(advanced, 'advanced category must exist')
  assert.deepEqual([...advanced.sections], ['advanced'])
  assert.deepEqual(settingsSections.filter((section) => (section.id as string) === 'research' || (section.id as string) === 'about'), [])
  assert.equal(firstSettingsSection('advanced'), 'advanced')
  assert.equal(categoryForSettingsSection('advanced').id, 'advanced')
})

test('legacy research and about destinations still land on the advanced page', () => {
  assert.equal(normalizeSettingsSectionId('research'), 'advanced')
  assert.equal(normalizeSettingsSectionId('about'), 'advanced')
  assert.equal(normalizeSettingsSectionId('appearance'), 'appearance')
  assert.equal(categoryForSettingsSection('research').id, 'advanced')
  assert.equal(categoryForSettingsSection('about').id, 'advanced')
  assert.ok(navigationActions.includes('normalizeSettingsSectionId(id)'), 'settings navigation must normalise legacy section ids')
})

test('searching the old subpage names finds the single advanced page', () => {
  for (const term of ['联网采风', '关于岚笺', '方舟', '隐私', '许可']) {
    assert.deepEqual(searchSettingsSections(term).map((item) => item.id), ['advanced'], term)
  }
  assert.deepEqual(searchSettingsSections('', 'advanced').map((item) => item.id), ['advanced'])
})

test('the advanced category is reachable in one click from the settings navigation', () => {
  assert.equal(firstSettingsSection('advanced'), 'advanced')
  assert.equal(categoryForSettingsSection('advanced').id, 'advanced')
  assert.deepEqual(searchSettingsSections('', 'advanced').map((section) => section.id), ['advanced'])
})
test('the advanced page renders the research card and the about card together', () => {
  assert.equal((workbench.match(/settingsSection === 'advanced'/g) || []).length, 2)
  assert.ok(!/settingsSection === '(research|about)'/.test(workbench), 'research/about must no longer be separate pages')
  const researchCard = workbench.indexOf('data-testid="settings-page-research"')
  const aboutCard = workbench.indexOf('data-testid="settings-page-about"')
  assert.ok(researchCard > 0 && aboutCard > researchCard, 'research card stays first, about card follows it')
  // The merged page keeps the original research controls and the about content.
  assert.ok(workbench.includes('researchSettings.baseUrl'))
  assert.ok(workbench.includes('researchSettings.apiKey'))
  // 联网模型不再是本地写死的候选：展开下拉时读取接口返回的模型列表。
  assert.ok(workbench.includes('v-for="option in researchModelOptions"'), '联网模型渲染接口返回的模型列表')
  assert.ok(workbench.includes('@pointerdown="loadResearchModels"'), '展开下拉时自动读取模型列表')
  assert.ok(workbench.includes('research.listModels'), '模型列表走 research:list-models')
  assert.ok(workbench.includes('@click="saveResearchSettings"'))
  assert.ok(workbench.includes('版本 {{ appVersion'), 'the about card still shows the app version')
})

test('opening the advanced page loads the app version', () => {
  assert.ok(
    navigationActions.includes("if (id === 'advanced' && !ports.appVersion.value)"),
    'selectSettingsSection must load appVersion for the advanced page'
  )
  assert.ok(navigationActions.includes('ports.desktop.app.version()'))
})

test('the settings sidebar only lists search hits, not the category cards', () => {
  const explorer = readFileSync(new URL('../../../src/renderer/app/components/WorkspaceExplorer.vue', import.meta.url), 'utf8')
  // 非搜索状态不再渲染分类卡片与分类标题；搜索时才列出命中项与「搜索结果」标题。
  assert.ok(!explorer.includes('settingsSectionListVisible'), '不再按分类隐藏/显示子页列表')
  assert.match(explorer, /<template v-if="settingsSearch">[\s\S]{0,400}settings-category-heading/)
  assert.match(explorer, /<span>搜索结果<\/span><small>找到 \{\{ settingsSearchResults\.length \}\} 项设置<\/small>/)
  assert.match(explorer, /<p v-if="!settingsSearchResults\.length" class="settings-search-empty">/)
  assert.ok(explorer.includes('settings-nav-${item.id}'), 'search hits must still render as clickable settings items')
  assert.ok(explorer.includes('placeholder="搜索设置项"'), '设置搜索框保留')
  assert.ok(explorer.includes('<span>设置</span>'), '「设置」标题保留')
})
