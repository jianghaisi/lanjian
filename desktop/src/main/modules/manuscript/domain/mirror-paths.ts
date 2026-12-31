export type MirrorDocumentKind = 'body' | 'outline' | 'setting' | 'material'

export type VolumeDescriptor = {
  volume: number
  title?: string | null
}

const UNASSIGNED_VOLUME_FOLDER = '未分卷'

const REDUNDANT_VOLUME_PREFIX = /^第(?:\d+|[零一二三四五六七八九十百千]+)卷(?:[-－—_ ·\s]+|$)/u
const REDUNDANT_OUTLINE_SUFFIX = /[-－—_ ·\s]*(?:详细卷纲|卷纲|大纲)$/u
const REDUNDANT_CHAPTER_PREFIX = /^第(?:\d+|[零一二三四五六七八九十百千]+)章(?:[-－—_ ·\s]+|$)/u
const REDUNDANT_CHAPTER_OUTLINE_SUFFIX = /[-－—_ ·\s]*(?:详细章纲|章纲)$/u

/** Sanitize a human title for cross-platform filesystem segments without trailing spaces or dots. */
export function sanitizeMirrorSegment(raw: string | null | undefined, fallback = ''): string {
  const cleaned = String(raw ?? '')
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/g, '')
  return cleaned || fallback
}

export function padMirrorNumber(value: number): string {
  return String(Math.max(1, Math.trunc(value))).padStart(2, '0')
}

export function formatVolumeFolderSegment(volume: number, rawTitle?: string | null): string {
  const stripped = String(rawTitle ?? '')
    .trim()
    .replace(REDUNDANT_VOLUME_PREFIX, '')
    .replace(REDUNDANT_OUTLINE_SUFFIX, '')
    .trim()
  const cleanTitle = sanitizeMirrorSegment(stripped)
  const prefix = `第${padMirrorNumber(volume)}卷`
  return cleanTitle ? `${prefix}-${cleanTitle}` : prefix
}

export function formatChapterMarkdownFileName(
  chapterNumber: number,
  rawTitle?: string | null,
  options?: { stripOutlineSuffix?: boolean }
): string {
  let stripped = String(rawTitle ?? '').trim().replace(REDUNDANT_CHAPTER_PREFIX, '').trim()
  if (options?.stripOutlineSuffix) {
    stripped = stripped.replace(REDUNDANT_CHAPTER_OUTLINE_SUFFIX, '').trim()
  }
  const cleanTitle = sanitizeMirrorSegment(stripped)
  const prefix = `第${padMirrorNumber(chapterNumber)}章`
  return cleanTitle ? `${prefix}-${cleanTitle}.md` : `${prefix}.md`
}

export function totalOutlineMirrorPath(): string {
  return '总纲.md'
}

export function volumeOutlineMirrorPath(volume: number, volumeTitle?: string | null): string {
  return `卷纲/${formatVolumeFolderSegment(volume, volumeTitle)}.md`
}

export function chapterOutlineMirrorPath(
  chapterNumber: number,
  chapterTitle?: string | null,
  volume?: VolumeDescriptor | null
): string {
  const folder = volume && Number.isSafeInteger(volume.volume) && volume.volume >= 1
    ? formatVolumeFolderSegment(volume.volume, volume.title)
    : UNASSIGNED_VOLUME_FOLDER
  return `章纲/${folder}/${formatChapterMarkdownFileName(chapterNumber, chapterTitle, { stripOutlineSuffix: true })}`
}

export function chapterProseMirrorPath(
  chapterNumber: number,
  chapterTitle?: string | null,
  volume?: VolumeDescriptor | null
): string {
  const folder = volume && Number.isSafeInteger(volume.volume) && volume.volume >= 1
    ? formatVolumeFolderSegment(volume.volume, volume.title)
    : UNASSIGNED_VOLUME_FOLDER
  return `正文/${folder}/${formatChapterMarkdownFileName(chapterNumber, chapterTitle)}`
}

export type SettingMarkdownKind = 'profile' | 'world' | 'characters' | 'realms' | 'system'

export function settingMirrorPath(kind: SettingMarkdownKind): string {
  switch (kind) {
    case 'profile': return '设定/作品定义.md'
    case 'world': return '设定/世界观.md'
    case 'characters': return '设定/人物设定.md'
    case 'realms': return '设定/境界与力量.md'
    case 'system': return '设定/金手指与系统模板.md'
  }
}

export type MaterialMarkdownCategory = 'notes' | 'manual' | 'web'

export function materialMirrorPath(category: MaterialMarkdownCategory, idOrIndex: string | number, title?: string | null): string {
  const folder = category === 'notes' ? '灵感便签' : category === 'manual' ? '自备资料' : '联网采风'
  const cleanTitle = sanitizeMirrorSegment(title, '未命名')
  const suffix = sanitizeMirrorSegment(String(idOrIndex)).slice(0, 12)
  return `素材/${folder}/${ suffix ? `${suffix}-${cleanTitle}` : cleanTitle }.md`
}

function hasSafeRelativeMarkdownSegments(path: string): boolean {
  if (typeof path !== 'string' || !path || path.length > 1024 || !path.endsWith('.md')) return false
  if (/[\\:\0]/.test(path)) return false
  const parts = path.split('/')
  return parts.every((part) => Boolean(part) && part !== '.' && part !== '..' && !/[ .]$/.test(part))
}

/** True for current V3 volume-grouped body paths (`正文/<卷>/第XX章*.md`) and legacy flat paths (`正文/第X章*.md`). */
export function isValidBodyMirrorRelativePath(path: string): boolean {
  if (!hasSafeRelativeMarkdownSegments(path)) return false
  const parts = path.split('/')
  return parts[0] === '正文' && (parts.length === 2 || parts.length === 3)
}

/** True for current V3 outline paths (`总纲.md`, `卷纲/*.md`, `章纲/<卷>/*.md`) and legacy `大纲/**` paths. */
export function isValidOutlineMirrorRelativePath(path: string): boolean {
  if (!hasSafeRelativeMarkdownSegments(path)) return false
  if (path === '总纲.md') return true
  const parts = path.split('/')
  if (parts[0] === '卷纲' && parts.length === 2) return true
  if (parts[0] === '章纲' && parts.length === 3) return true
  if (parts[0] === '大纲' && (parts.length === 2 || (parts.length === 3 && parts[1] === '章纲'))) return true
  return false
}

export function isValidManuscriptOrOutlineMirrorPath(path: string, kind?: 'body' | 'outline'): boolean {
  if (kind === 'body') return isValidBodyMirrorRelativePath(path)
  if (kind === 'outline') return isValidOutlineMirrorRelativePath(path)
  return isValidBodyMirrorRelativePath(path) || isValidOutlineMirrorRelativePath(path)
}

/** Detects whether a recorded mirror path is still using the pre-V3 flat layout. */
export function isLegacyFlatMirrorRelativePath(path: string, kind: 'body' | 'outline'): boolean {
  if (kind === 'outline') return path.startsWith('大纲/')
  if (kind === 'body') return path.startsWith('正文/') && path.split('/').length === 2
  return false
}

/** Folder-based loader category used by the VS Code Resource Explorer. */
export type FolderMarkdownLoaderKind =
  | 'total-outline'
  | 'volume-outline'
  | 'chapter-outline'
  | 'manuscript-prose'
  | 'setting'
  | 'material'

export function classifyFolderMarkdownPath(relativePath: string): FolderMarkdownLoaderKind | null {
  if (relativePath === '总纲.md' || relativePath === '大纲/总纲.md') return 'total-outline'
  if (relativePath.startsWith('卷纲/')) return 'volume-outline'
  if (relativePath.startsWith('章纲/') || relativePath.startsWith('大纲/章纲/')) return 'chapter-outline'
  if (relativePath.startsWith('大纲/')) return 'volume-outline'
  if (relativePath.startsWith('正文/')) return 'manuscript-prose'
  if (relativePath.startsWith('设定/')) return 'setting'
  if (relativePath.startsWith('素材/')) return 'material'
  return null
}
