import test from 'node:test'
import { readAppShellSource } from '../../helpers/app-shell-source'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

/**
 * 设置界面必须统一使用主题令牌配色（`--color-*` / `--surface*` / `--line*` / `--ink`
 * / `--muted` / `--jade`），不再各自写死十六进制颜色。设置主体（外观、主题、声音、
 * 写作组合）原本就是 0 处硬编码色值，这些断言把这个状态固定下来。
 *
 * 插件市场已从设置页移到顶栏，因此入口相关的契约也在这里锁住。
 */
const renderer = (path: string) => readFileSync(new URL(`../../../src/renderer/${path}`, import.meta.url), 'utf8')

/** 只检查 scoped style 块；模板里的 SVG 允许写死颜色。 */
function styleBlock(source: string) {
  const start = source.indexOf('<style')
  const end = source.lastIndexOf('</style>')
  assert.ok(start >= 0 && end > start, 'component must carry a style block')
  return source.slice(start, end)
}

const hexes = (source: string) => [...styleBlock(source).matchAll(/#[0-9a-fA-F]{3,8}\b/g)].map(m => m[0])

/** 已完成令牌化的设置面板：任何新增硬编码色值都会失败。 */
const TOKENIZED = [
  'app/components/SettingsWorkbench.vue',
  'app/components/SoundPreferences.vue',
  'app/components/ThemeSelector.vue',
  'features/writing-plugins/components/WritingPluginSettings.vue',
  'features/writing-plugins/components/PluginMarket.vue',
  'features/writing-plugins/components/PersonalPlugins.vue',
  'features/models/components/LocalModelStore.vue',
  'features/models/components/ModelConnectionsSettings.vue'
]

test('settings panels carry no hardcoded hex colours', () => {
  for (const path of TOKENIZED) {
    const found = hexes(renderer(path))
    assert.deepEqual(found, [], `${path} hardcodes colours: ${found.join(' ')}`)
  }
})


test('settings panels rely on the shared theme token families', () => {
  for (const path of TOKENIZED) {
    const style = styleBlock(renderer(path))
    assert.ok(style.includes('var(--'), `${path} must use theme tokens`)
  }
})

test('the theme token families stay defined for every skin', () => {
  const tokens = readFileSync(new URL('../../../src/renderer/assets/narrative-tokens.css', import.meta.url), 'utf8')
  for (const token of ['--color-ink', '--color-surface', '--color-line', '--color-jade', '--color-danger']) {
    assert.ok(tokens.includes(`${token}:`), `${token} must stay defined in narrative-tokens.css`)
  }
})

test('the plugin market left the settings navigation', () => {
  const navigation = readFileSync(new URL('../../../src/renderer/app/services/settings-navigation.ts', import.meta.url), 'utf8')
  assert.ok(!/['"]plugins['"]/.test(navigation), 'settings-navigation.ts must not expose a plugins section')
  const workbench = renderer('app/components/SettingsWorkbench.vue')
  assert.ok(!workbench.includes('WritingPluginSettings'), 'SettingsWorkbench must not render the plugin settings page')
})

test('the plugin market opens from the top bar as its own page, not a dialog', async () => {
  const shell = await readAppShellSource()
  assert.ok(shell.includes('data-testid="open-plugin-market"'), 'top bar must expose the plugin market entry')
  assert.ok(shell.includes('data-testid="plugin-market-page"'), 'the market needs its own page host')
  assert.ok(!shell.includes('data-testid="plugin-market-dialog"'), '插件市场和知识库一样是独立页面，不再是对话框')
  assert.ok(
    shell.includes('initial-section="discover"') || shell.includes('initial-section="market"'),
    'the page must open on the discover/market section'
  )
  // 顶栏一级入口再点一次要能关闭；作品首页是导航，不参与这个开关。
  assert.ok(shell.includes('@click="togglePluginMarket"'), 'the market entry must toggle')
  assert.ok(shell.includes('@click="toggleInspiration"'), 'the knowledge entry must toggle')
  assert.ok(shell.includes('@click="toggleSettings"'), 'the settings entry must toggle')
  assert.ok(!shell.includes('<BookHome'), '纯单窗工作台不再挂载海报式作品首页')
  assert.ok(!shell.includes('<GroupChatWorkspace'), '纯单窗工作台已下线多虚拟角色群聊 UI')
})

test('the plugin settings page still supports every section', () => {
  const settings = renderer('features/writing-plugins/components/WritingPluginSettings.vue')
  assert.ok(settings.includes('initialSection'), 'WritingPluginSettings must accept initialSection')
  for (const section of ['library', 'installed', 'market', 'personal']) {
    assert.ok(settings.includes(`'${section}'`), `WritingPluginSettings must keep the ${section} section`)
  }
})
