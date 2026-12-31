import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'

/**
 * 交互态（hover / 选中 / 激活）必须跟随主题主色。
 * 背景：调色板里的 `coral` 槽位在每个主题里都是粉红，`gold` 在多个主题里也是玫红；
 * 交互态一旦引用它们，就会出现「切到哪个主题，鼠标一放上去都变粉红」。
 * 这些断言把交互态钉在主题主色 `--jade` 上。
 */
const renderer = (path: string) => readFileSync(new URL(`../../../src/renderer/${path}`, import.meta.url), 'utf8')
const assetsDir = new URL('../../../src/renderer/assets/', import.meta.url)
const assetFiles = readdirSync(assetsDir).filter(name => name.endsWith('.css'))

/** 选中/激活/悬停这类交互状态的选择器片段。 */
const INTERACTION = /(:hover|\[aria-current|\[aria-selected|\[aria-pressed|\.selected\b|\.active\b)/

test('interaction states never paint with the pink coral slot', () => {
  const offenders: string[] = []
  for (const file of assetFiles) {
    const source = renderer(`assets/${file}`)
    for (const line of source.split('\n')) {
      if (!line.includes('var(--studio-coral)')) continue
      if (!INTERACTION.test(line)) continue
      offenders.push(`${file}: ${line.trim().slice(0, 140)}`)
    }
  }
  assert.deepEqual(offenders, [], `interaction states must use the theme accent, not --studio-coral:\n${offenders.join('\n')}`)
})

test('interaction states never paint with the palette gold slot', () => {
  const offenders: string[] = []
  for (const file of assetFiles) {
    const source = renderer(`assets/${file}`)
    for (const line of source.split('\n')) {
      if (!line.includes('var(--gold)')) continue
      if (!/:hover/.test(line)) continue
      offenders.push(`${file}: ${line.trim().slice(0, 140)}`)
    }
  }
  assert.deepEqual(offenders, [], `hover states must use the theme accent, not --gold:\n${offenders.join('\n')}`)
})

test('the chapter row hover follows the theme instead of a fixed white overlay', () => {
  const css = renderer('assets/desktop.css')
  const rule = css.match(/\.tree-item:hover,\s*\n\.tree-project:hover \{\s*\n\s*background: ([^;]+);/)
  assert.ok(rule, 'the tree hover rule must exist')
  assert.equal(rule[1].trim(), 'var(--jade-wash)', 'chapter/tree hover must use the theme wash')
})

test('the chapter row selection marker follows the theme accent', () => {
  const css = renderer('assets/studio-surface-refinements.css')
  const rule = css.match(/\.chapter-tree-row\.selected \{[^}]*\}/)
  assert.ok(rule, 'the selected chapter row rule must exist')
  assert.ok(rule[0].includes('var(--jade)'), 'the selected chapter marker must use --jade')
  assert.ok(!rule[0].includes('--studio-coral'), 'the selected chapter marker must not use the pink slot')
})

test('hover backgrounds never fall back to hardcoded colours', () => {
  // world-map.css 是一块自成一体的地图画布（自带浅/深两套配色），单独维护。
  const allow = new Set(['world-map.css'])
  const block = (source: string, open: number) => {
    let depth = 0
    for (let index = open; index < source.length; index++) {
      if (source[index] === '{') depth++
      else if (source[index] === '}') {
        depth--
        if (depth === 0) return source.slice(open + 1, index)
      }
    }
    return ''
  }
  const offenders: string[] = []
  for (const file of assetFiles) {
    if (allow.has(file)) continue
    const source = renderer(`assets/${file}`)
    for (const match of source.matchAll(/:hover/g)) {
      const open = source.indexOf('{', match.index!)
      if (open < 0) continue
      const body = block(source, open)
      for (const decl of body.matchAll(/background(?:-color)?\s*:\s*([^;]+);/g)) {
        const value = decl[1]
        if (!/#[0-9a-fA-F]{3,8}\b|rgba?\(/.test(value)) continue
        offenders.push(`${file}: background: ${value.trim()}`)
      }
    }
  }
  assert.deepEqual(offenders, [], `hover backgrounds must use theme tokens:\n${offenders.join('\n')}`)
})

test('the primary action takes the palette main tone, not the crimson slot', () => {
  const source = renderer('app/composables/theme-palettes.ts')
  assert.ok(source.includes("'--studio-action': colors.jade,"), 'primary action must map to the palette jade tone')
  assert.ok(source.includes("'--studio-action-hover': colors.jadeDeep,"), 'primary action hover must map to the palette jade deep tone')
  assert.ok(!source.includes("'--studio-action': colors.gold,"), 'primary action must not fall back to the palette gold slot')
})
