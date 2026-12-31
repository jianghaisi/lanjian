import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

/**
 * 设置页只有一个强调色：主题主色 `--jade`（清昼=#397d75 青绿、宣纸=#3f6657 墨绿、
 * 靛蓝=#35568c 深蓝、墨夜=#9edac2 浅青）。
 *
 * 依据是左侧导航：`.paper-navigation-card[aria-current=page]` 用 `border-color:var(--jade)`，
 * `.tree-item.selected` 用 `inset 3px 0 var(--jade)`，窗口标题前的 3px 竖标记也是 `--jade`。
 * 右侧内容区的描边、投影、选中底色因此全部从 `--jade` 派生，不再用第二强调色 `--gold`
 * （清昼是 #bd3d56 绛红），否则左右两侧会出现两种颜色。
 *
 * 状态语义色（--danger / --cinnabar）与「岚」印章朱红不在此列，始终不变。
 */
const css = readFileSync(new URL('../../../src/renderer/assets/studio-settings-paper.css', import.meta.url), 'utf8')
const refinements = readFileSync(new URL('../../../src/renderer/assets/studio-surface-refinements.css', import.meta.url), 'utf8')
const desktop = readFileSync(new URL('../../../src/renderer/assets/desktop.css', import.meta.url), 'utf8')
const chrome = readFileSync(new URL('../../../src/renderer/assets/window-workspace.css', import.meta.url), 'utf8')
const pluginsWindow = readFileSync(new URL('../../../src/renderer/assets/window-writing-plugins.css', import.meta.url), 'utf8')
const marketWindow = readFileSync(new URL('../../../src/renderer/assets/window-model-market.css', import.meta.url), 'utf8')
/** 去掉注释后的正文：注释里提到某个令牌名不算规则。 */
const cssWithoutComments = css.replace(/\/\*[\s\S]*?\*\//g, '')
/** 规则表：选择器去掉注释，正文保留声明，便于按片段精确匹配。 */
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(match => ({
  selector: match[1].replace(/\/\*[\s\S]*?\*\//g, '').trim(),
  body: match[2].trim()
}))

/** 某个自定义属性的全部声明值（应保持唯一一条）。 */
const declarations = (name: string) =>
  [...css.matchAll(new RegExp(`${name}\\s*:\\s*([^;]+);`, 'g'))].map(match => match[1].trim())

test('the settings accent derives from the palette jade, matching the left navigation', () => {
  assert.deepEqual(declarations('--settings-accent'), ['var(--jade)'], '--settings-accent 必须取主题主色 --jade')
  assert.deepEqual(
    declarations('--settings-edge'),
    ['color-mix(in srgb,var(--settings-accent) 34%,var(--line))'],
    '页标题细横线等描边必须从 --settings-accent 派生'
  )
  assert.deepEqual(
    declarations('--settings-shadow'),
    ['color-mix(in srgb,var(--settings-accent) 20%,var(--surface))'],
    '选中底色与主按钮的底边阴影必须从 --settings-accent 派生'
  )
  // 选中底色仍复用强调色的 wash，不另起令牌
  assert.deepEqual(declarations('--jade-wash'), ['var(--settings-accent-wash)'], '--jade-wash 继续复用强调色 wash')
})

test('the settings paper never falls back to the gold accent', () => {
  assert.ok(!cssWithoutComments.includes('var(--gold)'), '设置页 CSS 正文不得再引用 --gold（清昼是绛红）')
  assert.ok(!css.includes('--gold:'), '不得重定义 --gold 令牌')
  // 左侧导航与右侧内容必须同色：左侧选中态用的就是 --jade
  assert.ok(
    readFileSync(new URL('../../../src/renderer/assets/desktop-redesign.css', import.meta.url), 'utf8').includes(
      'inset 3px 0 var(--jade)'
    ),
    '左侧导航选中态仍是 inset 3px 0 var(--jade)'
  )
})

test('every settings card bottom shadow uses the shared accent layer', () => {
  const cardShadow = 'box-shadow:0 2px 0 color-mix(in srgb,var(--settings-accent) 42%,transparent),var(--studio-shadow-soft);'
  const cards = rules.filter(rule => rule.body.includes(cardShadow))
  assert.equal(cards.length, 2, '共用卡片规则与 .appearance-section 规则的第一层装饰阴影都必须用 --settings-accent 42%')
  for (const rule of cards) assert.ok(!rule.body.includes('var(--gold)'), `卡片阴影不得混入绛红装饰层：${rule.selector}`)
  assert.ok(
    cards.some(rule => rule.selector.includes(':is(.settings-card,.settings-page-section)')),
    '共用卡片规则必须仍在（全部 settings-card 靠它统一）'
  )
  assert.ok(
    cards.some(rule => rule.selector.includes('.settings-page-section.appearance-section')),
    '外观页 .appearance-section 卡片规则必须仍在'
  )
})

test('card headings keep one shared accent bar fed by the palette accent', () => {
  assert.ok(
    css.includes('border-inline-start:3px solid var(--settings-accent)'),
    '卡片标题竖线仍统一引用 --settings-accent（已派生自 --jade）'
  )
})

test('no settings-scoped rule remaps jade back to the gold accent', () => {
  // 这两个窗口级样式块曾在设置页内把 --jade 改写成 --gold，导致右侧退回绛红。
  assert.ok(!pluginsWindow.includes('--jade:var(--gold)'), '写作插件分区不得在设置页内把 --jade 改写成 --gold')
  assert.ok(!marketWindow.includes('--jade:var(--gold)'), '模型超市不得把 --jade 改写成 --gold')
  assert.ok(marketWindow.includes('--market-accent:var(--jade)'), '模型超市强调色跟随 --jade')
})

test('no jade alias or settings-destination jade overrides survive', () => {
  assert.ok(!cssWithoutComments.includes('--settings-jade'), '不得再保留 --settings-jade 青绿别名')
  const destinationRules = rules.filter(rule => rule.selector.includes('[data-destination=settings]'))
  assert.deepEqual(destinationRules, [], '设置目的地内强制单一颜色的覆盖区必须整段删除')
  assert.ok(!cssWithoutComments.includes('.about-lanjian-seal'), '设置页不得覆盖「岚」印章的颜色')
})

test('the dead store-intro styles are gone', () => {
  assert.ok(!cssWithoutComments.includes('.store-intro'), '设置页 CSS 不得残留 .store-intro 死样式')
  assert.ok(!refinements.replace(/\/\*[\s\S]*?\*\//g, '').includes('.store-intro'), 'studio-surface-refinements.css 不得残留 .store-intro 死样式')
})

test('the 「岚」 seal keeps its cinnabar red instead of following the theme', () => {
  // 朱印在中文版式里有传统含义，设置页的强调色改造必须放过它。
  const seal = desktop.match(/\.about-lanjian-seal\s*\{[^}]*\}/)
  assert.ok(seal, 'desktop.css 里必须保留 .about-lanjian-seal 的原始样式')
  assert.ok(seal[0].includes('border: 1px solid var(--cinnabar);'), '印章描边必须仍是朱红 --cinnabar')
  assert.ok(seal[0].includes('background: var(--cinnabar);'), '印章底色必须仍是朱红 --cinnabar')
})

test('state semantics stay red after the accent follows the palette', () => {
  assert.ok(
    desktop.includes('.auto-backup-card.state-failed { box-shadow: inset 3px 0 0 var(--cinnabar); }'),
    '自动护稿失败态的红色竖条必须保留'
  )
  assert.ok(
    desktop.includes('.auto-backup-card.state-failed .auto-backup-state small { color: var(--cinnabar); }'),
    '自动护稿失败文案必须保留红色'
  )
  assert.ok(
    desktop.includes('.real-trial-section { --trial-accent: var(--cinnabar); }'),
    '--trial-accent 令牌本身不改，也不再在设置页内局部覆盖'
  )
  const card = readFileSync(new URL('../../../src/renderer/features/models/components/LocalModelCard.vue', import.meta.url), 'utf8')
  assert.match(card, /\.model-state\[data-state=failed\]\s*\{\s*color:\s*var\(--danger/, '失败状态仍必须是 --danger 红色')
  assert.match(card, /\.store-error\s*\{\s*color:\s*var\(--danger/, '错误提示仍必须是 --danger 红色')
})

/**
 * 浮动窗口标题前那条 3px 短竖标记属于窗口铬装饰，不是印章，也不是状态语义色，
 * 所以它跟随主题主色 `--jade`（清昼 #397d75 青绿 / 墨夜 #9edac2 浅青），
 * 和左侧导航选中态、设置页强调色是同一个颜色。
 */
test('the floating window title mark follows the palette jade, not the gold accent', () => {
  const mark = chrome.match(/\.window-title-mark\s*\{[^}]*\}/)
  assert.ok(mark, 'window-workspace.css 里必须保留 .window-title-mark 规则')
  const [rule] = mark
  assert.ok(
    rule.includes('background:linear-gradient(var(--jade),color-mix(in srgb,var(--jade) 30%,transparent))'),
    '竖标记渐变必须两端都取 --jade'
  )
  assert.ok(!rule.includes('var(--gold)'), '竖标记不得再引用 --gold 绛红强调色')
  assert.ok(rule.includes('width:3px'), '竖标记宽度仍是 3px')
  assert.ok(rule.includes('height:12px'), '竖标记高度仍是 12px')
  assert.ok(rule.includes('border-radius:2px'), '竖标记圆角仍是 2px')
  // 整个文件里只有这一处定义，避免残留规则在别处又把它改回红色
  assert.equal(chrome.match(/\.window-title-mark\s*\{/g)?.length, 1, '.window-title-mark 只能有一处定义')
})
