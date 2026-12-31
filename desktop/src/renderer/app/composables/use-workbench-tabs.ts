import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { readBookLastEdit, writeBookLastEdit } from '../services/book-last-edit-memory'
import {
  MATERIAL_MARKDOWN_ITEMS,
  SETTING_MARKDOWN_ITEMS,
  formatChapterOutlineRelativePath,
  formatChapterProseRelativePath,
  formatVolumeOutlineFileName,
  formatVolumeOutlineRelativePath,
  loaderBadgeLabelForKind,
  type WorkbenchLoaderKind
} from '../services/folder-markdown-routing'

export type WorkbenchTab = {
  uri: string
  kind: WorkbenchLoaderKind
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

export function useWorkbenchTabs(workspace: Record<string, any>) {
  const tabs = ref<WorkbenchTab[]>([])
  const activeTabUri = ref<string>('')
  const splitTab = ref<WorkbenchTab | null>(null)
  const aiFloatingWindowOpen = ref(false)
  const editorAllClosed = ref(false)
  let syncingFromTab = false
  let trackedBookPath: string | undefined
  let hydratedTabsForBook: string | undefined
  let lastNavSignature = ''
  let persistTimer: ReturnType<typeof setTimeout> | undefined

  function schedulePersistSession() {
    const bookPath = workspace.current?.value?.path
    const stillOpening = workspace.workspaceDirectoryHydrated
      ? !workspace.workspaceDirectoryHydrated.value
      : Boolean(workspace.workspaceOpening?.value)
    if (!bookPath || stillOpening) return
    if (persistTimer) clearTimeout(persistTimer)
    persistTimer = setTimeout(() => {
      if (workspace.current?.value?.path !== bookPath) return
      const activeVal = workspace.active?.value
      if (!activeVal || activeVal === 'settings') return
      const chapterId = workspace.selectedId?.value ?? null
      const chapterRec = (workspace.chapters?.value ?? []).find((c: any) => c.id === chapterId)
      const editorSnap = workspace.manuscriptEditor?.value?.viewSnapshot?.() || null
      writeBookLastEdit(bookPath, {
        chapterId,
        chapterTitle: workspace.chapterTitle?.value || chapterRec?.title || '',
        chapterPosition: chapterRec?.position ?? null,
        active: activeVal,
        outlineMode: workspace.outlineMode?.value,
        selectedVolume: workspace.selectedVolume?.value ?? null,
        plannedChapterId: workspace.plannedChapter?.value?.chapterId ?? null,
        materialSection: workspace.materialSection?.value,
        timelineMode: workspace.timelineMode?.value,
        activeTabUri: activeTabUri.value,
        activeTabLabel: activeTab.value?.label || '',
        openTabs: tabs.value.map(item => ({ ...item, ...(item.payload ? { payload: { ...item.payload } } : {}) })),
        ...(chapterId && editorSnap ? { editorViews: { [String(chapterId)]: editorSnap } } : {})
      })
    }, 220)
  }

  onBeforeUnmount(() => {
    if (persistTimer) clearTimeout(persistTimer)
  })

  const activeTab = computed<WorkbenchTab | null>(
    () => tabs.value.find(item => item.uri === activeTabUri.value) ?? tabs.value[0] ?? null
  )

  // AI never enters the .md editor tab strip; it runs in the Right Secondary Window or Floating AI Window.
  const agentInEditorTab = computed(() => false)
  const aiInFloatingWindow = computed(() => Boolean(workspace.current?.value && aiFloatingWindowOpen.value))

  const activeBreadcrumb = computed(() => activeTab.value?.relativePath || '')
  const activeLoaderBadge = computed(() =>
    activeTab.value ? loaderBadgeLabelForKind(activeTab.value.kind) : ''
  )

  function resolveVolumeMeta(volumeNumber: number | null | undefined): { volume: number; title: string } | null {
    if (!volumeNumber || volumeNumber < 1) return null
    const formal = (workspace.outlinePlanning?.value?.volumes ?? []).find(
      (item: any) => item.volume === volumeNumber
    )
    if (formal) return { volume: formal.volume, title: formal.title || '' }
    const draft = (workspace.planningDraft?.value?.volumes ?? []).find(
      (item: any) => item.order === volumeNumber
    )
    if (draft) return { volume: draft.order, title: draft.title || '' }
    return { volume: volumeNumber, title: '' }
  }

  function resolveChapterVolume(chapterId: number | null | undefined): { volume: number | null; title: string } {
    if (!chapterId) return { volume: null, title: '' }
    const placement = (workspace.outlinePlanning?.value?.chapterPlacements ?? []).find(
      (item: any) => item.chapterId === chapterId
    )
    if (placement?.volume) {
      const meta = resolveVolumeMeta(placement.volume)
      return { volume: placement.volume, title: meta?.title || '' }
    }
    const catalog = (workspace.outlineFullCatalog?.value ?? []).find((item: any) => item.id === chapterId)
    if (catalog?.volume) {
      const meta = resolveVolumeMeta(catalog.volume)
      return { volume: catalog.volume, title: meta?.title || '' }
    }
    return { volume: null, title: '' }
  }

  function buildTabFromControllerState(): WorkbenchTab | null {
    if (!workspace.current?.value) return null

    // Settings, Plugins, and Knowledge Vault open in independent floating windows and never enter .md tabs.
    const active = workspace.active?.value
    if (active === 'settings') {
      return null
    }
    if (active === 'ai-chat' || active === 'book-home' || active === 'group') {
      if ((workspace.chapters?.value?.length ?? 0) > 0 && workspace.selectedId?.value) {
        workspace.active.value = 'desk'
        return buildTabFromControllerState()
      }
      workspace.active.value = 'profile'
      return buildTabFromControllerState()
    }

    if (active === 'desk') {
      const chapterId = workspace.selectedId?.value
      const chapters = workspace.chapters?.value ?? []
      if (!chapterId) return null
      const index = chapters.findIndex((item: any) => item.id === chapterId)
      const record = index >= 0 ? chapters[index] : null
      const chapterNo = record?.position ?? (index >= 0 ? index + 1 : 1)
      const catalogMatch = (workspace.outlineFullCatalog?.value ?? []).find((c: any) => c.id === chapterId)
      const title = String(workspace.chapterTitle?.value || record?.title || catalogMatch?.title || '').trim()
      const vol = resolveChapterVolume(chapterId)
      const rel = formatChapterProseRelativePath(vol.volume, vol.title, chapterNo, title)
      const fileName = rel.split('/').at(-1) || '正文.md'
      return {
        uri: `md://prose/${chapterId}`,
        kind: 'manuscript-prose-md',
        label: fileName,
        relativePath: rel,
        icon: 'file-md',
        closable: true,
        payload: { chapterId, volume: vol.volume }
      }
    }

    if (active === 'outline') {
      const mode = workspace.outlineMode?.value
      if (mode === 'total') {
        return {
          uri: 'md://outline/total',
          kind: 'total-outline-md',
          label: '总纲.md',
          relativePath: '总纲.md',
          icon: 'file-md',
          closable: true
        }
      }
      if (mode === 'volume') {
        const volNo = workspace.selectedVolume?.value || 1
        const meta = resolveVolumeMeta(volNo)
        const fileName = formatVolumeOutlineFileName(volNo, meta?.title)
        const rel = formatVolumeOutlineRelativePath(volNo, meta?.title)
        return {
          uri: `md://outline/volume/${volNo}`,
          kind: 'volume-outline-md',
          label: fileName,
          relativePath: rel,
          icon: 'layers',
          closable: true,
          payload: { volume: volNo }
        }
      }
      if (mode === 'plannedChapter' && workspace.plannedChapter?.value) {
        const doc = workspace.plannedChapter.value
        const catalogItem = (workspace.outlineFullCatalog?.value ?? []).find((c: any) => c.id === doc.chapterId)
        const chapterNo = catalogItem?.position ?? doc.chapterId
        const vol = resolveChapterVolume(doc.chapterId)
        const title = workspace.plannedChapterTitle?.value || doc.title || '独立章纲'
        const rel = formatChapterOutlineRelativePath(vol.volume, vol.title, chapterNo, title)
        const baseName = rel.split('/').at(-1) || '章纲.md'
        return {
          uri: `md://outline/chapter/planned-${doc.chapterId}`,
          kind: 'chapter-outline-md',
          label: `${baseName} (纲)`,
          relativePath: rel,
          icon: 'file-code',
          closable: true,
          payload: { chapterId: doc.chapterId, volume: vol.volume, plannedOnly: true }
        }
      }
      const chapterId = workspace.selectedId?.value
      const catalogItem = (workspace.outlineFullCatalog?.value ?? []).find((c: any) => c.id === chapterId)
      const chapterNo = catalogItem?.position ?? workspace.selectedChapterPosition?.value ?? 1
      const vol = resolveChapterVolume(chapterId)
      const title = workspace.chapterTitle?.value || catalogItem?.title || '章纲'
      const rel = formatChapterOutlineRelativePath(vol.volume, vol.title, chapterNo, title)
      const baseName = rel.split('/').at(-1) || '章纲.md'
      return {
        uri: chapterId ? `md://outline/chapter/${chapterId}` : 'md://outline/chapter/empty',
        kind: 'chapter-outline-md',
        label: `${baseName} (纲)`,
        relativePath: rel,
        icon: 'file-code',
        closable: true,
        payload: { chapterId: chapterId ?? null, volume: vol.volume, plannedOnly: false }
      }
    }

    if (['profile', 'preparation', 'characters', 'world', 'realms', 'system', 'foreshadow-relations'].includes(active)) {
      const normalizedKey = active === 'preparation' ? 'profile' : active
      const item = SETTING_MARKDOWN_ITEMS.find(entry => entry.activeKey === normalizedKey) ?? SETTING_MARKDOWN_ITEMS[0]!
      return {
        uri: `md://setting/${item.leafId}`,
        kind: 'setting-md',
        label: item.fileName,
        relativePath: item.relativePath,
        icon: 'database',
        closable: true,
        payload: { leafId: item.leafId }
      }
    }

    if (active === 'research') {
      const sec = workspace.materialSection?.value || 'notes'
      const item = MATERIAL_MARKDOWN_ITEMS.find(entry => entry.sectionKey === sec) ?? MATERIAL_MARKDOWN_ITEMS[0]!
      return {
        uri: `md://material/${item.leafId}`,
        kind: 'material-md',
        label: item.fileName,
        relativePath: item.relativePath,
        icon: 'globe',
        closable: true,
        payload: { leafId: item.leafId }
      }
    }

    // Legacy timeline/chronicle navigations redirect seamlessly to pure Markdown 设定/伏笔与关系.md
    if (active === 'timeline') {
      workspace.active.value = 'foreshadow-relations'
      return buildTabFromControllerState()
    }

    if (active === 'review') {
      workspace.openBottomPanelTab?.('review')
      return {
        uri: 'md://prose/review-redirect',
        kind: 'manuscript-prose-md',
        label: '正文审校视图.md',
        relativePath: '正文 / 按需一致性检查',
        icon: 'review',
        closable: true
      }
    }

    // Fallback: land cleanly on prose or 设定/作品定义 (never an AI chat tab)
    if ((workspace.chapters?.value?.length ?? 0) > 0 && workspace.selectedId?.value) {
      workspace.active.value = 'desk'
      return buildTabFromControllerState()
    }
    workspace.active.value = 'profile'
    return buildTabFromControllerState()
  }

  function upsertTab(tab: WorkbenchTab, makeActive = true) {
    editorAllClosed.value = false
    // When a real prose chapter opens, replace any placeholder md://prose/empty tab cleanly
    if (tab.kind === 'manuscript-prose-md' && tab.uri !== 'md://prose/empty') {
      const emptyIdx = tabs.value.findIndex(item => item.uri === 'md://prose/empty')
      if (emptyIdx >= 0 && !tabs.value.some(item => item.uri === tab.uri)) {
        tabs.value.splice(emptyIdx, 1, tab)
        if (makeActive) activeTabUri.value = tab.uri
        return
      }
      if (emptyIdx >= 0) {
        tabs.value.splice(emptyIdx, 1)
      }
    }
    const existingIndex = tabs.value.findIndex(
      item => item.uri === tab.uri || (tab.kind === 'chronicle-view' && item.kind === 'chronicle-view')
    )
    if (existingIndex >= 0) {
      tabs.value[existingIndex] = { ...tabs.value[existingIndex]!, ...tab }
    } else {
      tabs.value.push(tab)
    }
    if (makeActive) {
      activeTabUri.value = tab.uri
    }
  }

  async function activateTab(tab: WorkbenchTab) {
    if (tab.uri === activeTabUri.value) return
    syncingFromTab = true
    try {
      if (tab.kind === 'total-outline-md') {
        await workspace.selectWorkspaceLeaf?.('total-outline')
        activeTabUri.value = tab.uri
        return
      }
      if (tab.kind === 'volume-outline-md' && tab.payload?.volume) {
        await workspace.openVolumeOutline?.(tab.payload.volume)
        activeTabUri.value = tab.uri
        return
      }
      if (tab.kind === 'chapter-outline-md' && tab.payload?.chapterId) {
        const catalogItem = (workspace.outlineFullCatalog?.value ?? []).find(
          (item: any) => item.id === tab.payload?.chapterId && Boolean(item.plannedOnly) === Boolean(tab.payload?.plannedOnly)
        ) ?? (workspace.outlineFullCatalog?.value ?? []).find((item: any) => item.id === tab.payload?.chapterId)
        if (catalogItem) await workspace.openChapterFromOutlineCatalog?.(catalogItem)
        else await workspace.selectWorkspaceLeaf?.('chapter-outline')
        activeTabUri.value = tab.uri
        return
      }
      if (tab.kind === 'manuscript-prose-md') {
        if (tab.payload?.chapterId) {
          const ch = (workspace.chapters?.value ?? []).find((item: any) => item.id === tab.payload?.chapterId)
          if (ch && workspace.selectedId?.value !== ch.id) {
            const switched = await workspace.selectChapter?.(ch, null, null, { backgroundProjection: true })
            if (switched === false) return
          }
        }
        if (workspace.active?.value !== 'desk') {
          await workspace.selectWorkspaceLeaf?.('chapters')
          if (workspace.active?.value !== 'desk') return
        }
        activeTabUri.value = tab.uri
        return
      }
      if ((tab.kind === 'setting-md' || tab.kind === 'material-md' || tab.kind === 'chronicle-view') && tab.payload?.leafId) {
        await workspace.selectWorkspaceLeaf?.(tab.payload.leafId)
        activeTabUri.value = tab.uri
        return
      }
      activeTabUri.value = tab.uri
    } finally {
      syncingFromTab = false
    }
  }

  async function closeTab(uri: string) {
    const idx = tabs.value.findIndex(item => item.uri === uri)
    if (idx < 0) return
    tabs.value.splice(idx, 1)
    if (tabs.value.length === 0) {
      if (splitTab.value) {
        const promoted = splitTab.value
        splitTab.value = null
        upsertTab(promoted, true)
        await activateTab(promoted)
        return
      }
      activeTabUri.value = ''
      editorAllClosed.value = true
      return
    }
    if (activeTabUri.value === uri) {
      const next = tabs.value[Math.min(idx, tabs.value.length - 1)]
      if (next) await activateTab(next)
    }
  }

  async function closeOtherTabs(keepUri: string) {
    const target = tabs.value.find(item => item.uri === keepUri)
    if (!target) return
    tabs.value = tabs.value.filter(item => item.uri === keepUri || !item.closable)
    if (activeTabUri.value !== keepUri) {
      await activateTab(target)
    }
  }

  async function closeTabsToRight(anchorUri: string) {
    const idx = tabs.value.findIndex(item => item.uri === anchorUri)
    if (idx < 0) return
    const kept = tabs.value.filter((item, i) => i <= idx || !item.closable)
    const activeStillPresent = kept.some(item => item.uri === activeTabUri.value)
    tabs.value = kept
    if (!activeStillPresent) {
      const fallback = kept[idx] ?? kept.at(-1)
      if (fallback) await activateTab(fallback)
    }
  }

  async function closeAllTabs() {
    const unclosable = tabs.value.filter(item => !item.closable)
    tabs.value = unclosable
    splitTab.value = null
    if (unclosable.length > 0) {
      await activateTab(unclosable[0]!)
    } else {
      activeTabUri.value = ''
      editorAllClosed.value = true
    }
  }

  function refreshOpenTabLabels() {
    if (!tabs.value.length && !splitTab.value) return
    const refreshSingle = (tab: WorkbenchTab): WorkbenchTab => {
      if (tab.kind === 'volume-outline-md' && tab.payload?.volume) {
        const meta = resolveVolumeMeta(tab.payload.volume)
        return {
          ...tab,
          label: formatVolumeOutlineFileName(tab.payload.volume, meta?.title),
          relativePath: formatVolumeOutlineRelativePath(tab.payload.volume, meta?.title)
        }
      }
      if (tab.kind === 'manuscript-prose-md' && tab.payload?.chapterId) {
        const list = workspace.chapters?.value ?? []
        const idx = list.findIndex((c: any) => c.id === tab.payload?.chapterId)
        const rec = idx >= 0 ? list[idx] : null
        if (!rec) return tab
        const chapterNo = rec.position ?? idx + 1
        const liveTitle =
          workspace.selectedId?.value === rec.id && workspace.chapterTitle?.value
            ? workspace.chapterTitle.value
            : rec.title
        const vol = resolveChapterVolume(rec.id)
        const rel = formatChapterProseRelativePath(vol.volume, vol.title, chapterNo, liveTitle)
        return {
          ...tab,
          label: rel.split('/').at(-1) || tab.label,
          relativePath: rel,
          payload: { ...tab.payload, volume: vol.volume }
        }
      }
      if (tab.kind === 'chapter-outline-md' && tab.payload?.chapterId) {
        const cat = (workspace.outlineFullCatalog?.value ?? []).find((c: any) => c.id === tab.payload?.chapterId)
        const chapterNo = cat?.position ?? tab.payload.chapterId
        const liveTitle =
          tab.payload.plannedOnly && workspace.plannedChapter?.value?.chapterId === tab.payload.chapterId
            ? workspace.plannedChapterTitle?.value || cat?.title || '独立章纲'
            : !tab.payload.plannedOnly && workspace.selectedId?.value === tab.payload.chapterId
              ? workspace.chapterTitle?.value || cat?.title || '章纲'
              : cat?.title || '章纲'
        const vol = resolveChapterVolume(tab.payload.chapterId)
        const rel = formatChapterOutlineRelativePath(vol.volume, vol.title, chapterNo, liveTitle)
        const baseName = rel.split('/').at(-1) || '章纲.md'
        return {
          ...tab,
          label: `${baseName} (纲)`,
          relativePath: rel,
          payload: { ...tab.payload, volume: vol.volume }
        }
      }
      return tab
    }
    tabs.value = tabs.value.map(refreshSingle)
    if (splitTab.value) {
      splitTab.value = refreshSingle(splitTab.value)
    }
  }

  function popoutAiWindow() {
    aiFloatingWindowOpen.value = true
    if (workspace.assistantPresented) workspace.assistantPresented.value = true
    void nextTick(() => {
      document.querySelector<HTMLTextAreaElement>('[data-testid="field-assistant-instruction"]')?.focus()
    })
  }

  function openAiChatTab() {
    popoutAiWindow()
  }

  function dockAiChatToSidebar() {
    aiFloatingWindowOpen.value = false
    if (workspace.assistantPresented) workspace.assistantPresented.value = true
  }

  function toggleRightAgentSidebar() {
    if (workspace.assistantPresented) {
      workspace.assistantPresented.value = !workspace.assistantPresented.value
    }
  }

  function markNewBookDirectAiLanding() {
    aiFloatingWindowOpen.value = false
    if (workspace.assistantPresented) workspace.assistantPresented.value = true
  }

  function splitEditorRight(targetTab?: WorkbenchTab | null) {
    const candidate = targetTab ?? activeTab.value
    if (!candidate) return
    if (candidate.kind === 'ai-chat') {
      // AI 对话无需只读分栏，直接停靠到右侧副边栏即可左右并排对照！
      void dockAiChatToSidebar()
      return
    }
    splitTab.value = { ...candidate }
  }

  function closeSplitEditor() {
    splitTab.value = null
  }

  async function promoteSplitToPrimary() {
    if (!splitTab.value) return
    const target = splitTab.value
    upsertTab(target, false)
    await activateTab(target)
  }

  async function swapSplitWithPrimary() {
    if (!splitTab.value || !activeTab.value || activeTab.value.kind === 'ai-chat') return
    const prevPrimary = { ...activeTab.value }
    const nextPrimary = { ...splitTab.value }
    splitTab.value = prevPrimary
    upsertTab(nextPrimary, false)
    await activateTab(nextPrimary)
  }

  // Explorer direct openers
  async function openExplorerTotalOutline(inSplit = false) {
    const tab: WorkbenchTab = {
      uri: 'md://outline/total',
      kind: 'total-outline-md',
      label: '总纲.md',
      relativePath: '总纲.md',
      icon: 'file-md',
      closable: true
    }
    if (inSplit) {
      splitEditorRight(tab)
      return
    }
    await workspace.selectWorkspaceLeaf?.('total-outline')
    upsertTab(tab, true)
  }

  async function openExplorerVolumeOutline(volumeNumber: number, volumeTitle?: string, inSplit = false) {
    const tab: WorkbenchTab = {
      uri: `md://outline/volume/${volumeNumber}`,
      kind: 'volume-outline-md',
      label: formatVolumeOutlineFileName(volumeNumber, volumeTitle),
      relativePath: formatVolumeOutlineRelativePath(volumeNumber, volumeTitle),
      icon: 'layers',
      closable: true,
      payload: { volume: volumeNumber }
    }
    if (inSplit) {
      splitEditorRight(tab)
      return
    }
    await workspace.openVolumeOutline?.(volumeNumber)
    upsertTab(tab, true)
  }

  async function openExplorerChapterOutline(catalogItem: any, inSplit = false) {
    const volMeta = resolveVolumeMeta(catalogItem.volume)
    const rel = formatChapterOutlineRelativePath(
      catalogItem.volume,
      volMeta?.title,
      catalogItem.position ?? catalogItem.id,
      catalogItem.title
    )
    const baseName = rel.split('/').at(-1) || '章纲.md'
    const tab: WorkbenchTab = {
      uri: catalogItem.plannedOnly ? `md://outline/chapter/planned-${catalogItem.id}` : `md://outline/chapter/${catalogItem.id}`,
      kind: 'chapter-outline-md',
      label: `${baseName} (纲)`,
      relativePath: rel,
      icon: 'file-code',
      closable: true,
      payload: { chapterId: catalogItem.id, volume: catalogItem.volume ?? null, plannedOnly: Boolean(catalogItem.plannedOnly) }
    }
    if (inSplit) {
      splitEditorRight(tab)
      return
    }
    await workspace.openChapterFromOutlineCatalog?.(catalogItem)
    upsertTab(tab, true)
  }

  async function openExplorerProseChapter(chapter: any, inSplit = false) {
    const chapters = workspace.chapters?.value ?? []
    const idx = chapters.findIndex((item: any) => item.id === chapter.id)
    const chapterNo = chapter.position ?? (idx >= 0 ? idx + 1 : 1)
    const vol = resolveChapterVolume(chapter.id)
    const rel = formatChapterProseRelativePath(vol.volume, vol.title, chapterNo, chapter.title)
    const tab: WorkbenchTab = {
      uri: `md://prose/${chapter.id}`,
      kind: 'manuscript-prose-md',
      label: rel.split('/').at(-1) || '正文.md',
      relativePath: rel,
      icon: 'file-md',
      closable: true,
      payload: { chapterId: chapter.id, volume: vol.volume }
    }
    if (inSplit) {
      splitEditorRight(tab)
      return
    }
    if (workspace.pluginMarketOpen?.value) workspace.pluginMarketOpen.value = false
    if (workspace.inspirationOpen?.value) workspace.inspirationOpen.value = false
    syncingFromTab = true
    try {
      const switched = await workspace.selectChapter?.(chapter, null, null, { backgroundProjection: true })
      if (switched === false) return
      if (workspace.active?.value !== 'desk') {
        await workspace.selectWorkspaceLeaf?.('chapters')
        if (workspace.active?.value !== 'desk') return
      }
      upsertTab(tab, true)
    } finally {
      syncingFromTab = false
    }
  }

  async function openExplorerSettingMarkdown(leafId: SettingLeafId, inSplit = false) {
    const item = SETTING_MARKDOWN_ITEMS.find(entry => entry.leafId === leafId) ?? SETTING_MARKDOWN_ITEMS[0]!
    const tab: WorkbenchTab = {
      uri: `md://setting/${item.leafId}`,
      kind: 'setting-md',
      label: item.fileName,
      relativePath: item.relativePath,
      icon: 'database',
      closable: true,
      payload: { leafId: item.leafId }
    }
    if (inSplit) {
      splitEditorRight(tab)
      return
    }
    if (workspace.pluginMarketOpen?.value) workspace.pluginMarketOpen.value = false
    if (workspace.inspirationOpen?.value) workspace.inspirationOpen.value = false
    await workspace.selectWorkspaceLeaf?.(item.leafId)
    upsertTab(tab, true)
  }

  async function openExplorerMaterialMarkdown(leafId: MaterialLeafId, inSplit = false) {
    const item = MATERIAL_MARKDOWN_ITEMS.find(entry => entry.leafId === leafId) ?? MATERIAL_MARKDOWN_ITEMS[0]!
    const tab: WorkbenchTab = {
      uri: `md://material/${item.leafId}`,
      kind: 'material-md',
      label: item.fileName,
      relativePath: item.relativePath,
      icon: 'globe',
      closable: true,
      payload: { leafId: item.leafId }
    }
    if (inSplit) {
      splitEditorRight(tab)
      return
    }
    if (workspace.pluginMarketOpen?.value) workspace.pluginMarketOpen.value = false
    if (workspace.inspirationOpen?.value) workspace.inspirationOpen.value = false
    await workspace.selectWorkspaceLeaf?.(item.leafId)
    upsertTab(tab, true)
  }

  type SettingLeafId = (typeof SETTING_MARKDOWN_ITEMS)[number]['leafId']
  type MaterialLeafId = (typeof MATERIAL_MARKDOWN_ITEMS)[number]['leafId']

  // Watch controller state changes so Ctrl+P, Activity Bar, background tasks, and smoke tests sync into VS Code tabs
  watch(
    () => [
      workspace.current?.value?.path,
      workspace.workspaceDirectoryHydrated ? !workspace.workspaceDirectoryHydrated.value : Boolean(workspace.workspaceOpening?.value),
      workspace.active?.value,
      workspace.outlineMode?.value,
      workspace.selectedVolume?.value,
      workspace.selectedId?.value,
      workspace.plannedChapter?.value?.chapterId,
      workspace.materialSection?.value,
      workspace.timelineMode?.value,
      workspace.inspirationOpen?.value,
      workspace.pluginMarketOpen?.value,
      workspace.settingsSection?.value,
      workspace.chapterTitle?.value,
      workspace.plannedChapterTitle?.value
    ],
    ([bookPath, opening]) => {
      if (!bookPath) {
        trackedBookPath = undefined
        hydratedTabsForBook = undefined
        lastNavSignature = ''
        editorAllClosed.value = false
        tabs.value = []
        activeTabUri.value = ''
        splitTab.value = null
        return
      }
      if (bookPath !== trackedBookPath) {
        trackedBookPath = bookPath
        hydratedTabsForBook = undefined
        lastNavSignature = ''
        editorAllClosed.value = false
        tabs.value = []
        activeTabUri.value = ''
        splitTab.value = null
      }
      // Never synthesize a transient "00-未归卷" or "未命名" tab before loadWorkspace finishes hydrating!
      if (opening) return
      if (hydratedTabsForBook !== bookPath) {
        hydratedTabsForBook = bookPath
        const persisted = readBookLastEdit(bookPath)
        if (persisted?.openTabs?.length) {
          const validChapterIds = new Set((workspace.chapters?.value ?? []).map((c: any) => c.id))
          const validPlannedIds = new Set((workspace.standaloneOutlineEntries?.value ?? []).map((e: any) => e.chapterId))
          const restoredTabs = (persisted.openTabs as WorkbenchTab[])
            .map((item): WorkbenchTab => {
              if (item?.kind === 'chronicle-view') {
                return {
                  uri: 'md://setting/foreshadow-relations',
                  kind: 'setting-md',
                  label: '伏笔与关系.md',
                  relativePath: '设定/伏笔与关系.md',
                  icon: 'database',
                  closable: true,
                  payload: { leafId: 'foreshadow-relations' }
                }
              }
              return item
            })
            .filter(item => {
              if (!item?.uri || !item?.kind) return false
              if (item.kind === 'manuscript-prose-md') {
                return Boolean(item.payload?.chapterId && validChapterIds.has(item.payload.chapterId))
              }
              if (item.kind === 'chapter-outline-md' && item.payload?.chapterId) {
                return validChapterIds.has(item.payload.chapterId) || validPlannedIds.has(item.payload.chapterId)
              }
              return true
            })
          if (restoredTabs.length) {
            tabs.value = restoredTabs
            refreshOpenTabLabels()
          }
        }
      }
      if (syncingFromTab) return
      if (workspace.active?.value === 'book-home' || workspace.active?.value === 'group' || workspace.active?.value === 'ai-chat') {
        workspace.active.value = (workspace.chapters?.value?.length ?? 0) > 0 ? 'desk' : 'profile'
      }
      const navSignature = [
        workspace.active?.value ?? '',
        workspace.outlineMode?.value ?? '',
        workspace.selectedVolume?.value ?? '',
        workspace.selectedId?.value ?? '',
        workspace.plannedChapter?.value?.chapterId ?? '',
        workspace.materialSection?.value ?? '',
        workspace.timelineMode?.value ?? ''
      ].join('|')
      if (editorAllClosed.value) {
        if (navSignature === lastNavSignature) return
        editorAllClosed.value = false
      }
      lastNavSignature = navSignature
      const derived = buildTabFromControllerState()
      if (!derived) return
      upsertTab(derived, true)
      schedulePersistSession()
    },
    { immediate: true }
  )

  // O(openTabs + volumes) lightweight signature — never deep-traverse 900 chapters on title/selection change!
  watch(
    () => {
      const volSig = (workspace.outlinePlanning?.value?.volumes ?? [])
        .map((v: any) => `${v.volume}:${v.title}`)
        .join('|')
      const draftVolSig = (workspace.planningDraft?.value?.volumes ?? [])
        .map((v: any) => `${v.order}:${v.title}`)
        .join('|')
      const openList = splitTab.value ? [...tabs.value, splitTab.value] : tabs.value
      const chapters = workspace.chapters?.value ?? []
      const tabTargetSig = openList
        .map((t) => {
          const cid = t.payload?.chapterId
          if (!cid) return t.uri
          const vol = resolveChapterVolume(cid).volume ?? 0
          const rec = chapters.find((c: any) => c.id === cid)
          return `${t.uri}:${vol}:${rec?.position ?? ''}:${rec?.title ?? ''}`
        })
        .join(';')
      return `${volSig}#${draftVolSig}#${tabTargetSig}#${workspace.chapterTitle?.value ?? ''}#${workspace.plannedChapterTitle?.value ?? ''}`
    },
    () => {
      refreshOpenTabLabels()
    }
  )

  watch(
    () => [
      activeTabUri.value,
      tabs.value.length,
      workspace.manuscriptInsertionAnchor?.value?.offset,
      workspace.manuscriptSelection?.value?.start
    ],
    () => {
      schedulePersistSession()
    }
  )

  return {
    tabs,
    activeTabUri,
    activeTab,
    splitTab,
    agentInEditorTab,
    aiFloatingWindowOpen,
    aiInFloatingWindow,
    activeBreadcrumb,
    activeLoaderBadge,
    activateTab,
    closeTab,
    closeOtherTabs,
    closeTabsToRight,
    closeAllTabs,
    popoutAiWindow,
    openAiChatTab,
    dockAiChatToSidebar,
    toggleRightAgentSidebar,
    markNewBookDirectAiLanding,
    splitEditorRight,
    closeSplitEditor,
    promoteSplitToPrimary,
    swapSplitWithPrimary,
    openExplorerTotalOutline,
    openExplorerVolumeOutline,
    openExplorerChapterOutline,
    openExplorerProseChapter,
    openExplorerSettingMarkdown,
    openExplorerMaterialMarkdown
  }
}
