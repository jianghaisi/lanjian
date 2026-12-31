import { hostedModelMode } from '../../features/models/services/hosted-model-mode'
export const hostedHiddenModelSections = new Set(['connection', 'routing', 'local-models'])
export type SettingsScopeId = 'global' | 'book'

export interface SettingsSearchCardItem {
  id: string
  sectionId: string
  scope: SettingsScopeId
  testId: string
  title: string
  summary: string
  keywords: string
}

export const settingsSections = [
  { id: 'appearance', label: '外观与画面', mark: '界', scope: 'global', description: '主题配色、自定义壁纸、历史皮肤 CSS、排版、动效与界面音效', keywords: '主题 浅色 宣纸 墨夜 深色 边栏 声音 音效 音量 静音 排版 字体 行距 版心 字号 动效 背景 壁纸 图片 强调色 明暗 外观 Lanjian Astryx CSS' },
  { id: 'connection', label: 'API 接口', mark: '联', scope: 'global', description: '管理所有作品共用的云端模型接口（协议与服务地址随时可改）及新书默认模型', keywords: '接口连接 API 服务商 令牌 密钥 地址 协议 OpenAI Gemini Anthropic DeepSeek 新作品默认模型' },
  { id: 'routing', label: '本书模型', mark: '任', scope: 'book', description: '为当前打开的作品单独指定写作与审校模型', keywords: '任务模型 GPT Gemini DeepSeek 豆包 温度 输出 本书 作品模型' },
  { id: 'local-models', label: '模型商店', mark: '模', scope: 'global', description: '自动同步在线模型网站 GGUF 权重、全站实时检索与本机离线运行', keywords: '模型 商店 超市 本地 Qwen 千问 GLM DeepSeek Gemma Llama 下载 安装 离线 GGUF HF-Mirror HuggingFace' },
  { id: 'context', label: 'AI 携带资料量', mark: '文', scope: 'book', description: '用三档预设控制每次 AI 写作或审稿时自动附带多少前文与设定', keywords: '上下文 预算 token 资料 前文 摘要 发送前确认 省流 长篇 64K 150K 300K' },
  { id: 'writing', label: '写作偏好', mark: '写', scope: 'book', description: '正文叙事节奏、事实审校强度与自动保存历史留痕', keywords: '生成 事实 确认 审阅 保存 自动保存 草稿 版本 留痕' },
  { id: 'prompts', label: '题材提示词', mark: '词', scope: 'book', description: '按谋篇、章纲、正文与审校微调本书题材提示词', keywords: '模板 prompt 题材 提示词' },
  { id: 'project', label: '数据与备份', mark: '项', scope: 'mixed', description: '从备份包恢复作品、作品数据库与分卷 .md 镜像同步、定时护稿与导出阅读稿', keywords: 'SQLite Markdown JSON 备份 恢复 导出 镜像 自动备份 阅读稿' },
  { id: 'advanced', label: '高级与 MCP', mark: '高', scope: 'global', description: '全项目 MCP 协议服务、Skydive 实时语音操控、联网采风接口与关于信息', keywords: 'MCP 协议 Tool 工具总线 语音 Skydive 麦克风 离线语音 联网采风 采风 方舟 搜索 API 密钥 关于岚笺 关于 版本 隐私 许可 能力边界 数据原则 本地优先' }
] as const

export const settingsCardCatalog: readonly SettingsSearchCardItem[] = [
  {
    id: 'appearance-toolbar',
    sectionId: 'appearance',
    scope: 'global',
    testId: 'appearance-toolbar-card',
    title: '外观偏好管理',
    summary: '一键恢复默认外观或立即保存当前主题与排版偏好',
    keywords: '外观 偏好 恢复默认 保存外观'
  },
  {
    id: 'theme-palette',
    sectionId: 'appearance',
    scope: 'global',
    testId: 'theme-settings',
    title: '主题配色',
    summary: '切换跟随系统、Astryx 浅色/深色、清昼、宣纸、墨夜等 18 套主题配色',
    keywords: '主题 配色 皮肤 浅色 深色 暗黑 夜间 护眼 清昼 宣纸 墨夜 靛蓝 胭脂 Astryx'
  },
  {
    id: 'backdrop-wallpaper',
    sectionId: 'appearance',
    scope: 'global',
    testId: 'appearance-backdrop-settings',
    title: '背景图与自定义壁纸',
    summary: '导入本机壁纸图片并调节背景不透明度、模糊度与画面裁切适配',
    keywords: '背景 壁纸 背景图 图片 透明度 模糊 铺满 跟随配色'
  },
  {
    id: 'motion-level',
    sectionId: 'appearance',
    scope: 'global',
    testId: 'appearance-motion-settings',
    title: '动效强度',
    summary: '选择完整、精简或关闭界面过渡动画',
    keywords: '动效 动画 过渡 精简 关闭动效 流畅'
  },
  {
    id: 'button-hover',
    sectionId: 'appearance',
    scope: 'global',
    testId: 'appearance-button-hover-settings',
    title: '按钮悬停效果',
    summary: '调整按钮悬停时的纸片抬起、墨色渗开、朱印压痕或光晕反馈',
    keywords: '按钮 悬停 鼠标 交互 朱印 光晕'
  },
  {
    id: 'accent-brightness',
    sectionId: 'appearance',
    scope: 'global',
    testId: 'appearance-accent-settings',
    title: '配色微调（强调色与明暗）',
    summary: '自定义界面强调色与整体纸面明暗对比',
    keywords: '强调色 主题色 自定义颜色 明暗 亮度 对比度 微调'
  },
  {
    id: 'appearance-file',
    sectionId: 'appearance',
    scope: 'global',
    testId: 'appearance-file-settings',
    title: '外观文件导入与导出',
    summary: '将当前配色与外观参数导出为 JSON 预设文件，或从文件导入历史皮肤配置',
    keywords: '外观文件 皮肤 导入 导出 JSON CSS 预设'
  },
  {
    id: 'reading-typography',
    sectionId: 'appearance',
    scope: 'global',
    testId: 'appearance-reading-settings',
    title: '写作排版与界面字号',
    summary: '正文字体（衬线/宋体/楷体/黑体）、字号缩放、行距、版心宽度、横线辅助与软件界面字号',
    keywords: '排版 字体 宋体 楷体 黑体 衬线 字号 字体大小 行距 版心 宽度 横线 界面字号 阅读'
  },
  {
    id: 'ui-sounds',
    sectionId: 'appearance',
    scope: 'global',
    testId: 'sound-preferences',
    title: '界面音效',
    summary: '开启或关闭界面交互音效、调节音量大小与分类试听',
    keywords: '声音 音效 音量 静音 试听 播报 Lanjian 提示音'
  },
  {
    id: 'sidebar-widths',
    sectionId: 'appearance',
    scope: 'global',
    testId: 'appearance-sidebar-width-card',
    title: '侧边栏默认宽度',
    summary: '设置左侧资源管理器与右侧 AI 助手栏的默认像素宽度',
    keywords: '侧边栏 边栏 宽度 资源管理器 AI助手栏 分栏'
  },
  {
    id: 'global-api-connections',
    sectionId: 'connection',
    scope: 'global',
    testId: 'global-model-settings',
    title: 'API 接口与新作品默认模型',
    summary: '添加和修改所有作品共用的云端 API 地址、协议、密钥，以及新建作品的默认模型',
    keywords: 'API 接口 服务商 密钥 key token 服务地址 Base URL 协议 OpenAI Gemini Anthropic Claude DeepSeek 硅基流动 豆包 新作品默认模型 默认模型 测试连接'
  },
  {
    id: 'online-model-store',
    sectionId: 'local-models',
    scope: 'global',
    testId: 'local-model-store',
    title: '在线模型商店（本地离线 GGUF）',
    summary: '直连 HF-Mirror / HuggingFace 自动同步、检索与下载开源大模型在本机离线运行',
    keywords: '模型商店 模型超市 本地模型 离线 GGUF Qwen 千问 DeepSeek GLM Gemma Llama Mistral Phi 下载 安装 HF-Mirror HuggingFace 镜像'
  },
  {
    id: 'global-backup-restore',
    sectionId: 'project',
    scope: 'global',
    testId: 'workspace-restore-global-card',
    title: '从备份包恢复作品到书架',
    summary: '选择本地备份包恢复为书架上的独立新作品，绝不覆盖已有小说',
    keywords: '恢复 还原 导入备份 备份包 书架 恢复作品'
  },
  {
    id: 'mcp-and-skydive-voice',
    sectionId: 'advanced',
    scope: 'global',
    testId: 'settings-page-mcp-voice',
    title: 'MCP 协议服务与 Skydive 语音操控',
    summary: '管理全项目 Tool / MCP 本地服务（Claude / Cursor / Antigravity 接入）与实时麦克风语音控制',
    keywords: 'MCP 协议 Tool 工具总线 stdio HTTP 鉴权令牌 Skydive 语音 语音操控 麦克风 说话 离线中文语音 Whisper SenseVoice TTS 播报 Ctrl+Shift+V'
  },
  {
    id: 'online-research-api',
    sectionId: 'advanced',
    scope: 'global',
    testId: 'settings-page-research',
    title: '联网采风搜索接口',
    summary: '配置火山方舟或公开网页检索接口地址、联网模型与密钥',
    keywords: '联网采风 采风 搜索 火山方舟 网页检索 资料'
  },
  {
    id: 'about-lanjian',
    sectionId: 'advanced',
    scope: 'global',
    testId: 'settings-page-about',
    title: '关于岚笺',
    summary: '查看软件版本号、本地优先双轨存储架构与隐私原则',
    keywords: '关于 岚笺 版本 Local-First 本地优先 隐私 许可 能力边界 数据原则'
  },
  {
    id: 'book-model-routing',
    sectionId: 'routing',
    scope: 'book',
    testId: 'global-model-settings',
    title: '本书模型分配',
    summary: '仅为当前打开的小说指定统一模型，或按总纲、章纲、正文、审校分别指定模型',
    keywords: '本书模型 作品模型 任务模型 分工 总纲 章纲 正文 审校 温度 输出'
  },
  {
    id: 'book-context-budget',
    sectionId: 'context',
    scope: 'book',
    testId: 'settings-page-context-budget',
    title: 'AI 携带资料量（上下文窗口）',
    summary: '轻量省流 64K / 标准均衡 150K / 长篇深读 300K 三档预设与事实变动提醒范围',
    keywords: '携带资料 上下文 预算 64K 150K 300K token 前文 摘要 事实变动 发送前预览 省流 长篇'
  },
  {
    id: 'book-writing-style',
    sectionId: 'writing',
    scope: 'book',
    testId: 'settings-page-writing-preferences',
    title: 'AI 正文叙事与审校偏好',
    summary: '设置本书网文连载/均衡/紧凑叙事展开风格与一致性审校严格度',
    keywords: '写作偏好 叙事 展开 网文连载 均衡 紧凑 审校 严格度 一致性'
  },
  {
    id: 'book-autosave',
    sectionId: 'writing',
    scope: 'book',
    testId: 'settings-page-autosave-preferences',
    title: '自动保存与历史版本节奏',
    summary: '开启正文停笔自动保存、防丢草稿等待秒数与生成历史快照间隔',
    keywords: '自动保存 保存 草稿 防丢 停笔 历史版本 快照 秒数 间隔'
  },
  {
    id: 'book-prompt-workshop',
    sectionId: 'prompts',
    scope: 'book',
    testId: 'prompt-workshop',
    title: '题材提示词工坊',
    summary: '按当前作品题材微调谋篇、章纲、正文与审校提示词模板',
    keywords: '提示词 prompt 题材 男频 女频 起点 玄幻 仙侠 都市 悬疑 诸天无限 古代言情 仙侠奇缘 现代言情 科幻空间 模板 基线 工坊'
  },
  {
    id: 'book-sqlite-mirrors',
    sectionId: 'project',
    scope: 'book',
    testId: 'sqlite-shadow-section',
    title: '本书存储与可读 .md 镜像同步',
    summary: '查看本书 SQLite 正式数据库章节数并重建或同步分卷可读 Markdown 镜像文件',
    keywords: '存储 SQLite 数据库 可读镜像 .md Markdown 镜像 重建镜像 同步'
  },
  {
    id: 'book-backup-export',
    sectionId: 'project',
    scope: 'book',
    testId: 'workspace-backup-section',
    title: '本书完整备份与导出整书阅读稿',
    summary: '打包当前作品完整备份包，或导出干净的 TXT / Markdown 整书阅读稿',
    keywords: '完整备份 打包备份 备份 导出 阅读稿 TXT Markdown 整书导出 投稿'
  },
  {
    id: 'book-auto-backup',
    sectionId: 'project',
    scope: 'book',
    testId: 'auto-backup-card',
    title: '本书定时自动护稿备份',
    summary: '定时自动检测本书改动并写入备份目录，支持每日首次打开快照与保留上限',
    keywords: '定时备份 自动备份 护稿 备份目录 文件夹 保留份数 每日首次打开'
  }
] as const

export const settingsCategories = [
  { id: 'common', label: '常用', mark: '常', description: '外观、主题与阅读排版', sections: ['appearance'] },
  { id: 'ai', label: 'AI 与模型', mark: '模', description: 'API 接口、模型商店与资料范围', sections: ['connection', 'routing', 'local-models', 'context'] },
  { id: 'writing', label: '写作', mark: '写', description: '写作节奏、自动保存与提示词', sections: ['writing', 'prompts'] },
  { id: 'data', label: '数据与备份', mark: '库', description: '存储同步、备份恢复与整书导出', sections: ['project'] },
  { id: 'advanced', label: '高级', mark: '高', description: 'MCP 协议、Skydive 语音与采风', sections: ['advanced'] }
] as const

/** 旧子页定位兼容映射（research / about / mcp-voice 归一到 advanced，已下线的 trial 归一到 project）。 */
export const legacySettingsSectionIds: Record<string, string> = {
  research: 'advanced',
  about: 'advanced',
  'mcp-voice': 'advanced',
  trial: 'project'
}

export function normalizeSettingsSectionId(sectionId: string): string {
  return legacySettingsSectionIds[sectionId] || sectionId
}

export function categoryForSettingsSection(sectionId: string): (typeof settingsCategories)[number] {
  const id = normalizeSettingsSectionId(sectionId)
  return settingsCategories.find(category => (category.sections as readonly string[]).includes(id)) || settingsCategories[0]
}

/** 设置窗口只展示设置分类；档案馆归属纪事。 */
export function settingsSectionTitle(sectionId: string): string {
  return categoryForSettingsSection(sectionId).label
}

export function firstSettingsSection(categoryId: string): string {
  if (hostedModelMode() && categoryId === 'ai') return 'context'
  return settingsCategories.find(category => category.id === categoryId)?.sections[0] || settingsCategories[0].sections[0]
}

export function searchSettingsSections(query: string, categoryId?: string) {
  const normalized = query.trim().toLocaleLowerCase('zh-CN')
  return settingsSections.filter(section => {
    if (hostedModelMode() && hostedHiddenModelSections.has(section.id)) return false
    const category = categoryForSettingsSection(section.id)
    if (!normalized) return !categoryId || category.id === categoryId
    return `${section.label} ${section.description} ${section.keywords || ''}`.toLocaleLowerCase('zh-CN').includes(normalized)
  })
}

/** 分类标签共用搜索结果与分类内定义的顺序。 */
export function settingsSectionTabs(categoryId: string) {
  const category = settingsCategories.find(item => item.id === categoryId)
  if (!category) return []
  const order: readonly string[] = category.sections
  return searchSettingsSections('', category.id)
    .slice()
    .sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id))
}

export function sectionMatchesScope(sectionId: string, scope: SettingsScopeId): boolean {
  const id = normalizeSettingsSectionId(sectionId)
  const meta = settingsSections.find(item => item.id === id)
  if (!meta) return false
  return meta.scope === 'mixed' || meta.scope === scope
}

export function defaultSectionForScope(scope: SettingsScopeId, currentSectionId?: string): string {
  const id = normalizeSettingsSectionId(currentSectionId || '')
  if (id && sectionMatchesScope(id, scope)) return id
  if (scope === 'global') {
    if ((id === 'routing' || id === 'context') && !hostedModelMode()) return 'connection'
    return 'appearance'
  }
  if ((id === 'connection' || id === 'local-models') && !hostedModelMode()) return 'routing'
  return 'context'
}

export function searchSettingsCards(query: string, scope?: SettingsScopeId): SettingsSearchCardItem[] {
  const tokens = query
    .trim()
    .toLocaleLowerCase('zh-CN')
    .split(/\s+/)
    .filter(Boolean)
  return settingsCardCatalog.filter(card => {
    if (hostedModelMode() && hostedHiddenModelSections.has(card.sectionId)) return false
    if (scope && card.scope !== scope) return false
    if (!tokens.length) return true
    const section = settingsSections.find(item => item.id === card.sectionId)
    const haystack = `${card.title} ${card.summary} ${card.keywords} ${section?.label || ''}`.toLocaleLowerCase('zh-CN')
    return tokens.every(token => haystack.includes(token))
  })
}
