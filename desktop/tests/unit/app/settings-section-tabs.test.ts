import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { readAppShellSource } from '../../helpers/app-shell-source'
import { searchSettingsSections, settingsCategories } from '../../../src/renderer/app/services/settings-navigation'

/**
 * 设置页内容区的标题行：左边是分类名（常用 / AI 与模型 / 写作 / 数据与备份 / 高级），
 * 右边是该分类的子页标签（常用 = 外观与画面 / 看板娘）。标签常驻可见、点一次就切换，
 * 不用下拉也不需要二次点击；单子页分类（高级）不渲染标签行。
 * 标签顺序与导航窗口同一口径：searchSettingsSections('', 分类) 再按
 * settingsCategories[].sections 排序（hostedModelMode 下的隐藏项已被过滤）。
 */
const renderer = (path: string) => readFileSync(new URL(`../../../src/renderer/${path}`, import.meta.url), 'utf8')
const workbench = renderer('app/components/SettingsWorkbench.vue')
/** 纪事档案馆已从设置页拆出，档案/关系/账本由这个独立工作台负责。 */
const archive = renderer('features/characters/components/ChronicleArchiveWorkbench.vue')
const shell = renderer('app/AppShell.vue')
/** 模板被压成一行后便于按片段匹配（只用于结构断言）。 */
const templateOf = (source: string) => source.slice(source.indexOf('<template>'), source.lastIndexOf('</template>')).replace(/\s+/g, ' ')
const template = templateOf(workbench)
const archiveTemplate = templateOf(archive)
const css = renderer('assets/studio-settings-paper.css')
const cssWithoutComments = css.replace(/\/\*[\s\S]*?\*\//g, '')

test('the content-area heading keeps the category name and breadcrumb, without any description', () => {
  assert.ok(template.includes('class="vsc-pane-breadcrumb"'), 'VS Code 设置页使用面包屑标题栏')
  assert.ok(template.includes('{{ activeSettingsCategory.label }}'), '标题栏显示当前分类名')
  assert.ok(template.includes('<h2>{{ currentSectionDisplayLabel }}</h2>'), '标题栏主标题显示当前设置子页名')
  // 分类描述不再出现在标题行；数据本身保留给侧栏与搜索使用。
  assert.ok(!template.includes(':description="activeSettingsCategory.description"'), '标题行不再渲染分类描述')
  assert.ok(!template.includes('activeSettingsCategory.description'), '标题行不得再引用分类描述')
  assert.ok(!template.includes('archive-page-description'), '非 story 标题行不再有描述元素')
  for (const text of ['外观、主题与阅读排版', 'API 接口、模型商店与资料范围', '写作节奏、自动保存与提示词', '存储同步、备份恢复与整书导出', 'MCP 协议、Skydive 语音与采风']) {
    assert.ok(!workbench.includes(text), `设置页不得再出现分类描述：${text}`)
  }
  assert.equal(settingsCategories[0].label, '常用')
  assert.deepEqual(
    settingsCategories.map((category) => category.description),
    ['外观、主题与阅读排版', 'API 接口、模型商店与资料范围', '写作节奏、自动保存与提示词', '存储同步、备份恢复与整书导出', 'MCP 协议、Skydive 语音与采风'],
    '分类描述数据保留'
  )
  assert.ok(!cssWithoutComments.includes('.archive-page-description'), '不再有设置页描述样式')
  assert.match(cssWithoutComments, /\.archive-page-heading-copy>h2 \{\s*margin:2px 0 0;/, '标题不再留出描述的下边距')
})

test('the heading tabs come from the category sections, in the category order', () => {
  // 内容区与窗口标题栏共用 settingsSectionTabs（过滤 + 排序都在该 helper 内）。
  assert.match(
    workbench,
    /const settingsSectionTabs = computed\(\(\) => tabsForSettingsCategory\(activeSettingsCategory\.value\.id\)\)/,
    '设置页只渲染当前分类的子页，不再为档案馆留分支'
  )
  const navigationService = renderer('app/services/settings-navigation.ts')
  assert.match(
    navigationService,
    /export function settingsSectionTabs\(categoryId: string\)[\s\S]{0,320}searchSettingsSections\('', category\.id\)[\s\S]{0,120}order\.indexOf\(a\.id\) - order\.indexOf\(b\.id\)/
  )
  for (const category of settingsCategories) {
    const order: readonly string[] = category.sections
    const expected = order.filter((id) => searchSettingsSections('', category.id).some((section) => section.id === id))
    const tabs = searchSettingsSections('', category.id)
      .slice()
      .sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id))
      .map((section) => section.id)
    assert.deepEqual(tabs, expected, `${category.id} 的标签顺序必须与分类 sections 一致`)
  }
  // 常用分类下线桌宠看板娘后，仅保留「外观与画面」。
  assert.deepEqual(searchSettingsSections('', 'common').map((section) => section.label), ['外观与画面'])
  assert.deepEqual(
    searchSettingsSections('', 'ai').map((section) => section.id),
    ['connection', 'routing', 'local-models', 'context']
  )
  // 窗口导航只列分类（不再展开子页），标签顺序由 settingsCategories[].sections 决定。
  const windowTabs = renderer('ui/windows/WorkspaceWindowTabs.vue')
  assert.ok(!windowTabs.includes('searchSettingsSections'), '导航层不再按分类展开子页')
  assert.ok(windowTabs.includes("if (props.group.id === 'settings') return settingsCategories"))
})

test('a single-section category renders no tab row', () => {
  assert.deepEqual(searchSettingsSections('', 'advanced').map((section) => section.id), ['advanced'])
  assert.equal(searchSettingsSections('', 'advanced').length, 1)
  assert.ok(
    template.includes('v-if="scopedSectionTabs.length > 1"'),
    '只有一个子页时（例如高级）不渲染标签行'
  )
})

test('the tab row is an accessible, always-visible tablist', () => {
  assert.ok(template.includes('settings-section-tabs'))
  assert.ok(template.includes('role="tablist"'))
  assert.ok(template.includes(':aria-label="`${activeSettingsCategory.label}设置子页`"'), 'tablist 必须有可访问名')
  assert.ok(template.includes('role="tab"'))
  assert.ok(template.includes(':aria-selected="settingsSection === tab.id"'))
  assert.ok(template.includes(':data-testid="`settings-section-tab-${tab.id}`"'))
  assert.ok(template.includes('@click="selectTocLeaf(tab.id)"'), '点一次标签就切换内容，不需要二次点击')
  const tabRow = template.slice(template.indexOf('settings-section-tabs'), template.indexOf('</div>', template.indexOf('settings-section-tabs')))
  assert.ok(!tabRow.includes('<select'), '标签不是下拉菜单')
  assert.ok(template.indexOf('settings-section-tabs') > template.indexOf('class="vsc-pane-heading"'), '标签必须在内容区标题行内')
})

test('the model pages share the plain heading row and the context block is gone', () => {
  assert.equal((template.match(/class="vsc-pane-heading"/g) || []).length, 1, '设置页只有一个内容区标题行')
  assert.ok(!template.includes('model-workflow-heading'), '旧的模型页专用标题行已并入统一标题行')
  assert.ok(!template.includes('story-content') && !template.includes('story-page-tab'), '标题行与子页不再按 story 分支渲染')
  assert.ok(!template.includes('model-heading-context'), '标题行不再有模型页上下文块')
  assert.ok(!template.includes('model-return-to-writing'), '「返回创作」按钮已移除')
  assert.ok(!workbench.includes('model-heading-context'), 'scoped 样式里也不再有 .model-heading-context')
  assert.ok(!workbench.includes('返回创作'), '设置页不得再出现「返回创作」')
  assert.ok(template.includes(':return-label="modelReturnLabel"'), 'ModelConnectionsSettings 仍接收 return-label')
  assert.ok(template.includes('@return="returnFromModelSettings"'), 'ModelConnectionsSettings 仍接 @return')
  assert.ok(template.includes('v-if="settingsSection === \'local-models\'"'))
  assert.ok(template.includes('v-if="settingsSection === \'connection\' || settingsSection === \'routing\'"'))
  assert.ok(template.includes(':page="settingsSection"'), 'ModelConnectionsSettings 仍按 settingsSection 渲染')
})

test('the chronicle archive is decoupled from SettingsWorkbench', async () => {
  const shellSource = await readAppShellSource()
  assert.ok(!workbench.includes("settingsSection === 'story'"), '设置页不再判断 story 子页')
  assert.ok(!workbench.includes('story-content-page'), '设置页不再套用 story 布局类')
  assert.ok(!workbench.includes('story-page-tabs'), '设置页不再渲染档案馆子页标签')
  assert.ok(!workbench.includes('settings-page-story-entities'), '设置页不再渲染档案列表/表单')
  assert.ok(!workbench.includes('resource-ledger'), '设置页不再渲染资源账本')
  assert.ok(!workbench.includes('WorldbookEntryEditor'), '设置页不再内嵌世界书编辑器')
  assert.ok(!shellSource.includes(':archive-mode="true"'), '不再复用旧设置页的 archive 模式')
  assert.ok(!shellSource.includes("settingsSection: ref('story')"), 'archive scope 不再伪造 story 设置分区')
})

test('the chronicle archive keeps its three subpages, heading and datatestids', () => {
  assert.ok(archiveTemplate.includes('data-testid="chronicle-archive"'), '档案馆有独立根节点')
  assert.ok(archiveTemplate.includes('<ChronicleTopBar mode="archive">'), '档案馆沿用纪事顶栏身份')
  assert.ok(archiveTemplate.includes('class="story-page-tabs"'), '三个子页用同一条标签行切换')
  assert.ok(archiveTemplate.includes('role="tablist"') && archiveTemplate.includes(':aria-selected="archivePage === tab.page"'))
  assert.ok(archiveTemplate.includes(':data-testid="`story-page-tab-${tab.page}`"'))
  assert.ok(archive.includes("import { workspaceSubpages } from '../../../app/services/workspace-subpages'"))
  assert.ok(archive.includes('const storyPages = workspaceSubpages.story'), '子页仍来自 workspaceSubpages.story')
  for (const page of ['entities', 'resources', 'relations']) {
    assert.ok(archiveTemplate.includes(`archivePage === '${page}'`), `档案馆必须保留 ${page} 子页`)
  }
  for (const testId of ['settings-page-story-entities', 'resource-ledger', 'append-resource-ledger']) {
    assert.ok(archiveTemplate.includes(`data-testid="${testId}"`), `档案馆必须保留 data-testid ${testId}`)
  }
  assert.ok(archiveTemplate.includes('<WorldbookEntryEditor'), '档案表单继续使用 WorldbookEntryEditor')
  assert.ok(archiveTemplate.includes("id: 'AppShell.storyEntityDraft.canonicalName'"), '字段助笔接线不变')
  assert.ok(archiveTemplate.includes("id: 'AppShell.resourceLedgerDraft.delta'"))
})

test('the chronicle archive can create, confirm and delete, and only candidates can be renamed', () => {
  assert.ok(archiveTemplate.includes('data-testid="new-candidate-entity"'), '可以在档案馆新建候选档案')
  assert.match(archive, /storyEntityDraft\.value = \{ id: '', entityType: (defaultType|'character'), canonicalName: '', profileJson: '\{\}', status: 'candidate' \}/, '新档案是候选态')
  assert.ok(archiveTemplate.includes('data-testid="save-story-entity"') && archiveTemplate.includes('@click="saveStoryEntity"'), '可以编辑并保存档案')
  assert.ok(archiveTemplate.includes('data-testid="confirm-story-entity"') && archiveTemplate.includes('@click="confirmDraft"'), '候选可以确认')
  assert.ok(archive.includes("status: 'approved'"), '确认动作把候选设为已确认')
  assert.ok(archiveTemplate.includes('data-testid="delete-story-entity"') && archiveTemplate.includes('@click="deleteSelectedEntity"'), '可以删除档案')
  assert.ok(archive.includes('const target = storyEntities.value.find'), '删除按 id 找到正式记录')
  assert.ok(archive.includes('if (!storyEntityDraft.value.id)'))
  assert.ok(archive.includes('const draftNameLocked = computed'), '名称可改性由候选/已确认状态决定')
  assert.ok(archiveTemplate.includes('v-if="draftNameLocked"') && archiveTemplate.includes('disabled'), '已确认名称不可改')
  assert.ok(archiveTemplate.includes('v-else') && archiveTemplate.includes('v-model="storyEntityDraft.canonicalName"'), '候选名称可改')
  assert.ok(archiveTemplate.includes('title="已确认的名称不能直接修改。"'))
})

test('the resource ledger only records the opening balance, then shows the balance and history', () => {
  assert.ok(archiveTemplate.includes('v-if="!selectedResourceEntries.length"'), '只有首笔登记期初数量')
  assert.ok(archiveTemplate.includes('登记期初数量'), '首笔按钮写明期初数量')
  assert.ok(!archiveTemplate.includes('变化数量'), '不再把首笔当成增减变化')
  assert.ok(archiveTemplate.includes('当前余额'), '后续显示当前余额')
  assert.ok(archiveTemplate.includes('class="resource-ledger-history"'), '有记录后显示历史')
  assert.ok(archiveTemplate.includes('v-if="selectedResourceEntries.length"'), '历史与登记表单互斥')
})

test('the tab styles use theme tokens only, so a new theme or accent repaints them at once', () => {
  const start = css.indexOf('页标题行右侧的分类子页标签')
  assert.ok(start > 0, '子页标签样式段必须存在')
  const block = css.slice(css.lastIndexOf('/*', start)).replace(/\/\*[\s\S]*?\*\//g, '')
  assert.deepEqual([...block.matchAll(/#[0-9a-fA-F]{3,8}\b/g)].map((match) => match[0]), [], '标签样式不得写死十六进制色值')
  assert.deepEqual([...block.matchAll(/rgba?\(/g)].map((match) => match[0]), [], '标签样式不得写死 rgb 色值')
  assert.ok(block.includes('color:var(--settings-accent)'), '选中文字色取主题强调色')
  assert.ok(block.includes('background:var(--settings-accent)'), '选中下划线取主题强调色')
  assert.ok(block.includes('color:var(--ink)'), 'hover 文字色取主题墨色')
  assert.ok(block.includes('background:var(--settings-accent-wash)'), 'hover / 选中底色取强调色派生色')
  assert.ok(block.includes('outline:2px solid var(--settings-accent)'), 'focus-visible 取主题强调色')
  assert.ok(block.includes('color:var(--muted)'), '未选中文字色取弱化色')
  assert.ok(!block.includes('--settings-accent:'), '不得重定义强调色令牌，只引用')
  assert.ok(
    cssWithoutComments.includes('--settings-accent:var(--jade);'),
    '强调色跟随各套主题自己的主色 --jade（与左侧导航同色），换主题即变'
  )
  // 选中态写在 hover 之后，悬停在选中标签上不会掉色。
  assert.ok(block.indexOf('[aria-selected=true]') > block.indexOf(':hover'))
})

test('the five-category bar is untouched: it is a different layer from the tab row', () => {
  assert.ok(
    cssWithoutComments.includes(':root[data-ui-style=spatial] .settings-page:not(.story-content-page)>.settings-category-navigation {'),
    '5 分类横条规则必须保留'
  )
  const start = css.indexOf('页标题行右侧的分类子页标签')
  const block = css.slice(css.lastIndexOf('/*', start)).replace(/\/\*[\s\S]*?\*\//g, '')
  for (const selector of block.split('}').map((rule) => rule.split('{')[0])) {
    if (!selector.includes('settings-section-tab')) continue
    assert.ok(!selector.includes('.settings-category-navigation'), `子页标签规则不得串到分类横条：${selector}`)
  }
  assert.match(template, /class="settings-category-navigation[^"]*" aria-label="设置分类"/, '分类目录仍在页面上')
})

test('the heading tabs reuse the shared settings-navigation services', () => {
  assert.ok(
    workbench.includes("import { settingsCategories, settingsSectionTabs as tabsForSettingsCategory } from '../services/settings-navigation'"),
    '标签数据必须复用 settingsSectionTabs（内部使用 searchSettingsSections）与 settingsCategories'
  )
  assert.deepEqual(searchSettingsSections('档案馆'), [], '档案馆不属于设置分类')
})
