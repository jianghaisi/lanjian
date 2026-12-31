/**
 * 渲染层分卷 .md 目录路径格式化与差异化加载器路由表。
 * 与主进程 mirror-paths.ts 保持 1:1 路径规则一致，不跨层引用 main/。
 */

export type FolderMarkdownLoaderKind =
  | 'total-outline-md'
  | 'volume-outline-md'
  | 'chapter-outline-md'
  | 'manuscript-prose-md'
  | 'setting-md'
  | 'material-md'

export type WorkbenchLoaderKind =
  | FolderMarkdownLoaderKind
  | 'ai-chat'
  | 'chronicle-view'
  | 'plugins-view'
  | 'inspiration-view'
  | 'settings-view'

export type SettingMarkdownItem = {
  leafId: 'profile' | 'characters-foundation' | 'world' | 'realms' | 'system-template' | 'foreshadow-relations'
  activeKey: string
  fileName: string
  relativePath: string
  title: string
}

export type MaterialMarkdownItem = {
  leafId: 'ideas' | 'manual-sources' | 'web-research'
  sectionKey: 'notes' | 'manual' | 'research'
  fileName: string
  relativePath: string
  title: string
}

export const SETTING_MARKDOWN_ITEMS: readonly SettingMarkdownItem[] = [
  { leafId: 'profile', activeKey: 'profile', fileName: '作品定义', relativePath: '设定/作品定义', title: '作品定义' },
  { leafId: 'characters-foundation', activeKey: 'characters', fileName: '人物设定.md', relativePath: '设定/人物设定.md', title: '人物设定' },
  { leafId: 'world', activeKey: 'world', fileName: '世界观.md', relativePath: '设定/世界观.md', title: '世界观' },
  { leafId: 'realms', activeKey: 'realms', fileName: '境界与力量.md', relativePath: '设定/境界与力量.md', title: '境界与力量' },
  { leafId: 'system-template', activeKey: 'system', fileName: '金手指与系统模板.md', relativePath: '设定/金手指与系统模板.md', title: '金手指与系统模板' },
  { leafId: 'foreshadow-relations', activeKey: 'foreshadow-relations', fileName: '伏笔与关系.md', relativePath: '设定/伏笔与关系.md', title: '伏笔与人物关系' }
] as const

export const MATERIAL_MARKDOWN_ITEMS: readonly MaterialMarkdownItem[] = [
  { leafId: 'ideas', sectionKey: 'notes', fileName: '灵感便签.md', relativePath: '素材/灵感便签.md', title: '灵感便签' },
  { leafId: 'manual-sources', sectionKey: 'manual', fileName: '自备资料.md', relativePath: '素材/自备资料.md', title: '自备资料' },
  { leafId: 'web-research', sectionKey: 'research', fileName: '联网采风.md', relativePath: '素材/联网采风.md', title: '联网采风' }
] as const

export const UNASSIGNED_VOLUME_FOLDER = '未分卷'

function padTwo(num: number): string {
  const safe = Math.max(1, Math.trunc(Number(num) || 1))
  return safe < 100 ? String(safe).padStart(2, '0') : String(safe)
}

export function sanitizeMirrorSegment(raw: string | null | undefined, maxLength = 36): string {
  const cleaned = String(raw ?? '')
    .replace(/[<>:"/\\|?*\u0000-\u001F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\.+$/g, '')
    .trim()
  return cleaned.slice(0, maxLength).trim()
}

export function stripLeadingOrderPrefix(title: string | null | undefined, kind: 'volume' | 'chapter'): string {
  const raw = sanitizeMirrorSegment(title)
  if (!raw) return ''
  const pattern = kind === 'volume'
    ? /^第\s*[0-9零一二三四五六七八九十百千万]+\s*卷[\s:：·\-—_]*(.*)$/
    : /^第\s*[0-9零一二三四五六七八九十百千万]+\s*章[\s:：·\-—_]*(.*)$/
  const match = pattern.exec(raw)
  return match ? sanitizeMirrorSegment(match[1]) : raw
}

export function formatVolumeFolderName(volumeNumber: number | null | undefined, volumeTitle?: string | null): string {
  if (!volumeNumber || volumeNumber < 1) return UNASSIGNED_VOLUME_FOLDER
  const stripped = stripLeadingOrderPrefix(volumeTitle, 'volume')
  const base = `第${padTwo(volumeNumber)}卷`
  return stripped ? `${base}-${stripped}` : base
}

export function formatVolumeOutlineFileName(volumeNumber: number, volumeTitle?: string | null): string {
  return `${formatVolumeFolderName(volumeNumber, volumeTitle)}.md`
}

export function formatVolumeOutlineRelativePath(volumeNumber: number, volumeTitle?: string | null): string {
  return `卷纲/${formatVolumeOutlineFileName(volumeNumber, volumeTitle)}`
}

export function formatChapterMarkdownFileName(chapterNumber: number, chapterTitle?: string | null, fallback = ''): string {
  const stripped = stripLeadingOrderPrefix(chapterTitle, 'chapter') || sanitizeMirrorSegment(fallback)
  return stripped ? `第${padTwo(chapterNumber)}章-${stripped}.md` : `第${padTwo(chapterNumber)}章.md`
}

export function formatChapterOutlineRelativePath(
  volumeNumber: number | null | undefined,
  volumeTitle: string | null | undefined,
  chapterNumber: number,
  chapterTitle?: string | null
): string {
  return `章纲/${formatVolumeFolderName(volumeNumber, volumeTitle)}/${formatChapterMarkdownFileName(chapterNumber, chapterTitle)}`
}

export function formatChapterProseRelativePath(
  volumeNumber: number | null | undefined,
  volumeTitle: string | null | undefined,
  chapterNumber: number,
  chapterTitle?: string | null
): string {
  return `正文/${formatVolumeFolderName(volumeNumber, volumeTitle)}/${formatChapterMarkdownFileName(chapterNumber, chapterTitle)}`
}

export function resolveFolderMarkdownLoader(relativePath: string): {
  kind: FolderMarkdownLoaderKind
  loaderLabel: string
  icon: string
} | null {
  const normalized = String(relativePath || '').replace(/\\/g, '/').trim()
  if (normalized === '设定/作品定义') {
    return { kind: 'setting-md', loaderLabel: '作品定义', icon: 'settings' }
  }
  if (!normalized.toLowerCase().endsWith('.md')) return null
  if (normalized === '总纲.md' || normalized === '大纲/总纲.md') {
    return { kind: 'total-outline-md', loaderLabel: '总纲 .md 加载器', icon: 'file-md' }
  }
  if (normalized.startsWith('卷纲/') || normalized.startsWith('大纲/卷纲/')) {
    return { kind: 'volume-outline-md', loaderLabel: '详细卷纲 .md 加载器', icon: 'layers' }
  }
  if (normalized.startsWith('章纲/') || normalized.startsWith('大纲/章纲/')) {
    return { kind: 'chapter-outline-md', loaderLabel: '详细章纲与纪事计划加载器', icon: 'file-code' }
  }
  if (normalized.startsWith('正文/')) {
    return { kind: 'manuscript-prose-md', loaderLabel: '正式正文 CodeMirror 6 加载器', icon: 'file-md' }
  }
  if (normalized.startsWith('设定/')) {
    return { kind: 'setting-md', loaderLabel: '核心设定 .md 加载器', icon: 'database' }
  }
  if (normalized.startsWith('素材/')) {
    return { kind: 'material-md', loaderLabel: '创作素材与采风 .md 加载器', icon: 'globe' }
  }
  return null
}

export function loaderBadgeLabelForKind(kind: WorkbenchLoaderKind): string {
  switch (kind) {
    case 'ai-chat':
      return '统一 AI 创作 Agent'
    case 'total-outline-md':
      return '总纲 .md 加载器'
    case 'volume-outline-md':
      return '详细卷纲 .md 加载器'
    case 'chapter-outline-md':
      return '详细章纲 + 四要素纪事计划加载器'
    case 'manuscript-prose-md':
      return '正式正文 CodeMirror 6 加载器'
    case 'setting-md':
      return '核心设定 .md 加载器'
    case 'material-md':
      return '素材与采风 .md 加载器'
    case 'chronicle-view':
      return '纪事·档案馆·沙盘视图'
    case 'plugins-view':
      return '写作插件市场与本书编排'
    case 'inspiration-view':
      return '灵感知识库'
    case 'settings-view':
      return '设置中心'
  }
}
