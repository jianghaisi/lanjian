<script setup lang="ts">
import { computed, nextTick, reactive, ref, watch } from 'vue'
import ManuscriptExportDialog from '../../features/manuscript/components/ManuscriptExportDialog.vue'
import UiMenu from '../../ui/UiMenu.vue'
import UiAlert from '../../ui/feedback/UiAlert.vue'
import WorkbenchIcon from '../../ui/WorkbenchIcon.vue'
import ExplorerContextMenu, { type ExplorerContextMenuItem } from './ExplorerContextMenu.vue'
import {
  MATERIAL_MARKDOWN_ITEMS,
  SETTING_MARKDOWN_ITEMS,
  UNASSIGNED_VOLUME_FOLDER,
  formatChapterMarkdownFileName,
  formatChapterOutlineRelativePath,
  formatChapterProseRelativePath,
  formatVolumeFolderName,
  formatVolumeOutlineFileName,
  formatVolumeOutlineRelativePath
} from '../services/folder-markdown-routing'
import { useWorkspace } from '../workspace-context'

const workspace = useWorkspace()
const {
  desktop,
  notifications,
  current,
  active,
  sidebarActivity,
  globalSearchQuery,
  activeTabUri,
  busy,
  chapters,
  selectedId,
  selectedVolume,
  chapterTitle,
  saveChapter,
  chapterTreeQuery,
  chapterOrderIssue,
  chapterTrashOpen,
  openChapterTrash,
  newChapter,
  requestDeleteChapter,
  outlinePlanning,
  planningDraft,
  outlineFullCatalog,
  plannedChapter,
  plannedChapterTitle,
  flushPlannedChapterSave,
  refreshStandaloneOutlineCatalog,
  refreshWorkflow,
  openPlanningVolumeCreator,
  renameOutlineVolume,
  deleteOutlineVolume,
  deletePlannedChapterOutline,
  createPlanningChapter,
  requestPlanningChapterDetail,
  planningDetailRunning,
  outlinePlanningIssue,
  bookProfile,
  ideas,
  manualSourceCount,
  webSourceCount,
  manualSources,
  webSources,
  totalOutline,
  foundation,
  realms,
  unifiedMdDrafts,
  openTxtImport,
  exportSelectedChapters,
  importRecoveries,
  recoveryBusyId,
  resumeImportManifest,
  workspaceBootstrapIssues,
  workspaceOpening,
  workspaceDirectoryHydrated,
  workspaceRecoveryBusy,
  workspaceRecoveryFeedback,
  recheckWorkspaceIssues,
  workspaceIssueDiagnostic,
  copyWorkspaceIssueDiagnostic,
  recoverDamagedPlanningDraft,
  recoverDamagedPromptProfile,
  revealBootstrapIssue,
  mirrorLayoutPreview,
  openMirrorLayoutMigrationDialog,
  openExplorerTotalOutline,
  openExplorerVolumeOutline,
  openExplorerChapterOutline,
  openExplorerProseChapter,
  openExplorerSettingMarkdown,
  openExplorerMaterialMarkdown,
  askAiForActiveDocument
} = workspace

function triggerExplorerVolumeChaptersAi(volume: number) {
  if (planningDraft.value) {
    requestPlanningChapterDetail(volume)
    return
  }
  const perVol = bookProfile.value?.chaptersPerVolume || 30
  void openExplorerVolumeOutline(volume, mergedVolumes.value.find(v => v.volume === volume)?.title || '', false)
  void askAiForActiveDocument?.(
    `请结合本书总纲与第 ${volume} 卷卷纲，按每卷 ${perVol} 章规格规划第 ${volume} 卷的分章章纲列表：`
  )
}

const openFolders = reactive<Record<string, boolean>>({
  settings: true,
  materials: false,
  volumeOutlines: true,
  chapterOutlines: true,
  prose: true
})

const isBookOpening = computed(() =>
  workspaceDirectoryHydrated ? !workspaceDirectoryHydrated.value : Boolean(workspaceOpening?.value)
)

watch(
  () => [current.value?.path, isBookOpening.value] as const,
  ([bookPath, opening], prev) => {
    const prevPath = prev?.[0]
    const prevOpening = prev?.[1]
    if (bookPath !== prevPath || (prevOpening && !opening)) {
      for (const key of Object.keys(openFolders)) {
        if (key.startsWith('co-vol-') || key.startsWith('prose-vol-')) {
          delete openFolders[key]
        }
      }
      const chLen = chapters.value?.length || 0
      openFolders.settings = chLen <= 60
      openFolders.materials = false
      openFolders.volumeOutlines = true
      openFolders.chapterOutlines = chLen <= 120
      openFolders.prose = true
      cancelInlineRename()
    }
  }
)

const mergedVolumes = computed<Array<{ volume: number; title: string; draftOnly?: boolean }>>(() => {
  const formal = (outlinePlanning.value?.volumes ?? []).map((item: any) => ({
    volume: Number(item.volume),
    title: String(item.title || '')
  }))
  const formalNumbers = new Set(formal.map((v: { volume: number }) => v.volume))
  const draft = (planningDraft.value?.volumes ?? [])
    .filter((item: any) => !formalNumbers.has(Number(item.order)))
    .map((item: any) => ({
      volume: Number(item.order),
      title: String(item.title || ''),
      draftOnly: true
    }))
  return [...formal, ...draft].sort((a, b) => a.volume - b.volume)
})

const activeSelectedChapterVolume = computed<number | null>(() => {
  const id = selectedId.value
  if (!id) return selectedVolume.value || null
  const p = (outlinePlanning.value?.chapterPlacements ?? []).find((item: any) => Number(item.chapterId) === Number(id))
  if (p?.volume) return Number(p.volume)
  return selectedVolume.value || null
})

function defaultVolumeSubfolderOpen(volume: number | null): boolean {
  const totalChapters = chapters.value?.length || 0
  if (totalChapters <= 60 && mergedVolumes.value.length <= 2) return true
  const primaryVol = activeSelectedChapterVolume.value ?? mergedVolumes.value[0]?.volume ?? 1
  return volume === primaryVol
}

function isFolderOpen(key: string, defaultOpen = true): boolean {
  if (filterQuery.value && (key === 'chapterOutlines' || key === 'prose' || key === 'volumeOutlines' || key.startsWith('co-vol-') || key.startsWith('prose-vol-'))) {
    return true
  }
  if (!(key in openFolders)) return defaultOpen
  return Boolean(openFolders[key])
}

function toggleFolder(key: string, defaultOpen = true) {
  const currentOpen = key in openFolders ? Boolean(openFolders[key]) : defaultOpen
  openFolders[key] = !currentOpen
}

function collapseAllFolders() {
  openFolders.settings = false
  openFolders.materials = false
  openFolders.volumeOutlines = false
  openFolders.chapterOutlines = false
  openFolders.prose = false
  for (const vol of mergedVolumes.value) {
    openFolders[`co-vol-${vol.volume}`] = false
    openFolders[`prose-vol-${vol.volume}`] = false
  }
  openFolders['co-vol-unassigned'] = false
  openFolders['prose-vol-unassigned'] = false
}

const filterQuery = computed(() => String(chapterTreeQuery.value || '').trim().toLocaleLowerCase('zh-CN'))

function matchesFilter(text: string): boolean {
  if (!filterQuery.value) return true
  return text.toLocaleLowerCase('zh-CN').includes(filterQuery.value)
}

const chapterOutlineVolumeGroups = computed(() => {
  if (isBookOpening.value) return []
  const catalog: any[] = outlineFullCatalog.value ?? []
  const byVol = new Map<number | null, any[]>()
  for (const vol of mergedVolumes.value) byVol.set(vol.volume, [])
  for (const item of catalog) {
    const volNo = item.volume && Number(item.volume) > 0 ? Number(item.volume) : null
    if (!byVol.has(volNo)) byVol.set(volNo, [])
    const label = formatChapterMarkdownFileName(item.position ?? item.id, item.title)
    if (matchesFilter(label) || matchesFilter(String(item.title || ''))) {
      byVol.get(volNo)!.push({ ...item, fileName: label })
    }
  }
  const groups: Array<{ key: string; volume: number | null; volumeTitle: string; draftOnly?: boolean; folderName: string; items: any[] }> = []
  for (const [volNo, items] of byVol.entries()) {
    if (volNo === null && items.length === 0) continue
    if (filterQuery.value && items.length === 0) continue
    const meta = mergedVolumes.value.find(v => v.volume === volNo)
    groups.push({
      key: `co-vol-${volNo ?? 'unassigned'}`,
      volume: volNo,
      volumeTitle: meta?.title || '',
      draftOnly: meta?.draftOnly,
      folderName: volNo ? formatVolumeFolderName(volNo, meta?.title) : UNASSIGNED_VOLUME_FOLDER,
      items
    })
  }
  return groups
})

const proseVolumeGroups = computed(() => {
  if (isBookOpening.value) return []
  const list: any[] = chapters.value ?? []
  const placements: any[] = outlinePlanning.value?.chapterPlacements ?? []
  const placementMap = new Map<number, number>()
  for (const p of placements) {
    if (p?.chapterId && p?.volume) placementMap.set(Number(p.chapterId), Number(p.volume))
  }
  const catalogTitleById = new Map<number, string>()
  for (const c of outlineFullCatalog.value ?? []) {
    if (c?.id && c?.title) catalogTitleById.set(Number(c.id), String(c.title))
  }
  const byVol = new Map<number | null, any[]>()
  for (const vol of mergedVolumes.value) byVol.set(vol.volume, [])
  list.forEach((ch, idx) => {
    const volNo = placementMap.get(Number(ch.id)) ?? null
    if (!byVol.has(volNo)) byVol.set(volNo, [])
    const chapterNo = ch.position ?? idx + 1
    const baseTitle = ch.title || catalogTitleById.get(Number(ch.id)) || ''
    const fileName = formatChapterMarkdownFileName(chapterNo, baseTitle)
    if (matchesFilter(fileName) || matchesFilter(String(baseTitle || ''))) {
      byVol.get(volNo)!.push({ ...ch, chapterNo, volume: volNo, displayTitle: baseTitle, fileName })
    }
  })
  const groups: Array<{ key: string; volume: number | null; volumeTitle: string; draftOnly?: boolean; folderName: string; items: any[] }> = []
  for (const [volNo, items] of byVol.entries()) {
    if (volNo === null && items.length === 0) continue
    if (filterQuery.value && items.length === 0) continue
    const meta = mergedVolumes.value.find(v => v.volume === volNo)
    groups.push({
      key: `prose-vol-${volNo ?? 'unassigned'}`,
      volume: volNo,
      volumeTitle: meta?.title || '',
      draftOnly: meta?.draftOnly,
      folderName: volNo ? formatVolumeFolderName(volNo, meta?.title) : UNASSIGNED_VOLUME_FOLDER,
      items
    })
  }
  return groups
})

function displayProseChapterFileName(ch: any): string {
  if (selectedId.value === ch.id && chapterTitle.value) {
    return formatChapterMarkdownFileName(ch.chapterNo, chapterTitle.value)
  }
  return ch.fileName
}

// Full-book cross-folder search results (with early break cap for 900-chapter books)
const globalSearchResults = computed(() => {
  const q = String(globalSearchQuery.value || '').trim().toLocaleLowerCase('zh-CN')
  if (!q) return []
  const MAX_HITS = 60
  const results: Array<{
    id: string
    path: string
    snippet: string
    open: () => Promise<void> | void
    split: () => Promise<void> | void
  }> = []

  if (String(totalOutline.value || '').toLocaleLowerCase('zh-CN').includes(q) || '总纲.md'.includes(q)) {
    results.push({
      id: 'total-outline',
      path: '总纲.md',
      snippet: String(totalOutline.value || '全书总纲').slice(0, 80),
      open: () => openExplorerTotalOutline(false),
      split: () => openExplorerTotalOutline(true)
    })
  }

  for (const vol of mergedVolumes.value) {
    if (results.length >= MAX_HITS) return results
    const fileName = formatVolumeOutlineFileName(vol.volume, vol.title)
    if (fileName.toLocaleLowerCase('zh-CN').includes(q)) {
      results.push({
        id: `vol-${vol.volume}`,
        path: `卷纲/${fileName}`,
        snippet: `第 ${vol.volume} 卷详细卷纲`,
        open: () => openExplorerVolumeOutline(vol.volume, vol.title, false),
        split: () => openExplorerVolumeOutline(vol.volume, vol.title, true)
      })
    }
  }

  for (const item of outlineFullCatalog.value ?? []) {
    if (results.length >= MAX_HITS) return results
    const volMeta = mergedVolumes.value.find(v => v.volume === item.volume)
    const folder = formatVolumeFolderName(item.volume, volMeta?.title)
    const fileName = formatChapterMarkdownFileName(item.position ?? item.id, item.title, '未命名章纲')
    const rel = `章纲/${folder}/${fileName}`
    if (rel.toLocaleLowerCase('zh-CN').includes(q) || String(item.summary || '').toLocaleLowerCase('zh-CN').includes(q)) {
      results.push({
        id: `co-${item.id}`,
        path: rel,
        snippet: String(item.summary || item.title || '详细章纲与纪事计划').slice(0, 80),
        open: () => openExplorerChapterOutline(item, false),
        split: () => openExplorerChapterOutline(item, true)
      })
    }
  }

  const proseList = chapters.value ?? []
  const placements = outlinePlanning.value?.chapterPlacements ?? []
  const placementMap = new Map<number, number>()
  for (const p of placements) {
    if (p?.chapterId && p?.volume) placementMap.set(Number(p.chapterId), Number(p.volume))
  }
  for (let idx = 0; idx < proseList.length; idx++) {
    if (results.length >= MAX_HITS) return results
    const ch = proseList[idx]!
    const chapterNo = ch.position ?? idx + 1
    const fileName = formatChapterMarkdownFileName(chapterNo, ch.title, '未命名')
    const volNo = placementMap.get(Number(ch.id)) ?? null
    const volMeta = mergedVolumes.value.find(v => v.volume === volNo)
    const rel = `正文/${formatVolumeFolderName(volNo, volMeta?.title)}/${fileName}`
    if (rel.toLocaleLowerCase('zh-CN').includes(q)) {
      results.push({
        id: `prose-${ch.id}`,
        path: rel,
        snippet: `正式章节正文 · ${(ch.word_count || 0).toLocaleString()} 字`,
        open: () => openExplorerProseChapter(ch, false),
        split: () => openExplorerProseChapter(ch, true)
      })
    }
  }

  if (results.length < MAX_HITS && String(foundation.value?.worldView || '').toLocaleLowerCase('zh-CN').includes(q)) {
    results.push({
      id: 'setting-world',
      path: '设定/世界观.md',
      snippet: String(foundation.value?.worldView || '').slice(0, 80),
      open: () => openExplorerSettingMarkdown('world', false),
      split: () => openExplorerSettingMarkdown('world', true)
    })
  }

  if (results.length < MAX_HITS && String(unifiedMdDrafts?.characters || '').toLocaleLowerCase('zh-CN').includes(q)) {
    results.push({
      id: 'setting-characters',
      path: '设定/人物设定.md',
      snippet: String(unifiedMdDrafts?.characters || '').slice(0, 80),
      open: () => openExplorerSettingMarkdown('characters-foundation', false),
      split: () => openExplorerSettingMarkdown('characters-foundation', true)
    })
  }

  if (results.length < MAX_HITS && String(unifiedMdDrafts?.foreshadows || '').toLocaleLowerCase('zh-CN').includes(q)) {
    results.push({
      id: 'setting-foreshadows',
      path: '设定/伏笔与关系.md',
      snippet: String(unifiedMdDrafts?.foreshadows || '').slice(0, 80),
      open: () => openExplorerSettingMarkdown('foreshadow-relations', false),
      split: () => openExplorerSettingMarkdown('foreshadow-relations', true)
    })
  }

  for (const source of [...(manualSources.value ?? []), ...(webSources.value ?? [])]) {
    if (results.length >= MAX_HITS) return results
    const hay = `${source.title || ''} ${source.excerpt || ''}`.toLocaleLowerCase('zh-CN')
    if (hay.includes(q)) {
      const isWeb = source.sourceType !== 'manual'
      results.push({
        id: `src-${source.id}`,
        path: isWeb ? `素材/联网采风.md` : `素材/自备资料.md`,
        snippet: `${source.title}：${String(source.excerpt || '').slice(0, 64)}`,
        open: () => openExplorerMaterialMarkdown(isWeb ? 'web-research' : 'manual-sources', false),
        split: () => openExplorerMaterialMarkdown(isWeb ? 'web-research' : 'manual-sources', true)
      })
    }
  }

  return results
})

const exportDialog = ref<any>(null)
const transferUiMenu = ref<any>(null)

const transferItems = computed(() => [
  {
    key: 'inside-work-item',
    label: '导入文稿',
    icon: 'upload',
    description: '识别 TXT / MD / Word 章节并新建或续写',
    testId: 'import-manuscript-in-book',
    disabled: busy.value
  },
  {
    key: 'export',
    label: '批量导出',
    icon: 'download',
    description: '选择章节或整书导出 TXT / Markdown',
    testId: 'export-manuscript-in-book',
    disabled: busy.value || !chapters.value?.length || Boolean(chapterOrderIssue.value)
  }
])

const explorerSearchMode = ref<'tree' | 'fulltext'>('tree')

function openTransferMenu(event: MouseEvent) {
  void transferUiMenu.value?.show({ kind: 'trigger', el: event.currentTarget })
}

function transfer(action: string) {
  if (action === 'export') return exportDialog.value?.open()
  return openTxtImport(action)
}

async function createChapterInVolume(volume: number | null = null) {
  if (volume) await newChapter(volume)
  else await newChapter()
  const target = (chapters.value ?? []).find((c: any) => c.id === selectedId.value)
  if (target) {
    await openExplorerProseChapter(target, false)
  }
}

async function createChapterOutlineAndOpen(volume: number | null = null) {
  const targetVol = volume ?? selectedVolume.value ?? mergedVolumes.value.at(-1)?.volume ?? null
  await createPlanningChapter(targetVol)
  const item = (outlineFullCatalog.value ?? []).find((c: any) => c.id === selectedId.value)
  if (item) {
    await openExplorerChapterOutline({ ...item, volume: item.volume ?? targetVol }, false)
  }
}

// ============================================================================
// VS Code Inline Rename (F2 / Right-Click 重命名...) & Right-Click Context Menu
// ============================================================================
type RenameTarget =
  | {
      rowKey: string
      kind: 'volume'
      volume: number
      prefixLabel: string
      initialTitle: string
    }
  | {
      rowKey: string
      kind: 'chapter'
      chapterId: number
      plannedOnly: boolean
      prefixLabel: string
      initialTitle: string
    }

const inlineRenameTarget = ref<RenameTarget | null>(null)
const inlineRenameDraft = ref('')
const inlineRenameInputRef = ref<HTMLInputElement | HTMLInputElement[] | null>(null)
let committingRename = false

function stripLeadingNumberingAndExtension(raw: string, kind: 'volume' | 'chapter'): string {
  let text = String(raw || '').trim()
  text = text.replace(/\.md$/i, '').trim()
  if (kind === 'volume') {
    text = text.replace(/^第\s*[0-9零一二三四五六七八九十百千万]+\s*卷[\s\-_—:：·]*/u, '').trim()
  } else {
    text = text.replace(/^第\s*[0-9零一二三四五六七八九十百千万]+\s*章[\s\-_—:：·]*/u, '').trim()
  }
  return text
}

function focusInlineRenameInput() {
  void nextTick(() => {
    const raw = inlineRenameInputRef.value
    const el = Array.isArray(raw) ? raw[0] : raw
    if (el) {
      el.focus()
      el.select()
    }
  })
}

function startVolumeInlineRename(rowKey: string, volume: number, currentTitle: string) {
  if (outlinePlanningIssue.value || busy.value) return
  const pad = String(volume).padStart(2, '0')
  const cleaned = stripLeadingNumberingAndExtension(currentTitle, 'volume')
  inlineRenameTarget.value = {
    rowKey,
    kind: 'volume',
    volume,
    prefixLabel: `第${pad}卷-`,
    initialTitle: cleaned
  }
  inlineRenameDraft.value = cleaned || currentTitle || `第${volume}卷`
  focusInlineRenameInput()
}

function startChapterInlineRename(rowKey: string, chapterId: number, chapterNo: number, currentTitle: string, plannedOnly = false) {
  if (chapterOrderIssue.value || busy.value) return
  const pad = String(chapterNo).padStart(2, '0')
  const cleaned = stripLeadingNumberingAndExtension(currentTitle, 'chapter')
  inlineRenameTarget.value = {
    rowKey,
    kind: 'chapter',
    chapterId,
    plannedOnly,
    prefixLabel: `第${pad}章-`,
    initialTitle: cleaned
  }
  inlineRenameDraft.value = cleaned || currentTitle || '未命名'
  focusInlineRenameInput()
}

function cancelInlineRename() {
  inlineRenameTarget.value = null
  inlineRenameDraft.value = ''
}

async function renameWrittenChapterById(chapterId: number, nextTitle: string) {
  if (selectedId.value === chapterId) {
    chapterTitle.value = nextTitle
    await saveChapter?.()
    await refreshWorkflow?.()
    return
  }
  const full = await desktop.chapters.get(chapterId)
  await desktop.chapters.update(chapterId, {
    title: nextTitle,
    content: full.content,
    reason: 'manual',
    expectedRevision: full.revision
  })
  chapters.value = await desktop.chapters.list()
  await refreshWorkflow?.()
  notifications?.success?.('章节标题已更新')
}

async function renamePlannedChapterById(chapterId: number, nextTitle: string) {
  if (plannedChapter.value?.chapterId === chapterId) {
    plannedChapterTitle.value = nextTitle
    await flushPlannedChapterSave?.()
    await refreshWorkflow?.()
    return
  }
  const loaded = await desktop.outlines.getPlannedChapter(chapterId)
  await desktop.outlines.updatePlannedChapter({
    chapterId,
    title: nextTitle,
    content: loaded.content,
    expectedRevision: loaded.revision
  })
  await refreshStandaloneOutlineCatalog?.()
  await refreshWorkflow?.()
  notifications?.success?.('章纲标题已更新')
}

async function commitInlineRename() {
  if (committingRename || !inlineRenameTarget.value) return
  const target = inlineRenameTarget.value
  const cleaned = stripLeadingNumberingAndExtension(inlineRenameDraft.value, target.kind)
  if (!cleaned) {
    cancelInlineRename()
    return
  }
  if (cleaned === target.initialTitle) {
    cancelInlineRename()
    return
  }
  committingRename = true
  try {
    cancelInlineRename()
    if (target.kind === 'volume') {
      await renameOutlineVolume?.(target.volume, cleaned)
    } else if (target.plannedOnly) {
      await renamePlannedChapterById(target.chapterId, cleaned)
    } else {
      await renameWrittenChapterById(target.chapterId, cleaned)
    }
  } catch (err: any) {
    notifications?.error?.(err?.message || '重命名失败，请稍后重试')
  } finally {
    committingRename = false
  }
}

// Track focused / last-clicked row descriptor for keyboard F2 / Delete / Shift+Alt+R / Ctrl+Shift+C
interface ExplorerNodeDescriptor {
  rowKey: string
  name: string
  relativePath: string
  open?: () => void | Promise<void>
  split?: () => void | Promise<void>
  rename?: () => void
  remove?: () => void | Promise<void>
  removeLabel?: string
  createItems?: ExplorerContextMenuItem[]
  searchPrefix?: string
}

const lastFocusedNode = ref<ExplorerNodeDescriptor | null>(null)
const ctxMenu = ref<{ open: boolean; x: number; y: number; items: ExplorerContextMenuItem[] }>({
  open: false,
  x: 0,
  y: 0,
  items: []
})

async function revealRelativePathInOs(relativePath: string) {
  try {
    await desktop?.projects?.revealPath?.(relativePath || undefined)
  } catch (err: any) {
    notifications?.error?.(err?.message || '无法打开文件资源管理器')
  }
}

async function copyTextWithToast(value: string, label: string) {
  if (!value) return
  await navigator.clipboard?.writeText(value)
  notifications?.info?.(label)
}

function searchInsideFolder(prefix: string) {
  explorerSearchMode.value = 'tree'
  chapterTreeQuery.value = prefix
}

function openNodeContextMenu(event: MouseEvent, node: ExplorerNodeDescriptor) {
  lastFocusedNode.value = node
  const bookRoot = current.value?.path || ''
  const absPath = bookRoot
    ? node.relativePath
      ? `${bookRoot}\\${node.relativePath.replace(/\//g, '\\')}`
      : bookRoot
    : ''

  const items: ExplorerContextMenuItem[] = []
  if (node.createItems?.length) {
    items.push(...node.createItems)
    items.push({ id: 'sep-create', separator: true })
  }
  if (node.open) {
    items.push({ id: 'open', label: '打开', icon: 'file-md', action: node.open })
  }
  if (node.split) {
    items.push({ id: 'split', label: '向右分栏打开', icon: 'split-right', action: node.split })
  }
  items.push({
    id: 'reveal-os',
    label: '在文件资源管理器中显示',
    shortcut: 'Shift+Alt+R',
    icon: 'folder-open',
    disabled: !desktop?.projects?.revealPath,
    testId: 'ctx-reveal-in-os',
    action: () => revealRelativePathInOs(node.relativePath)
  })
  items.push({ id: 'sep-search', separator: true })
  if (node.searchPrefix) {
    items.push({
      id: 'find-in-folder',
      label: '在文件夹中查找...',
      shortcut: 'Ctrl+Shift+F',
      icon: 'search',
      action: () => searchInsideFolder(node.searchPrefix!)
    })
  }
  items.push({
    id: 'add-to-ai',
    label: '添加到 AI 对话',
    icon: 'ai-chat',
    action: () => askAiForActiveDocument?.(`请结合《${node.relativePath || node.name}》协助我审阅或推进写作：`)
  })
  items.push({ id: 'sep-copy', separator: true })
  items.push(
    {
      id: 'copy-name',
      label: '复制名称',
      icon: 'copy',
      action: () => copyTextWithToast(node.name, '已复制名称')
    },
    {
      id: 'copy-path',
      label: '复制路径',
      shortcut: 'Ctrl+Shift+C',
      disabled: !absPath,
      action: () => copyTextWithToast(absPath, '已复制绝对路径')
    },
    {
      id: 'copy-rel-path',
      label: '复制相对路径',
      disabled: !node.relativePath,
      action: () => copyTextWithToast(node.relativePath, '已复制相对路径')
    }
  )

  if (node.rename || node.remove) {
    items.push({ id: 'sep-edit', separator: true })
    if (node.rename) {
      items.push({
        id: 'rename',
        label: '重命名...',
        shortcut: 'F2',
        icon: 'edit',
        testId: 'ctx-rename-node',
        action: node.rename
      })
    }
    if (node.remove) {
      items.push({
        id: 'delete',
        label: node.removeLabel || '删除',
        shortcut: 'Del',
        icon: 'trash',
        danger: true,
        testId: 'ctx-delete-node',
        action: node.remove
      })
    }
  }

  ctxMenu.value = {
    open: true,
    x: event.clientX,
    y: event.clientY,
    items
  }
}

function buildSettingNode(item: (typeof SETTING_MARKDOWN_ITEMS)[number]): ExplorerNodeDescriptor {
  return {
    rowKey: `setting-${item.leafId}`,
    name: item.fileName,
    relativePath: item.relativePath,
    open: () => openExplorerSettingMarkdown(item.leafId, false),
    split: () => openExplorerSettingMarkdown(item.leafId, true)
  }
}

function buildMaterialNode(item: (typeof MATERIAL_MARKDOWN_ITEMS)[number]): ExplorerNodeDescriptor {
  return {
    rowKey: `material-${item.leafId}`,
    name: item.fileName,
    relativePath: item.relativePath,
    open: () => openExplorerMaterialMarkdown(item.leafId, false),
    split: () => openExplorerMaterialMarkdown(item.leafId, true)
  }
}

function buildTotalOutlineNode(): ExplorerNodeDescriptor {
  return {
    rowKey: 'total-outline',
    name: '总纲.md',
    relativePath: '总纲.md',
    open: () => openExplorerTotalOutline(false),
    split: () => openExplorerTotalOutline(true)
  }
}

function buildTopFolderNode(folderKey: '设定' | '素材' | '卷纲' | '章纲' | '正文'): ExplorerNodeDescriptor {
  const createItems: ExplorerContextMenuItem[] = []
  if (folderKey === '卷纲') {
    createItems.push({
      id: 'new-vol',
      label: '新建分卷...',
      icon: 'plus',
      disabled: Boolean(outlinePlanningIssue.value) || Boolean(busy.value),
      action: () => openPlanningVolumeCreator()
    })
  } else if (folderKey === '章纲') {
    createItems.push(
      {
        id: 'new-co',
        label: '新建章纲...',
        icon: 'plus',
        disabled: Boolean(outlinePlanningIssue.value) || Boolean(busy.value),
        action: () => createChapterOutlineAndOpen(null)
      },
      {
        id: 'new-vol',
        label: '新建分卷...',
        icon: 'folder',
        disabled: Boolean(outlinePlanningIssue.value) || Boolean(busy.value),
        action: () => openPlanningVolumeCreator()
      }
    )
  } else if (folderKey === '正文') {
    createItems.push(
      {
        id: 'new-ch',
        label: '新建章节...',
        icon: 'plus',
        disabled: Boolean(chapterOrderIssue.value) || Boolean(busy.value),
        action: () => createChapterInVolume(null)
      },
      {
        id: 'new-vol',
        label: '新建分卷...',
        icon: 'folder',
        disabled: Boolean(outlinePlanningIssue.value) || Boolean(busy.value),
        action: () => openPlanningVolumeCreator()
      }
    )
  }
  return {
    rowKey: `top-folder-${folderKey}`,
    name: folderKey,
    relativePath: folderKey,
    createItems
  }
}

function buildVolumeOutlineNode(vol: { volume: number; title: string; draftOnly?: boolean }): ExplorerNodeDescriptor {
  const fileName = formatVolumeOutlineFileName(vol.volume, vol.title)
  const rowKey = `vol-outline-${vol.volume}`
  return {
    rowKey,
    name: fileName,
    relativePath: formatVolumeOutlineRelativePath(vol.volume, vol.title),
    createItems: [
      {
        id: 'new-vol',
        label: '新建分卷...',
        icon: 'folder',
        disabled: Boolean(outlinePlanningIssue.value) || Boolean(busy.value),
        action: () => openPlanningVolumeCreator()
      },
      {
        id: 'new-vol-co',
        label: `在第 ${vol.volume} 卷新建章纲...`,
        icon: 'plus',
        disabled: Boolean(outlinePlanningIssue.value) || Boolean(busy.value),
        action: () => createChapterOutlineAndOpen(vol.volume)
      },
      {
        id: 'ai-vol-co',
        label: `AI 规划第 ${vol.volume} 卷详细章纲...`,
        icon: 'wand',
        disabled: Boolean(outlinePlanningIssue.value) || Boolean(planningDetailRunning.value),
        action: () => triggerExplorerVolumeChaptersAi(vol.volume)
      }
    ],
    open: () => openExplorerVolumeOutline(vol.volume, vol.title, false),
    split: () => openExplorerVolumeOutline(vol.volume, vol.title, true),
    rename: vol.draftOnly ? undefined : () => startVolumeInlineRename(rowKey, vol.volume, vol.title),
    remove: vol.draftOnly ? undefined : () => deleteOutlineVolume?.(vol.volume),
    removeLabel: '删除空分卷'
  }
}

function buildVolumeSubfolderNode(
  section: '章纲' | '正文',
  group: { key: string; volume: number | null; volumeTitle: string; draftOnly?: boolean; folderName: string }
): ExplorerNodeDescriptor {
  const rowKey = `${section}-folder-${group.key}`
  const createItems: ExplorerContextMenuItem[] = []
  if (section === '章纲') {
    createItems.push({
      id: 'new-co',
      label: group.volume ? `在第 ${group.volume} 卷新建章纲...` : '新建章纲...',
      icon: 'plus',
      disabled: Boolean(outlinePlanningIssue.value) || Boolean(busy.value),
      action: () => createChapterOutlineAndOpen(group.volume)
    })
    if (group.volume) {
      createItems.push({
        id: 'ai-co',
        label: `AI 规划第 ${group.volume} 卷详细章纲...`,
        icon: 'wand',
        disabled: Boolean(outlinePlanningIssue.value) || Boolean(planningDetailRunning.value),
        action: () => triggerExplorerVolumeChaptersAi(group.volume!)
      })
    }
  } else {
    createItems.push({
      id: 'new-ch',
      label: group.volume ? `在第 ${group.volume} 卷新建章节...` : '新建章节...',
      icon: 'plus',
      disabled: Boolean(chapterOrderIssue.value) || Boolean(busy.value),
      action: () => createChapterInVolume(group.volume)
    })
  }
  if (group.volume) {
    createItems.push({
      id: 'open-vol-md',
      label: `打开第 ${group.volume} 卷卷纲.md`,
      icon: 'layers',
      action: () => openExplorerVolumeOutline(group.volume!, group.volumeTitle, false)
    })
  }

  return {
    rowKey,
    name: group.folderName,
    relativePath: `${section}/${group.folderName}`,
    createItems,
    searchPrefix: group.volume ? `第${String(group.volume).padStart(2, '0')}卷` : group.folderName,
    rename:
      group.volume && !group.draftOnly
        ? () => startVolumeInlineRename(rowKey, group.volume!, group.volumeTitle)
        : undefined,
    remove: group.volume && !group.draftOnly ? () => deleteOutlineVolume?.(group.volume!) : undefined,
    removeLabel: '删除空分卷'
  }
}

function buildChapterOutlineNode(
  group: { volume: number | null; volumeTitle: string; folderName: string },
  ch: any
): ExplorerNodeDescriptor {
  const chapterNo = ch.position ?? ch.id
  const rowKey = `co-item-${ch.plannedOnly ? 'p' : 'c'}-${ch.id}`
  const rel = formatChapterOutlineRelativePath(group.volume, group.volumeTitle, chapterNo, ch.title || '未命名章纲')
  return {
    rowKey,
    name: ch.fileName,
    relativePath: rel,
    createItems: [
      {
        id: 'new-co',
        label: group.volume ? `在第 ${group.volume} 卷新建章纲...` : '新建章纲...',
        icon: 'plus',
        disabled: Boolean(outlinePlanningIssue.value) || Boolean(busy.value),
        action: () => createChapterOutlineAndOpen(group.volume)
      }
    ],
    open: () => openExplorerChapterOutline(ch, false),
    split: () => openExplorerChapterOutline(ch, true),
    rename: () => startChapterInlineRename(rowKey, ch.id, chapterNo, ch.title || '', Boolean(ch.plannedOnly)),
    remove: ch.plannedOnly
      ? () => deletePlannedChapterOutline?.(ch.id)
      : () => {
          const proseRecord = (chapters.value ?? []).find((item: any) => item.id === ch.id)
          if (proseRecord && !chapterOrderIssue.value) requestDeleteChapter(proseRecord)
        },
    removeLabel: ch.plannedOnly ? '移入最近删除' : '移入章节回收站'
  }
}

function buildProseChapterNode(
  group: { volume: number | null; volumeTitle: string; folderName: string },
  ch: any
): ExplorerNodeDescriptor {
  const chapterNo = ch.chapterNo ?? ch.position ?? ch.id
  const rowKey = `prose-item-${ch.id}`
  const rel = formatChapterProseRelativePath(group.volume, group.volumeTitle, chapterNo, ch.displayTitle || ch.title || '未命名')
  return {
    rowKey,
    name: ch.fileName,
    relativePath: rel,
    createItems: [
      {
        id: 'new-ch',
        label: group.volume ? `在第 ${group.volume} 卷新建章节...` : '新建章节...',
        icon: 'plus',
        disabled: Boolean(chapterOrderIssue.value) || Boolean(busy.value),
        action: () => createChapterInVolume(group.volume)
      }
    ],
    open: () => openExplorerProseChapter(ch, false),
    split: () => openExplorerProseChapter(ch, true),
    rename: () => startChapterInlineRename(rowKey, ch.id, chapterNo, ch.displayTitle || ch.title || '', false),
    remove: chapterOrderIssue.value ? undefined : () => requestDeleteChapter(ch),
    removeLabel: '移入章节回收站'
  }
}

function onExplorerKeydown(event: KeyboardEvent) {
  const targetEl = event.target as HTMLElement | null
  if (targetEl && (targetEl.tagName === 'INPUT' || targetEl.tagName === 'TEXTAREA')) return
  const node = lastFocusedNode.value
  if (!node) return

  if (event.key === 'F2' && node.rename) {
    event.preventDefault()
    node.rename()
    return
  }
  if (event.key === 'Delete' && node.remove) {
    event.preventDefault()
    void node.remove()
    return
  }
  if (event.shiftKey && event.altKey && event.key.toLowerCase() === 'r') {
    event.preventDefault()
    void revealRelativePathInOs(node.relativePath)
    return
  }
  if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 'c') {
    event.preventDefault()
    const bookRoot = current.value?.path || ''
    const absPath = bookRoot && node.relativePath ? `${bookRoot}\\${node.relativePath.replace(/\//g, '\\')}` : bookRoot
    void copyTextWithToast(absPath, '已复制绝对路径')
  }
}
</script>

<template>
  <aside
    v-if="current"
    class="vsc-sidebar vsc-explorer-pane"
    aria-label="作品资源管理器"
    data-testid="novel-folder-explorer"
    tabindex="-1"
    @keydown="onExplorerKeydown"
  >
    <!-- Top Section Title & Tools (Clean seamless VS Code Explorer header) -->
    <header class="vsc-explorer-header">
      <span class="vsc-explorer-eyebrow">
        {{ sidebarActivity === 'search' ? '全书检索' : '资源管理器' }}
      </span>
      <div v-if="sidebarActivity !== 'search'" class="vsc-explorer-toolbar" data-testid="chapter-explorer-tools">
        <button
          type="button"
          class="vsc-icon-btn"
          data-testid="archive-new-chapter"
          title="新建正文 .md 章节"
          aria-label="新建章节"
          :disabled="Boolean(chapterOrderIssue) || Boolean(busy)"
          @click="createChapterInVolume(null)"
        >
          <WorkbenchIcon name="plus" :size="14" />
        </button>
        <button
          type="button"
          class="vsc-icon-btn"
          title="新建分卷"
          aria-label="新建卷"
          :disabled="Boolean(outlinePlanningIssue) || Boolean(busy)"
          @click="openPlanningVolumeCreator"
        >
          <WorkbenchIcon name="folder" :size="14" />
        </button>
        <button
          type="button"
          class="vsc-icon-btn"
          data-testid="explorer-collapse-all"
          title="全部折叠"
          aria-label="全部折叠"
          @click="collapseAllFolders"
        >
          <WorkbenchIcon name="collapse-all" :size="14" />
        </button>
        <button
          type="button"
          class="vsc-icon-btn"
          data-testid="open-chapter-trash"
          title="章节回收站"
          aria-label="打开章节回收站"
          @click="openChapterTrash"
        >
          <WorkbenchIcon name="trash" :size="14" />
        </button>
        <button
          type="button"
          class="vsc-icon-btn"
          aria-label="导入或导出文稿"
          title="导入 / 导出书稿"
          aria-haspopup="menu"
          data-testid="chapter-transfer-toggle"
          @click="openTransferMenu"
        >
          <WorkbenchIcon name="transfer" :size="14" />
        </button>
        <UiMenu ref="transferUiMenu" :items="transferItems" aria-label="文稿导入与导出" @select="transfer" />
      </div>
    </header>

    <!-- Unobtrusive Legacy Flat Mirror Migration Prompt -->
    <UiAlert
      v-if="mirrorLayoutPreview?.required"
      tone="warning"
      density="compact"
      title="检测到旧版平铺 .md 镜像"
      :description="`可备份重整为分卷目录（${mirrorLayoutPreview.items?.length ?? 0} 项）`"
      test-id="explorer-mirror-migration-banner"
      class="vsc-explorer-alert-wrap"
    >
      <template #actions>
        <button type="button" class="vsc-inline-btn primary" @click="openMirrorLayoutMigrationDialog">预览</button>
      </template>
    </UiAlert>

    <!-- Import Recovery & Damaged Ledger Alerts (Preserves all V3 safety diagnostics & smoke test hooks) -->
    <details
      v-for="recovery in active === 'settings' ? [] : importRecoveries"
      :key="recovery.id"
      class="import-recovery-card import-recovery-disclosure vsc-explorer-disclosure"
      data-testid="import-recovery"
    >
      <summary data-testid="import-recovery-summary">
        <span>
          <b>{{ recovery.canResume ? '文稿接续待继续' : '文稿接续待核对' }}</b>
          <small>已完成 {{ recovery.completedCount }}/{{ recovery.totalCount }} 份</small>
        </span>
      </summary>
      <div class="recovery-detail">
        <p>{{ recovery.message }}</p>
        <button
          v-if="recovery.canResume"
          type="button"
          class="vsc-inline-btn primary"
          :disabled="Boolean(recoveryBusyId)"
          data-testid="resume-import-manifest"
          @click="resumeImportManifest(recovery)"
        >
          {{ recoveryBusyId === recovery.id ? '正在恢复…' : '继续未完成导入' }}
        </button>
      </div>
    </details>

    <p
      v-if="workspaceRecoveryFeedback"
      class="vsc-explorer-feedback"
      role="status"
      data-testid="workspace-recovery-feedback"
    >
      {{ workspaceRecoveryFeedback }}
    </p>

    <details
      v-if="workspaceBootstrapIssues.length"
      class="bootstrap-issue-group vsc-explorer-disclosure"
      data-testid="workspace-bootstrap-issues"
      open
    >
      <summary data-testid="workspace-bootstrap-issues-summary">
        <b>{{ workspaceBootstrapIssues.length }} 项资料尚未加载</b>
      </summary>
      <div class="bootstrap-issue-list">
        <section
          v-for="issue in workspaceBootstrapIssues"
          :key="issue.id"
          class="import-recovery-card bootstrap-issue-card"
          data-testid="workspace-bootstrap-issue"
          :data-issue-id="issue.id"
        >
          <header>
            <span>{{ issue.title }}</span>
            <b>{{ issue.reason === 'busy' ? '可重新检查' : '原文件保留' }}</b>
          </header>
          <p>
            {{ issue.message }}
            {{
              issue.reason
                ? ''
                : issue.id === 'chapterOrderUnreadable'
                  ? '每份正文仍可只读核对，但叙事顺序未知；岚笺没有覆盖账本或正文。'
                  : '正式设定、大纲与正文仍可正常读取，岚笺没有覆盖原文件。'
            }}
          </p>
          <div v-if="['unifiedEventsUnreadable', 'modelSettingsUnreadable'].includes(issue.id)" class="vsc-issue-actions">
            <button
              type="button"
              class="vsc-inline-btn"
              :disabled="busy || workspaceRecoveryBusy"
              data-testid="recheck-workspace-issues"
              @click="recheckWorkspaceIssues"
            >
              {{ workspaceRecoveryBusy ? '正在检查…' : '重新检查' }}
            </button>
            <button
              type="button"
              class="vsc-inline-btn"
              data-testid="copy-workspace-diagnostic"
              @click="copyWorkspaceIssueDiagnostic(issue)"
            >
              复制诊断信息
            </button>
            <details><summary>诊断信息</summary><pre>{{ workspaceIssueDiagnostic(issue) }}</pre></details>
          </div>
          <button
            v-if="issue.recovery === 'quarantinePlanningDraft'"
            type="button"
            class="vsc-inline-btn"
            data-testid="recover-damaged-planning-draft"
            :disabled="busy"
            @click="recoverDamagedPlanningDraft"
          >
            保留原文件并重新开始
          </button>
          <button
            v-else-if="issue.recovery === 'quarantinePromptProfile'"
            type="button"
            class="vsc-inline-btn"
            data-testid="recover-damaged-prompt-profile"
            :disabled="busy"
            @click="recoverDamagedPromptProfile"
          >
            保留原文件并使用内置提示词
          </button>
          <button
            v-else-if="issue.recovery === 'manualReview' && issue.reason !== 'busy'"
            type="button"
            class="vsc-inline-btn"
            :data-testid="`reveal-bootstrap-issue-${issue.id}`"
            :disabled="busy"
            @click="revealBootstrapIssue(issue)"
          >
            {{ issue.id === 'modelSettingsUnreadable' ? '核对模型设置' : '在文件管理器中定位' }}
          </button>
        </section>
      </div>
    </details>

    <!-- MODE 1: 1:1 Volume-Structured .md Folder Explorer (Flat Top-Level, No Outer Book Wrapper) -->
    <div v-if="sidebarActivity !== 'search'" class="vsc-tree-scroll">
      <div class="vsc-tree-filter">
        <WorkbenchIcon name="search" :size="13" />
        <input
          v-if="explorerSearchMode === 'tree'"
          v-assist-field="{
            id: 'AppShell.chapterTreeQuery',
            read: () => chapterTreeQuery,
            write: (value: any) => { chapterTreeQuery = String(value) }
          }"
          v-model="chapterTreeQuery"
          type="search"
          aria-label="查找章节"
          data-testid="chapter-tree-search"
          placeholder="筛选目录与 .md 文件…"
          autocomplete="off"
        />
        <input
          v-else
          v-model="globalSearchQuery"
          type="search"
          aria-label="全书搜索"
          data-testid="global-book-search-input"
          placeholder="全文检索总纲、卷章与设定…"
          autocomplete="off"
        />
        <button
          type="button"
          class="vsc-search-mode-pill"
          :class="{ active: explorerSearchMode === 'fulltext' }"
          :title="explorerSearchMode === 'fulltext' ? '切换为按文件名筛选目录' : '切换为跨文件夹全文内容搜索'"
          data-testid="explorer-toggle-fulltext"
          @click="explorerSearchMode = explorerSearchMode === 'tree' ? 'fulltext' : 'tree'"
        >
          {{ explorerSearchMode === 'fulltext' ? '全文' : '目录' }}
        </button>
      </div>

      <!-- Inline Full-Text Hits (when toggled to 全文) -->
      <div v-if="explorerSearchMode === 'fulltext'" class="vsc-inline-fulltext-panel">
        <div v-if="!globalSearchQuery.trim()" class="vsc-tree-empty">
          输入关键词，跨文件夹全文检索 <code>总纲.md</code>、<code>卷纲/</code>、<code>章纲/</code>、<code>正文/</code>、<code>设定/</code> 与 <code>素材/</code>。
        </div>
        <div v-else-if="!globalSearchResults.length" class="vsc-tree-empty">未找到包含该关键词的 `.md` 文档。</div>
        <div v-else class="vsc-search-hits">
          <div v-for="hit in globalSearchResults" :key="hit.id" class="vsc-search-hit-row">
            <button type="button" class="vsc-search-hit" @click="hit.open()">
              <b>{{ hit.path }}</b>
              <small>{{ hit.snippet }}</small>
            </button>
            <button type="button" class="vsc-tree-row-action always" title="向右分栏对照打开" @click="hit.split()">
              <WorkbenchIcon name="split-right" :size="12" />
            </button>
          </div>
        </div>
      </div>

      <div v-if="isBookOpening" class="vsc-tree-opening-guard" data-testid="explorer-opening-loading" aria-busy="true">
        <WorkbenchIcon name="loader" :size="14" />
        <span>正在载入分卷与章节目录…</span>
      </div>

      <template v-else-if="explorerSearchMode === 'tree'">

      <div v-if="chapterTrashOpen" class="vsc-trash-banner" data-testid="chapter-trash-sidebar-note">
        <span>回收站已打开</span>
        <button type="button" class="vsc-inline-btn" data-testid="close-chapter-trash" @click="chapterTrashOpen = false">
          返回正文
        </button>
      </div>

      <!-- 1. 设定/ Folder -->
      <div class="vsc-tree-section">
        <button
          type="button"
          class="vsc-tree-folder"
          title="设定/"
          @click="toggleFolder('settings', true)"
          @focus="lastFocusedNode = buildTopFolderNode('设定')"
          @contextmenu.prevent="openNodeContextMenu($event, buildTopFolderNode('设定'))"
        >
          <WorkbenchIcon :name="isFolderOpen('settings', true) ? 'chevron-down' : 'chevron-right'" :size="13" />
          <span class="vsc-tree-label">设定</span>
          <small class="vsc-tree-count">{{ SETTING_MARKDOWN_ITEMS.length }}</small>
        </button>
        <div v-if="isFolderOpen('settings', true)" class="vsc-tree-children">
          <div
            v-for="item in SETTING_MARKDOWN_ITEMS"
            :key="item.leafId"
            class="vsc-tree-row"
            :class="{ selected: activeTabUri === `md://setting/${item.leafId}` }"
            @contextmenu.prevent="openNodeContextMenu($event, buildSettingNode(item))"
          >
            <button
              type="button"
              class="vsc-tree-file"
              :title="item.relativePath"
              :data-nav-leaf="item.leafId"
              :data-testid="`explorer-setting-${item.leafId}`"
              @focus="lastFocusedNode = buildSettingNode(item)"
              @click="openExplorerSettingMarkdown(item.leafId, false)"
            >
              <WorkbenchIcon :name="item.leafId === 'profile' ? 'settings' : 'file-md'" :size="13" class="vsc-file-icon--setting" />
              <span class="vsc-tree-label">{{ item.fileName }}</span>
              <small v-if="item.leafId === 'profile'" class="vsc-tree-meta">{{ bookProfile.chaptersPerVolume || 30 }}章/卷</small>
              <small v-else-if="item.leafId === 'realms' && realms?.length" class="vsc-tree-meta">{{ realms.length }}阶</small>
            </button>
            <button
              type="button"
              class="vsc-tree-row-action"
              title="向右分栏对照打开"
              aria-label="向右分栏对照打开"
              @click.stop="openExplorerSettingMarkdown(item.leafId, true)"
            >
              <WorkbenchIcon name="split-right" :size="12" />
            </button>
          </div>
        </div>
      </div>

      <!-- 2. 素材/ Folder -->
      <div class="vsc-tree-section">
        <button
          type="button"
          class="vsc-tree-folder"
          title="素材/"
          @click="toggleFolder('materials', false)"
          @focus="lastFocusedNode = buildTopFolderNode('素材')"
          @contextmenu.prevent="openNodeContextMenu($event, buildTopFolderNode('素材'))"
        >
          <WorkbenchIcon :name="isFolderOpen('materials', false) ? 'chevron-down' : 'chevron-right'" :size="13" />
          <span class="vsc-tree-label">素材</span>
          <small class="vsc-tree-count">{{ (ideas?.length || 0) + (manualSourceCount || 0) + (webSourceCount || 0) }}</small>
        </button>
        <div v-if="isFolderOpen('materials', false)" class="vsc-tree-children">
          <div
            v-for="item in MATERIAL_MARKDOWN_ITEMS"
            :key="item.leafId"
            class="vsc-tree-row"
            :class="{ selected: activeTabUri === `md://material/${item.leafId}` }"
            @contextmenu.prevent="openNodeContextMenu($event, buildMaterialNode(item))"
          >
            <button
              type="button"
              class="vsc-tree-file"
              :title="item.relativePath"
              :data-nav-leaf="item.leafId"
              :data-testid="`explorer-material-${item.leafId}`"
              @focus="lastFocusedNode = buildMaterialNode(item)"
              @click="openExplorerMaterialMarkdown(item.leafId, false)"
            >
              <WorkbenchIcon name="file-md" :size="13" class="vsc-file-icon--material" />
              <span class="vsc-tree-label">{{ item.fileName }}</span>
              <small class="vsc-tree-meta">
                {{
                  item.sectionKey === 'notes'
                    ? ideas?.length || 0
                    : item.sectionKey === 'manual'
                      ? manualSourceCount || 0
                      : webSourceCount || 0
                }}
              </small>
            </button>
            <button
              type="button"
              class="vsc-tree-row-action"
              title="向右分栏对照打开"
              aria-label="向右分栏对照打开"
              @click.stop="openExplorerMaterialMarkdown(item.leafId, true)"
            >
              <WorkbenchIcon name="split-right" :size="12" />
            </button>
          </div>
        </div>
      </div>

      <!-- 3. 顶层 总纲.md (Top-Level Markdown File!) -->
      <div class="vsc-tree-section">
        <div
          class="vsc-tree-row top-level"
          :class="{ selected: activeTabUri === 'md://outline/total' }"
          @contextmenu.prevent="openNodeContextMenu($event, buildTotalOutlineNode())"
        >
          <button
            type="button"
            class="vsc-tree-file"
            title="总纲.md"
            data-nav-leaf="total-outline"
            data-testid="explorer-total-outline-md"
            @focus="lastFocusedNode = buildTotalOutlineNode()"
            @click="openExplorerTotalOutline(false)"
          >
            <WorkbenchIcon name="file-md" :size="13" class="vsc-file-icon--total" />
            <span class="vsc-tree-label">总纲.md</span>
            <small class="vsc-tree-meta">{{ totalOutline?.trim() ? '已撰写' : '待生成' }}</small>
          </button>
          <button
            type="button"
            class="vsc-tree-row-action"
            title="向右分栏对照打开总纲.md"
            aria-label="向右分栏对照打开总纲.md"
            @click.stop="openExplorerTotalOutline(true)"
          >
            <WorkbenchIcon name="split-right" :size="12" />
          </button>
        </div>
      </div>

      <!-- 4. 卷纲/ Folder -->
      <div class="vsc-tree-section">
        <div class="vsc-tree-folder-row" @contextmenu.prevent="openNodeContextMenu($event, buildTopFolderNode('卷纲'))">
          <button
            type="button"
            class="vsc-tree-folder"
            title="卷纲/"
            @focus="lastFocusedNode = buildTopFolderNode('卷纲')"
            @click="toggleFolder('volumeOutlines', true)"
          >
            <WorkbenchIcon :name="isFolderOpen('volumeOutlines', true) ? 'chevron-down' : 'chevron-right'" :size="13" />
            <span class="vsc-tree-label">卷纲</span>
            <small class="vsc-tree-count">{{ mergedVolumes.length }}</small>
          </button>
          <button
            type="button"
            class="vsc-tree-row-action"
            title="新建卷纲 .md"
            aria-label="新建卷纲"
            :disabled="Boolean(outlinePlanningIssue)"
            @click.stop="openPlanningVolumeCreator()"
          >
            <WorkbenchIcon name="plus" :size="12" />
          </button>
        </div>
        <div v-if="isFolderOpen('volumeOutlines', true)" class="vsc-tree-children">
          <div v-if="!mergedVolumes.length" class="vsc-tree-empty">暂无分卷，可在总纲生成卷名或点 + 新建</div>
          <div
            v-for="vol in mergedVolumes"
            :key="vol.volume"
            class="vsc-tree-row"
            :class="{ selected: activeTabUri === `md://outline/volume/${vol.volume}` }"
            @contextmenu.prevent="openNodeContextMenu($event, buildVolumeOutlineNode(vol))"
          >
            <div v-if="inlineRenameTarget?.rowKey === `vol-outline-${vol.volume}`" class="vsc-inline-rename-wrap">
              <WorkbenchIcon name="layers" :size="13" class="vsc-file-icon--volume" />
              <span class="vsc-inline-rename-prefix">{{ inlineRenameTarget.prefixLabel }}</span>
              <input
                ref="inlineRenameInputRef"
                v-model="inlineRenameDraft"
                type="text"
                class="vsc-inline-rename-input"
                data-testid="explorer-inline-rename-input"
                aria-label="重命名分卷"
                @keydown.enter.prevent="commitInlineRename"
                @keydown.esc.prevent="cancelInlineRename"
                @blur="commitInlineRename"
              />
            </div>
            <template v-else>
              <button
                type="button"
                class="vsc-tree-file"
                :title="formatVolumeOutlineRelativePath(vol.volume, vol.title) + '（右键或按 F2 重命名）'"
                :data-testid="`planning-volume-${vol.volume}`"
                @focus="lastFocusedNode = buildVolumeOutlineNode(vol)"
                @click="
                  lastFocusedNode = buildVolumeOutlineNode(vol);
                  openExplorerVolumeOutline(vol.volume, vol.title, false)
                "
              >
                <WorkbenchIcon name="layers" :size="13" class="vsc-file-icon--volume" />
                <span class="vsc-tree-label">{{ formatVolumeOutlineFileName(vol.volume, vol.title) }}</span>
                <small v-if="vol.draftOnly" class="vsc-tree-meta">候选</small>
              </button>
              <button
                v-if="!vol.draftOnly"
                type="button"
                class="vsc-tree-row-action"
                title="重命名分卷 (F2)"
                aria-label="重命名分卷"
                @click.stop="startVolumeInlineRename(`vol-outline-${vol.volume}`, vol.volume, vol.title)"
              >
                <WorkbenchIcon name="edit" :size="11" />
              </button>
              <button
                type="button"
                class="vsc-tree-row-action"
                title="向右分栏对照打开"
                aria-label="向右分栏对照打开"
                @click.stop="openExplorerVolumeOutline(vol.volume, vol.title, true)"
              >
                <WorkbenchIcon name="split-right" :size="12" />
              </button>
            </template>
          </div>
        </div>
      </div>

      <!-- 5. 章纲/ Folder (with Per-Volume Subfolders!) -->
      <div class="vsc-tree-section">
        <div class="vsc-tree-folder-row" @contextmenu.prevent="openNodeContextMenu($event, buildTopFolderNode('章纲'))">
          <button
            type="button"
            class="vsc-tree-folder"
            title="章纲/"
            @focus="lastFocusedNode = buildTopFolderNode('章纲')"
            @click="toggleFolder('chapterOutlines', true)"
          >
            <WorkbenchIcon :name="isFolderOpen('chapterOutlines', true) ? 'chevron-down' : 'chevron-right'" :size="13" />
            <span class="vsc-tree-label">章纲</span>
            <small class="vsc-tree-count">{{ outlineFullCatalog?.length || 0 }}</small>
          </button>
          <button
            type="button"
            class="vsc-tree-row-action"
            title="新建章纲 .md（同步配对章节）"
            aria-label="新建章纲"
            :disabled="Boolean(outlinePlanningIssue) || Boolean(busy)"
            @click.stop="createChapterOutlineAndOpen()"
          >
            <WorkbenchIcon name="plus" :size="12" />
          </button>
        </div>

        <div v-if="isFolderOpen('chapterOutlines', true)" class="vsc-tree-children">
          <div v-if="!chapterOutlineVolumeGroups.length" class="vsc-tree-empty">暂无章纲，点击 + 新建或由 AI 按卷规划</div>
          <div v-for="group in chapterOutlineVolumeGroups" :key="group.key" class="vsc-tree-subfolder-block">
            <div
              class="vsc-tree-folder-row nested"
              @contextmenu.prevent="openNodeContextMenu($event, buildVolumeSubfolderNode('章纲', group))"
            >
              <div v-if="inlineRenameTarget?.rowKey === `章纲-folder-${group.key}`" class="vsc-inline-rename-wrap">
                <WorkbenchIcon name="folder" :size="13" />
                <span class="vsc-inline-rename-prefix">{{ inlineRenameTarget.prefixLabel }}</span>
                <input
                  ref="inlineRenameInputRef"
                  v-model="inlineRenameDraft"
                  type="text"
                  class="vsc-inline-rename-input"
                  data-testid="explorer-inline-rename-input"
                  aria-label="重命名分卷"
                  @keydown.enter.prevent="commitInlineRename"
                  @keydown.esc.prevent="cancelInlineRename"
                  @blur="commitInlineRename"
                />
              </div>
              <template v-else>
                <button
                  type="button"
                  class="vsc-tree-folder"
                  :title="`章纲/${group.folderName}（右键或按 F2 重命名分卷）`"
                  :data-testid="group.volume ? `chapter-outline-volume-folder-${group.volume}` : undefined"
                  @focus="lastFocusedNode = buildVolumeSubfolderNode('章纲', group)"
                  @click="
                    lastFocusedNode = buildVolumeSubfolderNode('章纲', group);
                    toggleFolder(group.key, defaultVolumeSubfolderOpen(group.volume))
                  "
                >
                  <WorkbenchIcon :name="isFolderOpen(group.key, defaultVolumeSubfolderOpen(group.volume)) ? 'chevron-down' : 'chevron-right'" :size="12" />
                  <span class="vsc-tree-label">{{ group.folderName }}</span>
                  <small class="vsc-tree-count">{{ group.items.length }}</small>
                </button>
                <button
                  v-if="group.volume && !group.draftOnly"
                  type="button"
                  class="vsc-tree-row-action"
                  title="重命名分卷 (F2)"
                  aria-label="重命名分卷"
                  @click.stop="startVolumeInlineRename(`章纲-folder-${group.key}`, group.volume, group.volumeTitle)"
                >
                  <WorkbenchIcon name="edit" :size="11" />
                </button>
                <button
                  v-if="group.volume"
                  type="button"
                  class="vsc-tree-row-action"
                  :title="`在第 ${group.volume} 卷新建章纲 .md`"
                  :aria-label="`在第 ${group.volume} 卷新建章纲`"
                  :disabled="Boolean(outlinePlanningIssue) || Boolean(busy)"
                  @click.stop="createChapterOutlineAndOpen(group.volume)"
                >
                  <WorkbenchIcon name="plus" :size="12" />
                </button>
                <button
                  v-if="group.volume"
                  type="button"
                  class="vsc-tree-row-action"
                  :title="`按每卷 ${bookProfile.chaptersPerVolume || 30} 章生成第 ${group.volume} 卷详细章纲`"
                  :aria-label="`生成第 ${group.volume} 卷详细章纲`"
                  :disabled="Boolean(outlinePlanningIssue) || planningDetailRunning"
                  @click.stop="triggerExplorerVolumeChaptersAi(group.volume)"
                >
                  <WorkbenchIcon name="wand" :size="12" />
                </button>
              </template>
            </div>
            <div v-if="isFolderOpen(group.key, defaultVolumeSubfolderOpen(group.volume))" class="vsc-tree-children nested">
              <div
                v-for="ch in group.items"
                :key="`${ch.plannedOnly ? 'p' : 'c'}-${ch.id}`"
                class="vsc-tree-row"
                :class="{
                  selected:
                    activeTabUri === (ch.plannedOnly ? `md://outline/chapter/planned-${ch.id}` : `md://outline/chapter/${ch.id}`)
                }"
                @contextmenu.prevent="openNodeContextMenu($event, buildChapterOutlineNode(group, ch))"
              >
                <div
                  v-if="inlineRenameTarget?.rowKey === `co-item-${ch.plannedOnly ? 'p' : 'c'}-${ch.id}`"
                  class="vsc-inline-rename-wrap"
                >
                  <WorkbenchIcon name="file-md" :size="13" class="vsc-file-icon--outline" />
                  <span class="vsc-inline-rename-prefix">{{ inlineRenameTarget.prefixLabel }}</span>
                  <input
                    ref="inlineRenameInputRef"
                    v-model="inlineRenameDraft"
                    type="text"
                    class="vsc-inline-rename-input"
                    data-testid="explorer-inline-rename-input"
                    aria-label="重命名章纲"
                    @keydown.enter.prevent="commitInlineRename"
                    @keydown.esc.prevent="cancelInlineRename"
                    @blur="commitInlineRename"
                  />
                </div>
                <template v-else>
                  <button
                    type="button"
                    class="vsc-tree-file"
                    :title="`章纲/${group.folderName}/${ch.fileName}`"
                    :data-testid="ch.plannedOnly ? `open-planned-chapter-${ch.id}` : `explorer-chapter-outline-${ch.id}`"
                    @focus="lastFocusedNode = buildChapterOutlineNode(group, ch)"
                    @click="
                      lastFocusedNode = buildChapterOutlineNode(group, ch);
                      openExplorerChapterOutline(ch, false)
                    "
                  >
                    <WorkbenchIcon name="file-md" :size="13" class="vsc-file-icon--outline" />
                    <span class="vsc-tree-label">{{ ch.fileName }}</span>
                    <small v-if="ch.plannedOnly" class="vsc-tree-meta">待开章</small>
                  </button>
                  <button
                    type="button"
                    class="vsc-tree-row-action"
                    title="向右分栏对照打开章纲.md"
                    aria-label="向右分栏对照打开"
                    @click.stop="openExplorerChapterOutline(ch, true)"
                  >
                    <WorkbenchIcon name="split-right" :size="12" />
                  </button>
                </template>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- 6. 正文/ Folder (with Per-Volume Subfolders!) -->
      <div class="vsc-tree-section">
        <div class="vsc-tree-folder-row" @contextmenu.prevent="openNodeContextMenu($event, buildTopFolderNode('正文'))">
          <button
            type="button"
            class="vsc-tree-folder"
            title="正文/"
            @focus="lastFocusedNode = buildTopFolderNode('正文')"
            @click="toggleFolder('prose', true)"
          >
            <WorkbenchIcon :name="isFolderOpen('prose', true) ? 'chevron-down' : 'chevron-right'" :size="13" />
            <span class="vsc-tree-label">正文</span>
            <small class="vsc-tree-count">{{ chapters?.length || 0 }}</small>
          </button>
          <button
            type="button"
            class="vsc-tree-row-action"
            title="新建正文 .md 章节"
            aria-label="新建正文章节"
            :disabled="Boolean(chapterOrderIssue)"
            @click.stop="createChapterInVolume(null)"
          >
            <WorkbenchIcon name="plus" :size="12" />
          </button>
        </div>

        <div v-if="isFolderOpen('prose', true)" class="vsc-tree-children">
          <div v-if="!proseVolumeGroups.length" class="vsc-tree-empty">还没有章节正文，点击 + 建立第一章</div>
          <div v-for="group in proseVolumeGroups" :key="group.key" class="vsc-tree-subfolder-block">
            <div
              class="vsc-tree-folder-row nested"
              @contextmenu.prevent="openNodeContextMenu($event, buildVolumeSubfolderNode('正文', group))"
            >
              <div v-if="inlineRenameTarget?.rowKey === `正文-folder-${group.key}`" class="vsc-inline-rename-wrap">
                <WorkbenchIcon name="folder" :size="13" />
                <span class="vsc-inline-rename-prefix">{{ inlineRenameTarget.prefixLabel }}</span>
                <input
                  ref="inlineRenameInputRef"
                  v-model="inlineRenameDraft"
                  type="text"
                  class="vsc-inline-rename-input"
                  data-testid="explorer-inline-rename-input"
                  aria-label="重命名分卷"
                  @keydown.enter.prevent="commitInlineRename"
                  @keydown.esc.prevent="cancelInlineRename"
                  @blur="commitInlineRename"
                />
              </div>
              <template v-else>
                <button
                  type="button"
                  class="vsc-tree-folder"
                  :title="`正文/${group.folderName}（右键或按 F2 重命名分卷）`"
                  :data-testid="group.volume ? `prose-volume-folder-${group.volume}` : undefined"
                  @focus="lastFocusedNode = buildVolumeSubfolderNode('正文', group)"
                  @click="
                    lastFocusedNode = buildVolumeSubfolderNode('正文', group);
                    toggleFolder(group.key, defaultVolumeSubfolderOpen(group.volume))
                  "
                >
                  <WorkbenchIcon :name="isFolderOpen(group.key, defaultVolumeSubfolderOpen(group.volume)) ? 'chevron-down' : 'chevron-right'" :size="12" />
                  <span class="vsc-tree-label">{{ group.folderName }}</span>
                  <small class="vsc-tree-count">{{ group.items.length }}</small>
                </button>
                <button
                  v-if="group.volume && !group.draftOnly"
                  type="button"
                  class="vsc-tree-row-action"
                  title="重命名分卷 (F2)"
                  aria-label="重命名分卷"
                  @click.stop="startVolumeInlineRename(`正文-folder-${group.key}`, group.volume, group.volumeTitle)"
                >
                  <WorkbenchIcon name="edit" :size="11" />
                </button>
                <button
                  type="button"
                  class="vsc-tree-row-action"
                  :title="`在 ${group.folderName} 新建章节`"
                  aria-label="在本卷新建章节"
                  :disabled="Boolean(chapterOrderIssue)"
                  @click.stop="createChapterInVolume(group.volume)"
                >
                  <WorkbenchIcon name="plus" :size="12" />
                </button>
              </template>
            </div>
            <div v-if="isFolderOpen(group.key, defaultVolumeSubfolderOpen(group.volume))" class="vsc-tree-children nested">
              <div
                v-for="ch in group.items"
                :key="ch.id"
                class="vsc-tree-row"
                :class="{ selected: activeTabUri === `md://prose/${ch.id}` }"
                @contextmenu.prevent="openNodeContextMenu($event, buildProseChapterNode(group, ch))"
              >
                <div v-if="inlineRenameTarget?.rowKey === `prose-item-${ch.id}`" class="vsc-inline-rename-wrap">
                  <WorkbenchIcon name="file-md" :size="13" />
                  <span class="vsc-inline-rename-prefix">{{ inlineRenameTarget.prefixLabel }}</span>
                  <input
                    ref="inlineRenameInputRef"
                    v-model="inlineRenameDraft"
                    type="text"
                    class="vsc-inline-rename-input"
                    data-testid="explorer-inline-rename-input"
                    aria-label="重命名章节"
                    @keydown.enter.prevent="commitInlineRename"
                    @keydown.esc.prevent="cancelInlineRename"
                    @blur="commitInlineRename"
                  />
                </div>
                <template v-else>
                  <button
                    type="button"
                    class="vsc-tree-file"
                    :title="`正文/${group.folderName}/${ch.fileName}`"
                    :data-testid="`explorer-prose-chapter-${ch.id}`"
                    @focus="lastFocusedNode = buildProseChapterNode(group, ch)"
                    @click="
                      lastFocusedNode = buildProseChapterNode(group, ch);
                      openExplorerProseChapter(ch, false)
                    "
                  >
                    <WorkbenchIcon name="file-md" :size="13" class="vsc-file-icon--prose" />
                    <span class="vsc-tree-label">{{ displayProseChapterFileName(ch) }}</span>
                    <small class="vsc-tree-meta">{{ (ch.word_count || 0).toLocaleString() }}字</small>
                  </button>
                  <button
                    type="button"
                    class="vsc-tree-row-action"
                    title="向右分栏对照打开正文.md"
                    aria-label="向右分栏对照打开"
                    @click.stop="openExplorerProseChapter(ch, true)"
                  >
                    <WorkbenchIcon name="split-right" :size="12" />
                  </button>
                  <button
                    v-if="!chapterOrderIssue"
                    type="button"
                    class="vsc-tree-row-action"
                    title="移入章节回收站"
                    aria-label="删除章节"
                    @click.stop="requestDeleteChapter(ch)"
                  >
                    <WorkbenchIcon name="trash" :size="12" />
                  </button>
                </template>
              </div>
            </div>
          </div>
        </div>
      </div>

      </template>
    </div>

    <!-- MODE 2: Cross-Folder Full-Book Search -->
    <div v-else class="vsc-tree-scroll">
      <label class="vsc-tree-filter">
        <WorkbenchIcon name="search" :size="13" />
        <input
          v-model="globalSearchQuery"
          type="search"
          aria-label="全书搜索"
          data-testid="global-book-search-input"
          placeholder="搜索总纲、卷纲、章纲、正文、设定与素材…"
          autocomplete="off"
        />
      </label>
      <div v-if="!globalSearchQuery.trim()" class="vsc-tree-empty">
        输入关键词，跨文件夹检索 <code>总纲.md</code>、<code>卷纲/</code>、<code>章纲/</code>、<code>正文/</code>、<code>设定/</code> 与 <code>素材/</code>。
      </div>
      <div v-else-if="!globalSearchResults.length" class="vsc-tree-empty">没有找到匹配的 `.md` 文档。</div>
      <div v-else class="vsc-search-hits">
        <div v-for="hit in globalSearchResults" :key="hit.id" class="vsc-search-hit-row">
          <button type="button" class="vsc-search-hit" @click="hit.open()">
            <b>{{ hit.path }}</b>
            <small>{{ hit.snippet }}</small>
          </button>
          <button type="button" class="vsc-tree-row-action always" title="向右分栏对照打开" @click="hit.split()">
            <WorkbenchIcon name="split-right" :size="12" />
          </button>
        </div>
      </div>
    </div>

    <ExplorerContextMenu
      :open="ctxMenu.open"
      :x="ctxMenu.x"
      :y="ctxMenu.y"
      :items="ctxMenu.items"
      test-id="explorer-context-menu"
      @close="ctxMenu.open = false"
    />

    <ManuscriptExportDialog
      ref="exportDialog"
      :work-item="current"
      :chapters="chapters"
      :selected-id="selectedId"
      :volumes="outlinePlanning.volumes"
      :placements="outlinePlanning.chapterPlacements"
      :blocked="busy || Boolean(chapterOrderIssue)"
      :export-selection="exportSelectedChapters"
    />
  </aside>
</template>

<style scoped>
.vsc-explorer-pane:focus {
  outline: none;
}

.vsc-explorer-header {
  flex: 0 0 34px;
  height: 34px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 8px 0 14px;
  background: transparent;
  border-bottom: 0;
  gap: 6px;
}

.vsc-explorer-eyebrow {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font: 500 11.5px/1 var(--sans);
  letter-spacing: 0.02em;
  color: var(--vsc-fg-secondary);
}

.vsc-explorer-toolbar {
  display: inline-flex;
  align-items: center;
  gap: 1px;
  flex: none;
  opacity: 0.68;
  transition: opacity 120ms ease;
}

.vsc-explorer-pane:hover .vsc-explorer-toolbar,
.vsc-explorer-toolbar:focus-within {
  opacity: 1;
}

.vsc-explorer-toolbar .vsc-icon-btn {
  width: 22px;
  height: 22px;
}

.vsc-explorer-alert-wrap {
  margin: 8px 10px 4px;
}

.vsc-tree-subfolder-block {
  content-visibility: auto;
  contain-intrinsic-size: auto 24px;
}

.vsc-explorer-disclosure {
  margin: 6px 10px;
  padding: 8px 10px;
  border: 1px solid var(--vsc-border);
  border-radius: var(--vsc-radius-sm);
  background: var(--vsc-bg-editor);
  font-size: 12px;
}

.vsc-explorer-feedback {
  margin: 6px 10px;
  padding: 8px 10px;
  border: 1px solid var(--vsc-accent);
  border-radius: var(--vsc-radius-sm);
  font-size: 12px;
}

.vsc-issue-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 6px;
}

.vsc-tree-scroll {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  padding: 0 0 14px;
}

.vsc-tree-filter {
  display: flex;
  align-items: center;
  gap: 6px;
  height: 24px;
  margin: 0 10px 6px;
  padding: 0 7px;
  border: 1px solid var(--vsc-border-subtle, var(--vsc-border));
  border-radius: var(--vsc-radius-xs);
  background: color-mix(in srgb, var(--vsc-bg-input, var(--vsc-bg-editor)) 58%, var(--vsc-bg-sidebar));
  color: var(--vsc-fg-muted);
  transition: border-color 100ms ease, background-color 100ms ease;
}

.vsc-tree-filter:focus-within {
  border-color: var(--vsc-accent);
  background: var(--vsc-bg-input, var(--vsc-bg-editor));
  outline: 1px solid color-mix(in srgb, var(--vsc-accent) 40%, transparent);
}

.vsc-tree-filter input {
  flex: 1 1 auto;
  min-width: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--vsc-fg);
  font: 400 12px/1 var(--sans);
}

.vsc-search-mode-pill {
  flex: none;
  height: 18px;
  padding: 0 6px;
  border: 1px solid var(--vsc-border);
  border-radius: 3px;
  background: var(--vsc-bg-sidebar);
  color: var(--vsc-fg-muted);
  font: 500 10.5px/1 var(--sans);
  cursor: pointer;
}

.vsc-search-mode-pill:hover,
.vsc-search-mode-pill.active {
  border-color: var(--vsc-accent);
  background: var(--vsc-accent-soft);
  color: var(--vsc-accent);
}

.vsc-trash-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 0 8px 8px;
  padding: 6px 8px;
  border: 1px solid var(--vsc-accent);
  border-radius: var(--vsc-radius-sm);
  background: var(--vsc-accent-soft);
  font-size: 12px;
}

.vsc-tree-section {
  margin-bottom: 1px;
}

.vsc-tree-folder-row {
  display: flex;
  align-items: center;
  height: 22px;
  min-height: 22px;
  max-height: 22px;
  margin: 0 5px;
  padding: 0 3px;
  border-radius: 5px;
  overflow: hidden;
}

.vsc-tree-folder-row:hover {
  background: var(--vsc-hover);
}

.vsc-tree-folder {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 5px;
  height: 22px;
  min-height: 22px;
  max-height: 22px;
  padding: 0 4px 0 6px;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: var(--vsc-fg);
  font: 500 12.5px/22px var(--sans);
  cursor: pointer;
  text-align: left;
  overflow: hidden;
}

.vsc-tree-folder > :deep(.vsc-vector-icon) {
  flex: none;
  color: var(--vsc-fg-muted);
}

.vsc-tree-folder-row.nested .vsc-tree-folder {
  font-weight: 500;
  color: var(--vsc-fg-secondary);
}

.vsc-tree-count {
  flex: none;
  margin-left: auto;
  padding-left: 4px;
  color: var(--vsc-fg-muted);
  font: 400 10.5px/1 var(--sans);
  opacity: 0.78;
  white-space: nowrap;
}

.vsc-tree-children {
  padding-left: 8px;
  border-left: 1px solid var(--vsc-tree-indent, color-mix(in srgb, var(--vsc-border) 50%, transparent));
  margin-left: 15px;
}

.vsc-tree-children.nested {
  padding-left: 7px;
  margin-left: 11px;
}

.vsc-tree-row {
  display: flex;
  align-items: center;
  height: 22px;
  min-height: 22px;
  max-height: 22px;
  margin: 0 5px;
  padding: 0 3px;
  border-radius: 5px;
  overflow: hidden;
}

.vsc-tree-row.top-level {
  margin: 1px 5px;
}

.vsc-tree-row:hover {
  background: var(--vsc-hover);
}

.vsc-tree-row.selected {
  background: var(--vsc-list-active-bg, var(--vsc-accent-soft));
  color: var(--vsc-fg);
  font-weight: 500;
}

/* Semantic VS Code Seti-style subtle file icon accents */
.vsc-tree-file :deep(.vsc-file-icon--prose) {
  color: var(--vsc-accent);
}
.vsc-tree-file :deep(.vsc-file-icon--outline) {
  color: color-mix(in srgb, var(--vsc-accent) 72%, var(--vsc-fg-muted));
}
.vsc-tree-file :deep(.vsc-file-icon--volume),
.vsc-tree-file :deep(.vsc-file-icon--total) {
  color: color-mix(in srgb, var(--gold, var(--vsc-accent)) 72%, var(--vsc-fg-secondary));
}
.vsc-tree-file :deep(.vsc-file-icon--setting) {
  color: color-mix(in srgb, var(--studio-leaf, var(--vsc-accent)) 82%, var(--vsc-fg-secondary));
}
.vsc-tree-file :deep(.vsc-file-icon--material) {
  color: var(--vsc-fg-muted);
}

.vsc-tree-file {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 5px;
  height: 22px;
  min-height: 22px;
  max-height: 22px;
  padding: 0 6px;
  border: 0;
  background: transparent;
  color: inherit;
  font: 400 12px/22px var(--sans);
  cursor: pointer;
  text-align: left;
  overflow: hidden;
}

.vsc-tree-file > :deep(.vsc-vector-icon) {
  flex: none;
}

.vsc-tree-label {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.vsc-tree-meta {
  flex: none;
  padding-left: 4px;
  color: var(--vsc-fg-muted);
  font: 400 10.5px/1 var(--sans);
  white-space: nowrap;
}

.vsc-tree-row-action {
  flex: none;
  display: none;
  place-items: center;
  width: 20px;
  height: 20px;
  padding: 0;
  border: 0;
  border-radius: 3px;
  background: transparent;
  color: var(--vsc-fg-muted);
  cursor: pointer;
}

.vsc-tree-row:hover .vsc-tree-row-action,
.vsc-tree-folder-row:hover .vsc-tree-row-action,
.vsc-tree-row-action.always {
  display: grid;
}

.vsc-tree-row-action:hover:not(:disabled) {
  color: var(--vsc-fg);
  background: var(--vsc-hover);
}

.vsc-inline-rename-wrap {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 4px;
  height: 22px;
  padding: 0 4px 0 6px;
}

.vsc-inline-rename-prefix {
  flex: none;
  color: var(--vsc-fg-muted);
  font: 500 11px/1 var(--sans);
  white-space: nowrap;
}

.vsc-inline-rename-input {
  flex: 1 1 auto;
  min-width: 0;
  height: 19px;
  padding: 0 5px;
  border: 1px solid var(--vsc-accent);
  border-radius: 3px;
  outline: none;
  background: var(--vsc-bg-editor);
  color: var(--vsc-fg);
  font: 400 12px/1 var(--sans);
}

.vsc-tree-empty {
  padding: 6px 8px;
  color: var(--vsc-fg-muted);
  font-size: 11.5px;
  line-height: 1.5;
}

.vsc-tree-opening-guard {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 10px;
  color: var(--vsc-fg-muted);
  font: 500 12px/1.4 var(--sans);
  pointer-events: none;
  user-select: none;
}

.vsc-search-hits {
  display: grid;
  gap: 4px;
  padding: 2px 4px;
}

.vsc-search-hit-row {
  display: flex;
  align-items: center;
  gap: 4px;
}

.vsc-search-hit {
  flex: 1 1 auto;
  min-width: 0;
  display: grid;
  gap: 3px;
  padding: 7px 9px;
  border: 1px solid var(--vsc-border);
  border-radius: var(--vsc-radius-sm);
  background: var(--vsc-bg-editor);
  color: var(--vsc-fg);
  text-align: left;
  cursor: pointer;
}

.vsc-search-hit:hover,
.vsc-search-hit.selected {
  border-color: var(--vsc-accent);
  background: var(--vsc-accent-soft);
}

.vsc-search-hit b {
  font-size: 12px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.vsc-search-hit small {
  color: var(--vsc-fg-muted);
  font-size: 11px;
  line-height: 1.45;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.vsc-chronicle-row-title {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
</style>
