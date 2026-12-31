export type SavedEditorCursorView = {
  anchor: number
  head: number
  top: number
  left: number
}

export type SavedTabRecord = {
  uri: string
  kind: string
  label: string
  relativePath: string
  icon: string
  closable: boolean
  payload?: {
    volume?: number | null
    chapterId?: number | null
    plannedOnly?: boolean
    leafId?: string
    timelineMode?: string
  }
}

export type SavedBookLastEdit = {
  updatedAt: string
  chapterId: number | null
  chapterTitle?: string
  chapterPosition?: number | null
  active: string
  outlineMode?: string
  selectedVolume?: number | null
  plannedChapterId?: number | null
  materialSection?: string
  timelineMode?: string
  activeTabUri?: string
  activeTabLabel?: string
  openTabs?: SavedTabRecord[]
  editorViews?: Record<string, SavedEditorCursorView>
}

const STORAGE_KEY = 'lanjian.bookLastEdit.v1'
const MAX_BOOKS = 48
const MAX_OPEN_TABS = 12

export function normalizeBookSessionKey(bookPath: string | null | undefined): string {
  return String(bookPath || '')
    .trim()
    .replaceAll('/', '\\')
    .replace(/\\+$/, '')
    .toLowerCase()
}

function readStore(storage?: Pick<Storage, 'getItem'> | null): Record<string, SavedBookLastEdit> {
  const host = storage ?? (typeof window !== 'undefined' ? window.localStorage : null)
  if (!host) return {}
  try {
    const raw = host.getItem(STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
  } catch {
    return {}
  }
}

function writeStore(
  records: Record<string, SavedBookLastEdit>,
  storage?: Pick<Storage, 'setItem'> | null
): void {
  const host = storage ?? (typeof window !== 'undefined' ? window.localStorage : null)
  if (!host) return
  try {
    const entries = Object.entries(records)
      .sort(([, a], [, b]) => String(b?.updatedAt || '').localeCompare(String(a?.updatedAt || '')))
      .slice(0, MAX_BOOKS)
    host.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(entries)))
  } catch {
    // Ignore quota failures; workspace editing never blocks on localStorage.
  }
}

export function readBookLastEdit(
  bookPath: string | null | undefined,
  storage?: Pick<Storage, 'getItem'> | null
): SavedBookLastEdit | null {
  const key = normalizeBookSessionKey(bookPath)
  if (!key) return null
  const record = readStore(storage)[key]
  return record && typeof record === 'object' ? record : null
}

export function writeBookLastEdit(
  bookPath: string | null | undefined,
  patch: Partial<SavedBookLastEdit>,
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null
): SavedBookLastEdit | null {
  const key = normalizeBookSessionKey(bookPath)
  if (!key) return null
  const all = readStore(storage)
  const previous = all[key]
  const mergedViews: Record<string, SavedEditorCursorView> = {
    ...(previous?.editorViews ?? {}),
    ...(patch.editorViews ?? {})
  }
  const openTabs = Array.isArray(patch.openTabs)
    ? patch.openTabs.slice(-MAX_OPEN_TABS)
    : previous?.openTabs

  const next: SavedBookLastEdit = {
    updatedAt: new Date().toISOString(),
    chapterId: patch.chapterId !== undefined ? patch.chapterId : (previous?.chapterId ?? null),
    chapterTitle: patch.chapterTitle !== undefined ? patch.chapterTitle : previous?.chapterTitle,
    chapterPosition: patch.chapterPosition !== undefined ? patch.chapterPosition : previous?.chapterPosition,
    active: patch.active || previous?.active || 'desk',
    outlineMode: patch.outlineMode !== undefined ? patch.outlineMode : previous?.outlineMode,
    selectedVolume: patch.selectedVolume !== undefined ? patch.selectedVolume : previous?.selectedVolume,
    plannedChapterId: patch.plannedChapterId !== undefined ? patch.plannedChapterId : previous?.plannedChapterId,
    materialSection: patch.materialSection !== undefined ? patch.materialSection : previous?.materialSection,
    timelineMode: patch.timelineMode !== undefined ? patch.timelineMode : previous?.timelineMode,
    activeTabUri: patch.activeTabUri !== undefined ? patch.activeTabUri : previous?.activeTabUri,
    activeTabLabel: patch.activeTabLabel !== undefined ? patch.activeTabLabel : previous?.activeTabLabel,
    openTabs,
    editorViews: mergedViews
  }
  all[key] = next
  writeStore(all, storage)
  return next
}
