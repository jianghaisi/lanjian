// Copyright (c) 2026 左岚. All rights reserved.
// audit-button-styles.mjs - 按钮样式一致性审计（只读）。
//
// 用法：
//   node scripts/audit-button-styles.mjs                 # 打印摘要
//   node scripts/audit-button-styles.mjs --json out.json # 额外输出完整 JSON
//
// 它回答四个问题：按钮写在多少处、用了几套类名、同一属性有几种取值、谁在互相覆盖。

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const RENDERER = path.resolve(HERE, '..', 'src', 'renderer')

/** 被视为“按钮原语”的类名：新代码只应使用其中一套，其余应逐步退役。 */
export const BASE_CLASSES = [
  'ui-btn',
  'control-button',
  'text-action',
  'seal-action',
  'ink-action',
  'archive-action',
  'save-action',
  'labeled-title-action',
  'model-button',
  'library-button'
]

const PROPS = [
  'font', 'font-size', 'font-weight', 'letter-spacing', 'line-height',
  'min-height', 'height', 'padding', 'padding-inline', 'padding-block',
  'border-radius', 'border', 'border-color', 'background', 'background-color', 'color',
  'box-shadow', 'gap', 'transition', 'animation', 'cursor'
]

const BTN_HINT = /(btn|button|action|cta|chip|pill|toggle|segment|tab)/i

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) walk(full, out)
    else out.push(full)
  }
  return out
}

function rel(file) {
  return path.relative(RENDERER, file).replace(/\\/g, '/')
}

/** 收集 .css 文件以及 .vue 的 <style> 块。 */
function collectSources() {
  const files = walk(RENDERER)
  const sources = []
  let cssFiles = 0
  let vueStyleBlocks = 0
  for (const file of files) {
    if (file.endsWith('.css')) {
      cssFiles++
      sources.push({ file, text: fs.readFileSync(file, 'utf8'), lineOffset: 0 })
    } else if (file.endsWith('.vue')) {
      const text = fs.readFileSync(file, 'utf8')
      for (const match of text.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)) {
        vueStyleBlocks++
        sources.push({ file, text: match[1], lineOffset: text.slice(0, match.index).split('\n').length })
      }
    }
  }
  return { sources, cssFiles, vueStyleBlocks }
}

/** 极简 CSS 规则迭代器：按花括号层级取选择器与声明块。 */
function* cssRules({ text, lineOffset = 0 }) {
  const stack = []
  let buffer = ''
  let line = 1 + lineOffset
  for (const char of text) {
    if (char === '\n') line++
    if (char === '{') {
      stack.push({ selector: buffer.trim(), line })
      buffer = ''
    } else if (char === '}') {
      const frame = stack.pop()
      const declarations = buffer
      buffer = ''
      if (!frame) continue
      const selector = frame.selector.replace(/\/\*[\s\S]*?\*\//g, '').trim()
      if (!selector || selector.startsWith('@')) continue
      yield { line: frame.line, selector, declarations }
    } else {
      buffer += char
    }
  }
}

function parseDeclarations(block) {
  const out = {}
  for (const part of block.split(';')) {
    const colon = part.indexOf(':')
    if (colon < 0) continue
    const prop = part.slice(0, colon).trim().toLowerCase()
    const value = part.slice(colon + 1).trim()
    if (prop && value) out[prop] = value
  }
  return out
}

function isButtonish(selector) {
  const parts = selector.split(',').map((s) => s.trim())
  return parts.some((part) => /(^|[\s>+~(])button(\b|:|\s|\[|\.|$)/i.test(part))
    || parts.some((part) => BTN_HINT.test(part))
}

function topEntries(map, limit = 12) {
  return [...map.entries()]
    .sort((a, b) => b[1].length - a[1].length)
    .slice(0, limit)
    .map(([value, hits]) => ({ value, count: hits.length, files: [...new Set(hits.map((h) => h.file))].slice(0, 4) }))
}

export function audit() {
  const { sources, cssFiles, vueStyleBlocks } = collectSources()

  const buttonRules = []
  const declValues = new Map()

  for (const source of sources) {
    for (const rule of cssRules(source)) {
      if (!isButtonish(rule.selector)) continue
      const decls = parseDeclarations(rule.declarations)
      if (!Object.keys(decls).length) continue
      const loc = { file: rel(source.file), line: rule.line, selector: rule.selector, decls }
      buttonRules.push(loc)
      for (const prop of PROPS) {
        if (!decls[prop]) continue
        if (!declValues.has(prop)) declValues.set(prop, new Map())
        const byValue = declValues.get(prop)
        if (!byValue.has(decls[prop])) byValue.set(decls[prop], [])
        byValue.get(decls[prop]).push(loc)
      }
    }
  }

  // ---- markup 侧
  const vueFiles = walk(RENDERER).filter((f) => f.endsWith('.vue'))
  const classCombos = new Map()
  const markup = { buttons: 0, noClass: 0, withClass: 0, missingType: 0, withAriaLabel: 0, fakeButtons: 0 }
  for (const file of vueFiles) {
    const text = fs.readFileSync(file, 'utf8')
    for (const match of text.matchAll(/<button\b([^>]*)>/g)) {
      markup.buttons++
      const attrs = match[1]
      const cls = /class="([^"]*)"/.exec(attrs)?.[1] ?? ''
      if (cls) {
        markup.withClass++
        const key = cls.split(/\s+/).sort().join(' ')
        classCombos.set(key, (classCombos.get(key) ?? 0) + 1)
      } else markup.noClass++
      if (!/(?:^|\s)(?::)?type=/.test(attrs)) markup.missingType++
      if (/aria-label/.test(attrs)) markup.withAriaLabel++
    }
    markup.fakeButtons += [...text.matchAll(/<(div|span|li|section|article)\b[^>]*@click[^>]*>/g)].length
  }

  // ---- 同一原语被多少文件改写
  const overrides = {}
  for (const cls of BASE_CLASSES) {
    const pattern = new RegExp(`\\.${cls}(?![a-z0-9-])`)
    const hits = buttonRules.filter((rule) => pattern.test(rule.selector))
    if (!hits.length) continue
    const perProp = {}
    for (const prop of PROPS) {
      const byValue = new Map()
      for (const hit of hits) {
        const value = hit.decls[prop]
        if (!value) continue
        if (!byValue.has(value)) byValue.set(value, [])
        byValue.get(value).push(hit)
      }
      if (byValue.size) perProp[prop] = { distinct: byValue.size, top: topEntries(byValue, 4) }
    }
    overrides[cls] = { rules: hits.length, files: [...new Set(hits.map((h) => h.file))].length, perProp }
  }

  // ---- 全站字面量统计（半径 / 时长）
  const radii = new Map()
  const durations = new Map()
  for (const source of sources) {
    for (const match of source.text.matchAll(/border-radius\s*:\s*([^;}]+)/g)) {
      const value = match[1].trim()
      radii.set(value, (radii.get(value) ?? 0) + 1)
    }
    for (const match of source.text.matchAll(/(\d+(?:\.\d+)?)(ms|s)\b/g)) {
      const value = match[1] + match[2]
      durations.set(value, (durations.get(value) ?? 0) + 1)
    }
  }

  const distribution = {}
  for (const [prop, byValue] of declValues) {
    distribution[prop] = { distinct: byValue.size, top: topEntries(byValue) }
  }

  return {
    cssFiles,
    vueStyleBlocks,
    buttonRules: buttonRules.length,
    buttonRuleFiles: [...new Set(buttonRules.map((r) => r.file))].length,
    markup,
    distinctClassCombos: classCombos.size,
    singleUseClassCombos: [...classCombos.values()].filter((n) => n === 1).length,
    topClassCombos: [...classCombos.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15).map(([cls, n]) => ({ cls, n })),
    distribution,
    overrides,
    radii: { distinct: radii.size, top: [...radii.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15) },
    durations: { distinct: durations.size, top: [...durations.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15) }
  }
}

function printReport(report) {
  const line = (text = '') => process.stdout.write(`${text}\n`)
  line(`CSS 文件 ${report.cssFiles} 个，Vue <style> 块 ${report.vueStyleBlocks} 个`)
  line(`按钮相关规则 ${report.buttonRules} 条，散落在 ${report.buttonRuleFiles} 个文件`)
  line(`<button> 元素 ${report.markup.buttons} 个：无 class ${report.markup.noClass}，有 class ${report.markup.withClass}，缺 type ${report.markup.missingType}，有 aria-label ${report.markup.withAriaLabel}`)
  line(`非 button 元素挂 @click 的伪按钮 ${report.markup.fakeButtons} 个`)
  line(`class 组合 ${report.distinctClassCombos} 种（其中只用过 1 次的 ${report.singleUseClassCombos} 种）`)
  line('')

  const show = ['font-size', 'font-weight', 'min-height', 'padding', 'border-radius', 'background', 'transition']
  for (const prop of show) {
    const entry = report.distribution[prop]
    if (!entry) continue
    line(`=== ${prop}：${entry.distinct} 种取值`)
    for (const item of entry.top) line(`  ${String(item.count).padStart(4)}  ${item.value.slice(0, 96)}`)
    line('')
  }

  line('=== 按钮原语被覆盖情况')
  for (const [cls, entry] of Object.entries(report.overrides)) {
    const props = Object.entries(entry.perProp)
      .sort((a, b) => b[1].distinct - a[1].distinct)
      .slice(0, 3)
      .map(([prop, info]) => `${prop}×${info.distinct}`)
      .join(', ')
    line(`  .${cls.padEnd(22)} ${String(entry.rules).padStart(4)} 条规则 / ${String(entry.files).padStart(2)} 个文件  (${props})`)
  }
  line('')
  line(`=== 全站 border-radius ${report.radii.distinct} 种；duration ${report.durations.distinct} 种`)
  line(`  radius: ${report.radii.top.map(([v, n]) => `${v}×${n}`).join('  ')}`)
  line(`  duration: ${report.durations.top.map(([v, n]) => `${v}×${n}`).join('  ')}`)
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))
if (isMain) {
  const report = audit()
  printReport(report)
  const jsonIndex = process.argv.indexOf('--json')
  if (jsonIndex > 0 && process.argv[jsonIndex + 1]) {
    const target = path.resolve(process.argv[jsonIndex + 1])
    fs.writeFileSync(target, JSON.stringify(report, null, 2), 'utf8')
    process.stdout.write(`\nJSON 已写入 ${target}\n`)
  }
}
