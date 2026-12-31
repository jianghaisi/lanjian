import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  categoryForSettingsSection,
  firstSettingsSection,
  searchSettingsSections,
  settingsCategories,
  settingsSectionTitle
} from '../../../src/renderer/app/services/settings-navigation'

/**
 * 设置分组在导航层只有一层：窗口导航永远列 5 个分类（常用 / AI 与模型 / 写作 /
 * 数据与备份 / 高级），点一次直达该分类（分类内的子页由内容区标签行切换），
 * 不再出现「分类 → 子页」二级列表与该层返回箭头。主窗口标题栏在设置分组下
 * 显示分类名，其余分组仍显示叶子名或分组名。
 */
const renderer = (path: string) => readFileSync(new URL(`../../../src/renderer/${path}`, import.meta.url), 'utf8')
const windowTabs = renderer('ui/windows/WorkspaceWindowTabs.vue')
const explorer = renderer('app/components/WorkspaceExplorer.vue')
const workspaceState = renderer('app/composables/create-workspace-state.js')

test('the window title shows the category name inside settings', () => {
  assert.match(
    workspaceState,
    /activeWorkspaceGroup\.value\.id === 'settings'\s*\?\s*activeSettingsCategory\.value\.label\s*:\s*activeWorkspaceGroup\.value\.label/,
    '设置分组取分类名，其他分组保持原逻辑'
  )
  assert.ok(
    !/const activeTitle[\s\S]{0,320}currentSettingsSection\.value\.label/.test(workspaceState),
    '标题栏不再取子页名（外观与画面 / 本书模型）'
  )
  // 行为：每个子页都归到自己的分类名，所以「外观与画面」的位置显示「常用」。
  assert.equal(categoryForSettingsSection('appearance').label, '常用')
  assert.equal(categoryForSettingsSection('connection').label, 'AI 与模型')
  assert.equal(categoryForSettingsSection('writing').label, '写作')
  assert.equal(categoryForSettingsSection('project').label, '数据与备份')
  assert.equal(categoryForSettingsSection('advanced').label, '高级')
  // 主窗口标题只显示设置分类名；档案馆已移到纪事，看板娘已下线。
  const windowWorkspace = renderer('app/composables/use-window-workspace.ts')
  assert.match(
    windowWorkspace,
    /ports\.active\.value==='settings' \? settingsSectionTitle\(ports\.settingsSection\.value\)/,
    '主窗口标题栏在设置分组下取分类名'
  )
  for (const section of ['appearance', 'connection', 'writing', 'project', 'advanced']) {
    assert.equal(
      settingsSectionTitle(section),
      categoryForSettingsSection(section).label,
      `${section} 的窗口标题必须是分类名`
    )
  }
  assert.equal(searchSettingsSections('档案馆').length, 0, '纪事档案馆不在设置搜索中')
  assert.equal(searchSettingsSections('看板娘').length, 0, '已下线的看板娘不在设置搜索中')
  assert.ok(!windowWorkspace.includes('selectedSubpage'), '主窗口标题不再取子页名')
})

test('the settings navigation lists the five categories only', () => {
  assert.match(
    windowTabs,
    /if \(props\.group\.id === 'settings'\) return settingsCategories/,
    '设置分组永远只列 5 个分类'
  )
  // 二级列表与「分类 → 子页」状态已删除。
  assert.ok(!windowTabs.includes('settingsParent'), '不再保留分类父层状态')
  assert.ok(!windowTabs.includes('settingsCategory'), '不再保留二级分类状态')
  assert.ok(!windowTabs.includes('searchSettingsSections'), '不再在导航里展开分类子页')
  assert.ok(!windowTabs.includes('workspaceSubpages.project'), '项目数据子页不再出现在窗口导航')
  assert.ok(!windowTabs.includes('singleSectionCategory'), '单页分类特判已收敛')
  // 其他分组仍是原来的子功能列表：不再按 auxiliary 过滤（那些页面需要窗口模式入口）。
  assert.match(windowTabs, /return props\.group\.children\b/)
  assert.ok(!/children\s*\.\s*filter/.test(windowTabs), '其他分组不再过滤子功能')
})

test('one click on a category jumps straight to that category page', () => {
  assert.match(
    windowTabs,
    /if \(props\.group\.id === 'settings'\) \{\s*\/\/[^\n]*\n\s*emit\('settings', firstSettingsSection\(id\)\)\s*return\s*\}/,
    '点击分类直接 emit settings + 该分类首个 section'
  )
  assert.equal(firstSettingsSection('common'), 'appearance')
  assert.equal(firstSettingsSection('ai'), 'connection')
  assert.equal(firstSettingsSection('writing'), 'writing')
  assert.equal(firstSettingsSection('data'), 'project')
  assert.equal(firstSettingsSection('advanced'), 'advanced')
  for (const category of settingsCategories) {
    const first = firstSettingsSection(category.id)
    assert.ok(
      (category.sections as readonly string[]).includes(first),
      `${category.id} 的首个 section 必须属于该分类`
    )
    assert.equal(categoryForSettingsSection(first).id, category.id)
    assert.ok(searchSettingsSections('', category.id).length >= 1)
  }
})

test('the settings layer has no back arrow and highlights the current category', () => {
  assert.match(
    windowTabs,
    /<button v-if="branch \|\| showingList" class="navigation-back"/,
    '返回箭头只在分支列表或子页列表时出现，设置分类层没有'
  )
  assert.ok(!windowTabs.includes("group.id === 'settings' && settingsParent"), '设置分类层不再有返回箭头条件')
  assert.match(
    windowTabs,
    /if \(props\.group\.id === 'settings'\) return categoryForSettingsSection\(props\.settingsSection \|\| ''\)\.id/,
    '选中态取当前分类'
  )
  // 档案馆不再是窗口导航的设置分支。
  assert.ok(!windowTabs.includes("branch.value = 'story'"))
  assert.match(windowTabs, /branchLabel \|\| \(group\.id === 'settings' \? '设置分类' : `\$\{group\.label\}子功能`\)/)
})

test('the legacy sidebar shows no category cards unless searching', () => {
  assert.ok(!explorer.includes('settingsSectionListVisible'), '不再有「是否显示子页列表」的条件')
  assert.ok(!explorer.includes('singleSectionCategory'), '不再按单页分类特判')
  // 分类卡片与「搜索结果」标题只存在于搜索分支内。
  const searchBranch = explorer.slice(explorer.indexOf('<template v-if="settingsSearch">'), explorer.indexOf('<details class="settings-material-note">'))
  assert.ok(searchBranch.includes('settings-category-sections'), '搜索时仍列出命中项')
  assert.ok(searchBranch.includes('settings-category-heading'), '搜索时仍显示「搜索结果」标题')
  assert.ok(searchBranch.includes('settings-nav-${item.id}'), '搜索命中项仍可点击')
  const outsideSearch = explorer.slice(0, explorer.indexOf('<template v-if="settingsSearch">'))
  assert.ok(!outsideSearch.includes('settings-category-sections'), '非搜索状态没有分类卡片')
  assert.ok(!outsideSearch.includes('settings-category-heading'), '非搜索状态没有分类标题')
  // 保留「设置」标题、返回操作与搜索框。
  assert.ok(explorer.includes('<span>设置</span>'), '「设置」标题保留')
  assert.ok(explorer.includes('placeholder="搜索设置项"'), '搜索框保留')
  assert.ok(explorer.includes('settings-material-note'), '「人物与世界在哪里？」提示保留')
  assert.ok(explorer.includes('focusSettingsSearch'), '点框即聚焦搜索框')
})

test('the settings page keeps one flat level in the navigation window', () => {
  // 设置分组没有子页列表（workspaceListForLeaf 对设置返回空），因此也不出现导航列表容器。
  assert.ok(
    windowTabs.includes('const list = computed(() => atRoot.value ? \'\' : workspaceListForLeaf(props.active))'),
    '列表判定保持原样（设置分组没有子页列表）'
  )
  assert.ok(windowTabs.includes('<div v-show="showingList" ref="content"'), '导航列表容器保持原样')
})

/**
 * 左侧导航不再重复书名：窗口标题栏已经写着分组名（定义/素材/设定/纪事/谋篇/书稿…），
 * 书名在主窗口标题与书稿内容里都看得到。只有进入「人物与关系」「写作伙伴」这类分支时，
 * 标题行才显示分支名。这里直接取出模板里的 v-show 表达式并按状态求值，
 * 避免只做字符串匹配而锁不住真实行为。
 */
const headingVisible = (() => {
  const match = windowTabs.match(/<header v-show="([^"]+)" class="navigation-group-heading">/)
  assert.ok(match, '导航标题行必须保留带条件的 v-show')
  const evaluate = new Function('showingList', 'branchLabel', 'group', `return Boolean(${match[1]})`)
  return (showingList: boolean, branchLabel: string, group: { id: string }) =>
    Boolean(evaluate(showingList, branchLabel, group))
})()

test('no workspace group renders a book-title heading row', () => {
  for (const id of ['group', 'settings', 'definition', 'materials', 'foundation', 'chronicle', 'planning', 'manuscript', 'world', 'timeline']) {
    assert.equal(headingVisible(false, '', { id }), false, `${id} 分组的左侧导航不再显示书名标题行`)
  }
})

test('branch states still show their branch label', () => {
  assert.equal(headingVisible(false, '人物与关系', { id: 'foundation' }), true, '人物与关系分支显示 branchLabel')
  assert.equal(headingVisible(false, '写作伙伴', { id: 'manuscript' }), true, '写作伙伴分支显示 branchLabel')
  assert.equal(headingVisible(true, '人物与关系', { id: 'foundation' }), false, '子列表状态隐藏标题行（原有行为）')
})

test('the heading row never falls back to the book title', () => {
  assert.ok(
    windowTabs.includes('<p :title="branchLabel">{{ branchLabel }}</p>'),
    '标题文本只剩 branchLabel'
  )
  assert.ok(!windowTabs.includes('bookTitle'), '导航组件不再接收也不再渲染书名')
  assert.ok(!renderer('app/AppShell.vue').includes(':book-title='), '主界面不再把书名传给左侧导航')
})

test('hiding the heading row leaves no leftover gap above the cards', () => {
  const css = renderer('assets/studio-navigation-settings.css')
  const heading = css.match(/\.floating-studio \.floating-navigation>\.navigation-group-heading \{[^}]*\}/)?.[0]
  assert.ok(heading, '标题行样式必须存在')
  assert.ok(!heading.includes('margin'), '标题行不得带 margin，v-show 隐藏后不会留下多余空白')
  // 标题行隐藏后顶部间距只由导航自身的 10px 上内边距提供，落在统一的 8–12px 节奏内。
  assert.match(
    css,
    /\.floating-studio \.floating-navigation>nav \{[^}]*padding:10px 16px 16px/,
    '导航保持 10px 上内边距，隐藏标题行后没有双倍空白'
  )
})
