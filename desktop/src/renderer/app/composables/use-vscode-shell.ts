import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { MirrorLayoutMigrationPreviewDto, MirrorLayoutMigrationResultDto } from '../../../contracts/library/types'

export type BottomPanelTabId = 'review' | 'facts' | 'tasks'
export type SidebarActivityId = 'explorer' | 'search' | 'chronicle'

const LEFT_SIDEBAR_STORAGE_KEY = 'lanjian-vsc-left-sidebar'
const BOTTOM_PANEL_STORAGE_KEY = 'lanjian-vsc-bottom-panel'
const BOTTOM_HEIGHT_STORAGE_KEY = 'lanjian-vsc-bottom-height'

function readStoredBool(key: string, fallback: boolean): boolean {
  try {
    const raw = localStorage.getItem(key)
    return raw === null ? fallback : raw === 'true'
  } catch {
    return fallback
  }
}

function readStoredNumber(key: string, fallback: number, min: number, max: number): number {
  try {
    const parsed = Number.parseInt(localStorage.getItem(key) ?? '', 10)
    return Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback
  } catch {
    return fallback
  }
}

export function useVscodeShell(workspace: Record<string, any>) {
  const leftSidebarOpen = ref<boolean>(readStoredBool(LEFT_SIDEBAR_STORAGE_KEY, true))
  const bottomPanelOpen = ref<boolean>(readStoredBool(BOTTOM_PANEL_STORAGE_KEY, false))
  const bottomPanelTab = ref<BottomPanelTabId>('review')
  const bottomPanelHeight = ref<number>(readStoredNumber(BOTTOM_HEIGHT_STORAGE_KEY, 232, 140, 520))
  const bottomPanelResizing = ref(false)
  const sidebarActivity = ref<SidebarActivityId>('explorer')
  const globalSearchQuery = ref('')

  const mirrorLayoutPreview = ref<MirrorLayoutMigrationPreviewDto | null>(null)
  const mirrorLayoutResult = ref<MirrorLayoutMigrationResultDto | null>(null)
  const mirrorLayoutLoading = ref(false)
  const mirrorLayoutBusy = ref(false)
  const mirrorLayoutError = ref('')
  const mirrorLayoutDialogOpen = ref(false)
  let mirrorPreviewTicket = 0

  function toggleLeftSidebar(force?: boolean) {
    leftSidebarOpen.value = typeof force === 'boolean' ? force : !leftSidebarOpen.value
    try { localStorage.setItem(LEFT_SIDEBAR_STORAGE_KEY, String(leftSidebarOpen.value)) } catch { /* ignore */ }
  }

  function toggleBottomPanel(force?: boolean) {
    bottomPanelOpen.value = typeof force === 'boolean' ? force : !bottomPanelOpen.value
    try { localStorage.setItem(BOTTOM_PANEL_STORAGE_KEY, String(bottomPanelOpen.value)) } catch { /* ignore */ }
    if (bottomPanelOpen.value && bottomPanelTab.value === 'tasks') {
      void workspace.loadTaskCenter?.()
    }
  }

  function openBottomPanelTab(tab: BottomPanelTabId) {
    bottomPanelTab.value = tab
    if (!bottomPanelOpen.value) toggleBottomPanel(true)
    if (tab === 'tasks') void workspace.loadTaskCenter?.()
  }

  function selectSidebarActivity(activity: SidebarActivityId) {
    if (sidebarActivity.value === activity && leftSidebarOpen.value) {
      toggleLeftSidebar(false)
      return
    }
    sidebarActivity.value = activity
    if (!leftSidebarOpen.value) toggleLeftSidebar(true)
  }

  let cleanupBottomResize: (() => void) | null = null
  function beginBottomPanelResize(event: PointerEvent) {
    event.preventDefault()
    bottomPanelResizing.value = true
    const startY = event.clientY
    const startHeight = bottomPanelHeight.value
    const onMove = (moveEvent: PointerEvent) => {
      const next = Math.min(520, Math.max(140, startHeight + (startY - moveEvent.clientY)))
      bottomPanelHeight.value = Math.round(next)
    }
    const onUp = () => {
      bottomPanelResizing.value = false
      try { localStorage.setItem(BOTTOM_HEIGHT_STORAGE_KEY, String(bottomPanelHeight.value)) } catch { /* ignore */ }
      cleanupBottomResize?.()
      cleanupBottomResize = null
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp, { once: true })
    cleanupBottomResize = () => {
      bottomPanelResizing.value = false
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
  }

  async function refreshMirrorLayoutPreview() {
    const bookPath = workspace.current?.value?.path
    const storageMode = workspace.sqliteStorageStatus?.value?.storageMode
    const api = workspace.desktop?.projects?.previewMirrorLayoutMigration
    if (!bookPath || storageMode !== 'sqlite' || typeof api !== 'function') {
      mirrorLayoutPreview.value = null
      mirrorLayoutError.value = ''
      return
    }
    const ticket = ++mirrorPreviewTicket
    mirrorLayoutLoading.value = true
    mirrorLayoutError.value = ''
    try {
      const preview = await api()
      if (ticket !== mirrorPreviewTicket || workspace.current?.value?.path !== bookPath) return
      mirrorLayoutPreview.value = preview
    } catch (error) {
      if (ticket !== mirrorPreviewTicket || workspace.current?.value?.path !== bookPath) return
      mirrorLayoutPreview.value = null
      mirrorLayoutError.value = error instanceof Error ? error.message : '读取分卷目录迁移预览失败'
    } finally {
      if (ticket === mirrorPreviewTicket) mirrorLayoutLoading.value = false
    }
  }

  async function openMirrorLayoutMigrationDialog() {
    mirrorLayoutResult.value = null
    mirrorLayoutDialogOpen.value = true
    await refreshMirrorLayoutPreview()
  }

  async function confirmMirrorLayoutMigration() {
    const preview = mirrorLayoutPreview.value
    const api = workspace.desktop?.projects?.executeMirrorLayoutMigration
    if (!preview || !preview.canMigrate || mirrorLayoutBusy.value || typeof api !== 'function') return
    mirrorLayoutBusy.value = true
    mirrorLayoutError.value = ''
    try {
      const result = await api(preview.previewDigest)
      mirrorLayoutResult.value = result
      await refreshMirrorLayoutPreview()
      const backupHint = result.backupRelativeDirectory ? `，已备份至 ${result.backupRelativeDirectory}` : ''
      workspace.toast.value = `已完成分卷 .md 目录迁移（重定位 ${result.relocatedCount} 份文档${backupHint}）`
    } catch (error) {
      mirrorLayoutError.value = error instanceof Error ? error.message : '执行分卷目录迁移失败，原目录已回滚保持不变'
    } finally {
      mirrorLayoutBusy.value = false
    }
  }

  watch(
    () => [workspace.current?.value?.path, workspace.sqliteStorageStatus?.value?.storageMode],
    () => {
      mirrorLayoutDialogOpen.value = false
      mirrorLayoutResult.value = null
      void refreshMirrorLayoutPreview()
    },
    { immediate: true }
  )

  const reviewFindingCount = computed(() => {
    const items = workspace.consistencyOverview?.value?.items ?? []
    let count = 0
    for (const item of items) {
      count += Array.isArray(item?.findings) ? item.findings.length : 0
    }
    return count + (Array.isArray(workspace.factBatches?.value) ? workspace.factBatches.value.length : 0)
  })

  function onGlobalKeydown(event: KeyboardEvent) {
    if (!workspace.current?.value) return
    if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey) {
      const key = event.key.toLowerCase()
      if (key === 'b') {
        event.preventDefault()
        toggleLeftSidebar()
      } else if (key === 'j') {
        event.preventDefault()
        toggleBottomPanel()
      }
    }
  }

  onMounted(() => window.addEventListener('keydown', onGlobalKeydown))
  onBeforeUnmount(() => {
    window.removeEventListener('keydown', onGlobalKeydown)
    cleanupBottomResize?.()
  })

  return {
    leftSidebarOpen,
    bottomPanelOpen,
    bottomPanelTab,
    bottomPanelHeight,
    bottomPanelResizing,
    sidebarActivity,
    globalSearchQuery,
    reviewFindingCount,
    toggleLeftSidebar,
    toggleBottomPanel,
    openBottomPanelTab,
    selectSidebarActivity,
    beginBottomPanelResize,
    mirrorLayoutPreview,
    mirrorLayoutResult,
    mirrorLayoutLoading,
    mirrorLayoutBusy,
    mirrorLayoutError,
    mirrorLayoutDialogOpen,
    refreshMirrorLayoutPreview,
    openMirrorLayoutMigrationDialog,
    confirmMirrorLayoutMigration
  }
}
