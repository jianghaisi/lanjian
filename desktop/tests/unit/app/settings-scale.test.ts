import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

/**
 * 作品内设置页必须共用同一套排版刻度：`--form-text` / `--form-help` /
 * `--form-heading` / `--form-control-height` / `--radius-panel`。
 * 这些断言锁住「不再硬编码字号与控件高度」，避免以后又各自写死像素。
 */
const renderer = (path: string) => readFileSync(new URL(`../../../src/renderer/${path}`, import.meta.url), 'utf8')

const SETTINGS_COMPONENTS = [
  'app/components/SettingsWorkbench.vue',
  'app/components/SoundPreferences.vue',
  'features/writing-plugins/components/WritingPluginSettings.vue',
  'features/models/components/ModelConnectionsSettings.vue'
]

/** The scoped style block only; templates legitimately carry pixel sizes in SVG. */
function styleBlock(source: string) {
  const start = source.indexOf('<style')
  const end = source.lastIndexOf('</style>')
  assert.ok(start >= 0 && end > start, 'component must carry a style block')
  return source.slice(start, end)
}

/** Split into single-line rules so each declaration can be judged by its selector. */
function rules(style: string) {
  return style
    .split(/\n/)
    .flatMap(line => line.split('}').map(part => `${part}}`))
    .filter(rule => rule.includes('{'))
    .map(rule => ({ selector: rule.slice(0, rule.indexOf('{')).trim(), body: rule.slice(rule.indexOf('{')) }))
}

const CONTROL = /(^|[\s,>~+])(select|input|button|textarea)\b/

test('settings pages use the shared form scale instead of hardcoded font sizes', () => {
  for (const path of SETTINGS_COMPONENTS) {
    const source = renderer(path)
    const style = styleBlock(source)
    assert.ok(style.includes('var(--form-'), `${path} must adopt the shared --form-* scale`)
    for (const rule of rules(style)) {
      assert.ok(!/font(-size)?:\s*[0-9.]+px/.test(rule.body), `${path} hardcodes a font size: ${rule.selector} ${rule.body.slice(0, 80)}`)
    }
  }
})

test('settings pages use the shared control height instead of hardcoded pixel heights', () => {
  for (const path of SETTINGS_COMPONENTS) {
    const style = styleBlock(renderer(path))
    for (const rule of rules(style)) {
      // Decorative pseudo-elements (underlines, status dots) are not form controls.
      if (/::(before|after)/.test(rule.selector)) continue
      if (!CONTROL.test(rule.selector)) continue
      assert.ok(!/(^|[;{\s])(min-)?(block-size|height):\s*[0-9.]+px/.test(rule.body), `${path} hardcodes a control height: ${rule.selector} ${rule.body.slice(0, 80)}`)
    }
  }
})

test('settings pages use the shared panel radius, keeping only fully rounded pills', () => {
  for (const path of SETTINGS_COMPONENTS) {
    const style = styleBlock(renderer(path))
    for (const match of style.matchAll(/border-radius:\s*([0-9]+)px/g)) {
      assert.equal(match[1], '999', `${path} hardcodes a panel radius: ${match[0]}`)
    }
  }
})

test('settings pages never use the ambiguous --color-paper token', () => {
  for (const path of SETTINGS_COMPONENTS) {
    assert.ok(!styleBlock(renderer(path)).includes('var(--color-paper)'), `${path} must not use --color-paper (canvas in one skin, surface-raised in another)`)
  }
})

test('the shared form scale is still defined for every skin', () => {
  const tokens = readFileSync(new URL('../../../src/renderer/assets/narrative-tokens.css', import.meta.url), 'utf8')
  for (const token of ['--form-text', '--form-help', '--form-heading', '--form-control-height', '--radius-panel']) {
    assert.ok(tokens.includes(`${token}:`), `${token} must stay defined in narrative-tokens.css`)
  }
})

test('settings entry points keep their data-testid contract', () => {
  const expectations: Array<[string, string[]]> = [
    ['app/components/SettingsWorkbench.vue', ['settings-page-context-budget', 'settings-page-writing-preferences', 'settings-page-about', 'settings-page-research', 'prompt-workshop']]
  ]
  for (const [path, ids] of expectations) {
    const source = renderer(path)
    for (const id of ids) assert.ok(source.includes(id), `${path} must keep data-testid ${id}`)
  }
})
