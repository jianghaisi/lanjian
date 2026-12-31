import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

/**
 * 设置页所有模块共用同一张卡片与同一套标题层级，基准取自「主题配色」。
 * 这些断言锁住「新增模块必须挂 settings-card」，以及共享样式本身不被改散。
 */
const renderer = (path: string) => readFileSync(new URL(`../../../src/renderer/${path}`, import.meta.url), 'utf8')

/** 模板里的第一个元素即模块根元素。 */
function rootElement(source: string) {
  const start = source.indexOf('<template>')
  assert.ok(start >= 0, 'component must carry a template')
  const body = source.slice(start)
  const match = body.match(/<(?:section|div|article|form|fieldset)\b[^>]*>/)
  assert.ok(match, 'template must start with an element')
  return match[0]
}

const MODULES = [
  'app/components/SoundPreferences.vue',
  'app/components/ThemeSelector.vue',
  'app/components/AppearanceBackdropSettings.vue',
  'app/components/AppearanceMotionSettings.vue',
  'app/components/AppearanceAccentSettings.vue',
  'app/components/AppearanceFileSettings.vue',
  'app/components/AppearanceReadingSettings.vue',
  'features/models/components/LocalModelStore.vue',
  'features/models/components/ModelConnectionsSettings.vue',
  'features/writing-plugins/components/WritingPluginSettings.vue'
]

test('every settings module root carries the shared settings-card class', () => {
  for (const path of MODULES) {
    assert.ok(rootElement(renderer(path)).includes('settings-card'), `${path} root must carry settings-card`)
  }
})

test('the shared card keeps the 主题配色 metrics', () => {
  const css = renderer('assets/studio-settings-paper.css')
  const card = css.match(/:is\(\.settings-card,\.settings-page-section\)\s*\{[^}]*\}/)
  assert.ok(card, 'the shared card rule must exist')
  assert.ok(card[0].includes('border-radius:12px'), 'cards must keep the 12px radius')
  assert.ok(card[0].includes('border:1px solid var(--line)'), 'cards must keep a 1px hairline border')
  assert.ok(card[0].includes('--settings-card-padding,24px'), 'cards must keep 24px inner padding with a narrow-window override')
  assert.ok(card[0].includes('margin:0 0 16px'), 'cards must keep 16px spacing')
  assert.ok(card[0].includes('box-shadow:'), 'cards must keep a soft shadow')
})

test('settings headings share one hierarchy: 16px semibold with the accent bar', () => {
  const css = renderer('assets/studio-settings-paper.css')
  assert.ok(/font:600 16px\/1\.5 var\(--sans\)/.test(css), 'headings must be 600 16px sans')
  assert.ok(css.includes('border-inline-start:3px solid var(--settings-accent)'), 'headings must keep the 3px accent bar')
})

test('the old bordered fieldset/legend look is neutralised', () => {
  const css = renderer('assets/studio-settings-paper.css')
  assert.ok(/:where\(:root\[data-ui-style=spatial\] \.settings-page\) :where\(fieldset\)/.test(css), 'fieldsets must lose the bordered title form')
  assert.ok(/:where\(fieldset\)>legend/.test(css), 'legends must render as a normal heading row')
})

test('the backdrop module keeps a title row, aligned units and the empty state', () => {
  const source = renderer('app/components/AppearanceBackdropSettings.vue')
  const visual = renderer('app/components/AppearanceVisualSettings.vue')
  assert.match(source, /<section[^>]*aria-labelledby="appearance-backdrop-title"[^>]*>/, 'backdrop card keeps an accessible title')
  assert.ok(source.includes('<header class="appearance-card-heading"><h3 id="appearance-backdrop-title">背景图</h3>'), '背景图 belongs inside the card header')
  assert.match(source, /<header class="appearance-card-heading">[^\n]*data-testid="appearance-backdrop-follow"/, '跟随配色 must stay in the title row')
  assert.ok(source.includes('选择图片'), 'the empty state must offer 选择图片')
  assert.ok(visual.includes('min-inline-size:4.5rem;text-align:end'), 'slider units must stay right-aligned in a fixed column')
  assert.ok(visual.includes('grid-template-columns:5.5rem minmax(0,1fr) 4.5rem'), 'backdrop rows must share one label/control/value grid')
  assert.ok(visual.includes('.appearance-backdrop-controls{display:flex'), 'backdrop controls share one row')
})

test('appearance actions and headings remain inside their cards, not native legends', () => {
  for (const [name, label, action] of [
    ['Motion', '动效强度', ''],
    ['Accent', '配色微调', 'appearance-accent-follow'],
    ['File', '外观文件', 'appearance-reset-all'],
    ['Reading', '写作排版', 'appearance-reading-reset']
  ]) {
    const source = renderer(`app/components/Appearance${name}Settings.vue`)
    assert.match(source, new RegExp(`<section[^>]*aria-labelledby="appearance-${name.toLowerCase()}-title"[^>]*>`))
    const header = source.match(/<header class="appearance-card-heading">[^\n]*<\/header>/)?.[0]
    assert.ok(header, `${name} must have a card header`)
    assert.ok(header.includes(`<h3 id="appearance-${name.toLowerCase()}-title">${label}</h3>`), `${name} title belongs inside card`)
    if (action) assert.ok(header.includes(`data-testid="${action}"`), `${name} action belongs inside header`)
    assert.ok(!source.includes('<legend>'), `${name} should not place its title on a fieldset border`)
  }
  assert.ok(!renderer('app/components/AppearanceBackdropSettings.vue').includes('<legend>'))
  assert.ok(!renderer('app/components/AppearanceVisualSettings.vue').includes('.appearance-backdrop-block{padding-top:0'))
})

test('visual settings keep one component and card per feature', () => {
  const visual = renderer('app/components/AppearanceVisualSettings.vue')
  for (const name of ['Backdrop', 'Motion', 'Accent', 'File']) {
    assert.ok(visual.includes(`<Appearance${name}Settings`), `${name} must be a separate component`)
    assert.ok(rootElement(renderer(`app/components/Appearance${name}Settings.vue`)).includes('settings-card'))
  }
  assert.ok(!rootElement(visual).includes('settings-card'), 'the group must not wrap its cards in another card')
})

test('the split appearance cards keep the shared global styles', () => {
  const visual = renderer('app/components/AppearanceVisualSettings.vue')
  const style = visual.slice(visual.indexOf('<style'))
  assert.ok(style.startsWith('<style>'), 'the appearance styles must stay global; a scoped block cannot reach the split cards')
  assert.ok(!/legend\{[^}]*font:/.test(style), 'the legend row must not override the shared 16px heading metrics')
})

test('the settings search box is a div wrapper so the clear button is not swallowed by a label', () => {
  const explorer = renderer('app/components/WorkspaceExplorer.vue')
  assert.ok(explorer.includes('<div class="settings-search"'), 'settings search must not be a <label>')
  assert.ok(!explorer.includes('<label class="settings-search"'), 'a <label> wrapper would trigger label activation on the clear button')
  assert.ok(explorer.includes('aria-label="清空设置搜索"'), 'the clear button must keep its own accessible name')
})
