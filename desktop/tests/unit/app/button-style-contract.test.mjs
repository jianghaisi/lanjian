import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import postcss from 'postcss'

const asset = name => readFileSync(new URL(`../../../src/renderer/assets/${name}`, import.meta.url), 'utf8')
const controls = postcss.parse(asset('ui-controls.css'))
const settings = postcss.parse(asset('studio-settings-paper.css'))

function rootValue(name) {
  const matches = []
  controls.walkRules(':root', rule => rule.walkDecls(name, decl => matches.push(decl.value)))
  return matches
}

test('primary hover tokens have one light-jade definition and keep deep-jade text', () => {
  for (const name of ['--btn-primary-hover', '--btn-primary-hover-strong', '--btn-primary-hover-soft']) {
    const values = rootValue(name)
    assert.equal(values.length, 1, `${name} must not be overridden later in :root`)
    assert.match(values[0], /var\(--jade\).*var\(--surface-raised\)/)
  }
  const darkRules = []
  controls.walkRules(':root[data-theme=moye]', rule => darkRules.push(rule))
  assert.equal(darkRules.length, 1, 'dark themes need their own lighter hover contrast')
  for (const name of ['--btn-primary-hover', '--btn-primary-hover-strong', '--btn-primary-hover-soft']) {
    const values = []
    darkRules[0].walkDecls(name, decl => values.push(decl.value))
    assert.equal(values.length, 1, `${name} must also be defined once for dark themes`)
    assert.match(values[0], /var\(--jade\).*var\(--surface-raised\)/)
  }
  const hoverColors = []
  controls.walkRules(rule => {
    if (rule.selector.includes('.ui-btn--primary:hover')) {
      rule.walkDecls('color', decl => hoverColors.push(decl.value))
    }
  })
  assert.ok(hoverColors.length > 0)
  assert.ok(hoverColors.every(value => value === 'var(--btn-primary-ink)'))
  assert.equal(rootValue('--btn-primary-ink')[0], 'var(--jade-deep)')
})

test('settings input metrics do not override the button contract', () => {
  const inputMetrics = []
  settings.walkRules(rule => {
    if (rule.selector.includes('.settings-card') && rule.selector.includes('.settings-page-section')) {
      rule.walkDecls('border-radius', decl => inputMetrics.push(rule.selector))
    }
  })
  assert.ok(inputMetrics.length > 0)
  assert.ok(inputMetrics.every(selector => !selector.includes('button.control-button') && !selector.includes('button.archive-action')))
  const actionRules = []
  controls.walkRules(rule => {
    if (rule.selector.includes('.settings-editor.settings-page') && rule.selector.includes('button.control-button')) actionRules.push(rule)
  })
  assert.ok(actionRules.some(rule => rule.nodes.some(decl => decl.prop === 'height' && decl.value === 'var(--btn-h-md)')))
  assert.ok(actionRules.some(rule => rule.nodes.some(decl => decl.prop === 'border-radius' && decl.value === 'var(--btn-radius)')))
})
