<script setup lang="ts">
import { computed, defineAsyncComponent, ref } from 'vue'
import AsyncPaneFallback from '../../ui/AsyncPaneFallback.vue'
import WorkbenchIcon from '../../ui/WorkbenchIcon.vue'
import ExplorerContextMenu, { type ExplorerContextMenuItem } from './ExplorerContextMenu.vue'
import WorkbenchReferenceSplitPane from './WorkbenchReferenceSplitPane.vue'
import { useWorkspace } from '../workspace-context'
import type { UnifiedMdDocKey } from '../composables/use-unified-markdown-documents'

const DeskWorkspace = defineAsyncComponent(() => import('../../features/manuscript/components/DeskWorkspace.vue'))
const OutlineWorkspace = defineAsyncComponent(() => import('../../features/planning/components/OutlineWorkspace.vue'))
const PlannedChapterEditor = defineAsyncComponent(() => import('../../features/planning/components/PlannedChapterEditor.vue'))
const UnifiedMarkdownDocEditor = defineAsyncComponent(
  () => import('../../features/worldbuilding/components/UnifiedMarkdownDocEditor.vue')
)
const DefinitionWorkbench = defineAsyncComponent(() => import('../../features/worldbuilding/components/DefinitionWorkbench.vue'))

const workspace = useWorkspace()
const {
  desktop,
  current,
  projects,
  active,
  tabs,
  activeTab,
  activeTabUri,
  splitTab,
  activateTab,
  closeTab,
  closeOtherTabs,
  closeTabsToRight,
  closeAllTabs,
  openAiChatTab,
  dockAiChatToSidebar,
  splitEditorRight,
  notifications,
  openBottomPanelTab,
  recheckSavedManuscript,
  selectedId,
  chapterTitle,
  busy,
  outlineMode,
  outlineInspectorOpen,
  outlineAutosaveError,
  plannedChapter,
  plannedChapterTitle,
  plannedChapterContent,
  plannedChapterDirty,
  plannedChapterBusy,
  plannedChapterStarting,
  plannedChapterError,
  plannedChapterComposing,
  assistantPresented,
  editorFocusMode,
  toggleGuidance,
  openOutlineHistory,
  saveCurrentOutlineImmediately,
  startPlannedChapter,
  reloadPlannedChapter,
  newChapter,
  planningDraft,
  outlineFullCatalog,
  approvedEvents,
  outlinePlanning,
  chapters,
  openExplorerProseChapter,
  openExplorerChapterOutline,
  importProject,
  inspirationOpen,
  closeInspiration,
  openLibraryModels,
  settingsSection,
  mirrorLayoutPreview,
  openMirrorLayoutMigrationDialog,
  askAiForActiveDocument,
  workspaceDirectoryHydrated,
  workspaceOpening,
  openExplorerTotalOutline,
  openExplorerSettingMarkdown,
  openQuickChapterSearch,
  openCommandPalette,
  toggleLeftSidebar,
  // 模板字符串 ref 必须在当前组件 setup 中同名解构
  outlineEditor
} = workspace

const isBookOpening = computed(() =>
  workspaceDirectoryHydrated ? !workspaceDirectoryHydrated.value : Boolean(workspaceOpening?.value)
)

const unifiedDocRef = ref<{ openWebSearchDialog?: () => void } | null>(null)
const chroniclePopoverOpen = ref(false)
const tabCtxMenu = ref<{ open: boolean; x: number; y: number; items: ExplorerContextMenuItem[] }>({
  open: false,
  x: 0,
  y: 0,
  items: []
})

function onTabAuxClick(event: MouseEvent, tab: any) {
  if (event.button === 1 && tab?.closable) {
    event.preventDefault()
    void closeTab(tab.uri)
  }
}

function openTabContextMenu(event: MouseEvent, tab: any) {
  const idx = (tabs.value ?? []).findIndex((item: any) => item.uri === tab.uri)
  const hasOthers = (tabs.value ?? []).some((item: any) => item.uri !== tab.uri && item.closable)
  const hasRight = idx >= 0 && (tabs.value ?? []).slice(idx + 1).some((item: any) => item.closable)
  const relPath = String(tab.relativePath || '')
  const absPath = current.value?.path && relPath ? `${current.value.path}\\${relPath.replace(/\//g, '\\')}` : ''

  tabCtxMenu.value = {
    open: true,
    x: event.clientX,
    y: event.clientY,
    items: [
      { id: 'close', label: '关闭', shortcut: 'Ctrl+W / 中键', disabled: !tab.closable, action: () => closeTab(tab.uri) },
      { id: 'close-others', label: '关闭其他', disabled: !hasOthers, action: () => closeOtherTabs?.(tab.uri) },
      { id: 'close-right', label: '关闭右侧标签', disabled: !hasRight, action: () => closeTabsToRight?.(tab.uri) },
      { id: 'close-all', label: '全部关闭', disabled: !tabs.value.length, action: () => closeAllTabs?.() },
      { id: 'sep-1', separator: true },
      { id: 'split', label: '向右分栏打开', icon: 'split-right', action: () => splitEditorRight(tab) },
      {
        id: 'reveal',
        label: '在文件资源管理器中显示',
        shortcut: 'Shift+Alt+R',
        icon: 'folder-open',
        disabled: !desktop?.projects?.revealPath,
        action: async () => {
          await desktop?.projects?.revealPath?.(relPath.includes(' / ') ? undefined : relPath)
        }
      },
      { id: 'sep-2', separator: true },
      {
        id: 'copy-path',
        label: '复制路径',
        shortcut: 'Ctrl+Shift+C',
        disabled: !absPath,
        action: async () => {
          await navigator.clipboard?.writeText(absPath)
          notifications?.info?.('已复制绝对路径')
        }
      },
      {
        id: 'copy-rel',
        label: '复制相对路径',
        disabled: !relPath,
        action: async () => {
          await navigator.clipboard?.writeText(relPath)
          notifications?.info?.('已复制相对路径')
        }
      }
    ]
  }
}

const isMarkdownOrConfigTab = computed(() => {
  const k = activeTab.value?.kind
  return Boolean(
    k &&
      [
        'total-outline-md',
        'volume-outline-md',
        'chapter-outline-md',
        'manuscript-prose-md',
        'setting-md',
        'material-md'
      ].includes(k)
  )
})

const activeUnifiedDocKey = computed<'world' | UnifiedMdDocKey | null>(() => {
  const tab = activeTab.value
  if (!tab) return null
  if (tab.kind === 'setting-md') {
    const leaf = tab.payload?.leafId
    if (leaf === 'world') return 'world'
    if (leaf === 'characters-foundation') return 'characters'
    if (leaf === 'realms') return 'realms'
    if (leaf === 'system-template') return 'system'
    if (leaf === 'foreshadow-relations') return 'foreshadows'
    return null
  }
  if (tab.kind === 'material-md') {
    const leaf = tab.payload?.leafId
    if (leaf === 'manual-sources') return 'manual-sources'
    if (leaf === 'web-research') return 'web-research'
    return 'ideas'
  }
  return null
})

/** 当前章纲 .md 关联的四要素纪事计划（仅在非空时于顶栏显示极简浮层入口，平时 0px 零干扰）。 */
const currentChapterChroniclePlans = computed(() => {
  if (activeTab.value?.kind !== 'chapter-outline-md') return []
  const targetId = outlineMode.value === 'plannedChapter' ? plannedChapter.value?.chapterId : selectedId.value
  if (!targetId) return []
  const catalogItem = (outlineFullCatalog.value ?? []).find((item: any) => item.id === targetId)
  const chapterNo = catalogItem?.position ?? targetId

  const fromDraft: Array<{ time: string; characters: string; location: string; event: string; result?: string }> = []
  for (const vol of planningDraft.value?.chapterDetails ?? []) {
    for (const ch of vol.chapters ?? []) {
      if (ch.chapter === chapterNo || ch.chapter === targetId) {
        for (const ev of ch.plannedEvents ?? []) {
          fromDraft.push({
            time: ev.time || '本章阶段',
            characters: Array.isArray(ev.characters) ? ev.characters.join('、') : String(ev.characters || '核心人物'),
            location: ev.location || '本章场景',
            event: ev.event || '',
            result: ev.result || ''
          })
        }
      }
    }
  }
  if (fromDraft.length) return fromDraft

  const placedIds = new Set(
    (outlinePlanning.value?.eventChapterPlacements ?? [])
      .filter((p: any) => p.chapterId === targetId)
      .map((p: any) => p.eventId)
  )
  return (approvedEvents.value ?? [])
    .filter((ev: any) => placedIds.has(ev.id))
    .map((ev: any) => ({
      time: ev.time || '本章阶段',
      characters: Array.isArray(ev.characters) ? ev.characters.join('、') : String(ev.characters || ''),
      location: ev.location || '',
      event: ev.event || '',
      result: ev.result || ''
    }))
})

async function jumpOrStartCorrespondingProse(inSplit = false) {
  if (outlineMode.value === 'plannedChapter' && plannedChapter.value) {
    if (String(plannedChapterTitle.value || '').trim() && String(plannedChapterContent.value || '').trim()) {
      await startPlannedChapter()
      return
    }
    await newChapter?.()
    return
  }
  const ch = (chapters.value ?? []).find((item: any) => item.id === selectedId.value)
  if (ch) {
    await openExplorerProseChapter(ch, inSplit)
  } else {
    await newChapter?.()
  }
}

async function jumpToCorrespondingChapterOutline(inSplit = false) {
  const id = selectedId.value
  if (!id) return
  const catalogItem = (outlineFullCatalog.value ?? []).find((item: any) => item.id === id)
  await openExplorerChapterOutline(
    {
      id,
      position: catalogItem?.position,
      title: chapterTitle.value || catalogItem?.title || '章纲',
      volume: activeTab.value?.payload?.volume ?? catalogItem?.volume ?? null,
      hasBody: true
    },
    inSplit
  )
}

async function runOnDemandProseCheck() {
  openBottomPanelTab('review')
  if (selectedId.value && !busy.value) {
    await recheckSavedManuscript()
  }
}
</script>

<template>
  <div v-if="current" class="vsc-editor-region" data-testid="vsc-editor-region">
    <!-- Primary Writable Editor Group -->
    <section class="vsc-editor-group vsc-primary-editor-group" aria-label="主编辑区">
      <!-- VS Code Multi-Tab Strip (hidden cleanly when all tabs are closed, matching VS Code) -->
      <header v-if="tabs.length > 0" class="vsc-tabstrip" role="tablist" aria-label="已打开的文档标签">
        <div class="vsc-tabs-scroll">
          <div
            v-for="tab in tabs"
            :key="tab.uri"
            role="tab"
            class="vsc-tab"
            :class="{ active: tab.uri === activeTabUri }"
            :aria-selected="tab.uri === activeTabUri"
            :data-testid="`workbench-tab-${tab.kind}`"
            @click="activateTab(tab)"
            @auxclick="onTabAuxClick($event, tab)"
            @contextmenu.prevent="openTabContextMenu($event, tab)"
          >
            <WorkbenchIcon :name="tab.icon" :size="13" />
            <span class="vsc-tab-label" :title="tab.relativePath">{{ tab.label }}</span>
            <button
              v-if="tab.closable"
              type="button"
              class="vsc-tab-close"
              :aria-label="`关闭标签 ${tab.label}`"
              @click.stop="closeTab(tab.uri)"
            >
              <WorkbenchIcon name="close" :size="12" />
            </button>
          </div>
        </div>

        <div class="vsc-tabstrip-actions">
          <!-- Optional On-Demand Chronicle Pill (0px when empty!) -->
          <div
            v-if="activeTab?.kind === 'chapter-outline-md' && currentChapterChroniclePlans.length > 0"
            class="vsc-chronicle-popover-wrap"
          >
            <button
              type="button"
              class="vsc-inline-btn"
              data-testid="chapter-chronicle-pill"
              :aria-expanded="chroniclePopoverOpen"
              @click="chroniclePopoverOpen = !chroniclePopoverOpen"
            >
              <WorkbenchIcon name="chronicle" :size="13" />
              <span>纪事 ({{ currentChapterChroniclePlans.length }})</span>
            </button>
            <section
              v-if="chroniclePopoverOpen"
              class="vsc-chronicle-floating-card"
              data-testid="chapter-chronicle-popover"
            >
              <header>
                <b>本章纪事计划</b>
                <button type="button" class="vsc-icon-btn" aria-label="关闭纪事浮层" @click="chroniclePopoverOpen = false">
                  <WorkbenchIcon name="close" :size="12" />
                </button>
              </header>
              <article v-for="(plan, idx) in currentChapterChroniclePlans" :key="idx" class="vsc-chronicle-mini-item">
                <small>{{ plan.time }} · {{ plan.location }} · {{ plan.characters }}</small>
                <p>{{ plan.event }}</p>
              </article>
            </section>
          </div>

          <!-- 1-Click Chapter Outline <-> Prose Pairing -->
          <button
            v-if="activeTab?.kind === 'chapter-outline-md'"
            type="button"
            class="vsc-inline-btn"
            data-testid="chapter-outline-open-prose"
            title="打开或创建对应章节正文（按住 Ctrl 点击或点右侧分栏可并排对照）"
            @click="$event.ctrlKey ? jumpOrStartCorrespondingProse(true) : jumpOrStartCorrespondingProse(false)"
          >
            <WorkbenchIcon name="file-md" :size="13" />
            <span>打开正文</span>
          </button>

          <button
            v-if="activeTab?.kind === 'manuscript-prose-md' && selectedId"
            type="button"
            class="vsc-inline-btn"
            data-testid="prose-open-chapter-outline"
            title="打开本章章纲（按住 Ctrl 点击可在右侧分栏对照）"
            @click="$event.ctrlKey ? jumpToCorrespondingChapterOutline(true) : jumpToCorrespondingChapterOutline(false)"
          >
            <WorkbenchIcon name="file-code" :size="13" />
            <span>打开章纲</span>
          </button>

          <button
            v-if="activeTab?.kind === 'manuscript-prose-md' && selectedId"
            type="button"
            class="vsc-inline-btn"
            data-testid="toolbar-check-prose"
            title="按需检查本章正文（结合章纲、设定与已写前文给出核对意见）"
            :disabled="busy"
            @click="runOnDemandProseCheck"
          >
            <WorkbenchIcon name="review" :size="13" />
            <span>检查正文</span>
          </button>

          <!-- Web Research Quick Trigger for 联网采风.md -->
          <button
            v-if="activeUnifiedDocKey === 'web-research'"
            type="button"
            class="vsc-inline-btn"
            data-testid="toolbar-web-research"
            title="联网检索考据资料并追加至当前文档"
            @click="unifiedDocRef?.openWebSearchDialog?.()"
          >
            <WorkbenchIcon name="globe" :size="13" />
            <span>联网检索</span>
          </button>

          <!-- Unified Context-Aware AI Trigger across ALL .md documents (wakes independent AI window) -->
          <button
            v-if="isMarkdownOrConfigTab"
            type="button"
            class="vsc-inline-btn"
            data-testid="toolbar-ai-assist"
            title="在独立 AI 助手窗口中针对当前文档发起起草或改写"
            @click="askAiForActiveDocument()"
          >
            <WorkbenchIcon name="wand" :size="13" />
            <span>AI 辅助</span>
          </button>

          <button
            v-if="activeTab"
            type="button"
            class="vsc-icon-btn"
            :class="{ active: Boolean(splitTab) }"
            title="向右分栏对照 (Split Editor Right)"
            aria-label="向右分栏对照"
            data-testid="split-editor-right"
            @click="splitEditorRight(activeTab)"
          >
            <WorkbenchIcon name="split-right" :size="15" />
          </button>
        </div>
      </header>

      <!-- Unified Pure Document-Only Canvas (Settings, AI, Plugins & Knowledge Vault never mix here!) -->
      <div class="vsc-editor-canvas">
        <!-- 1. Chapter Outline .md (章纲/第XX卷/第YY章.md) -->
        <div
          v-if="activeTab?.kind === 'chapter-outline-md'"
          class="workbench-host-surface vsc-chapter-outline-loader"
          data-testid="chapter-outline-md-loader"
        >
          <div v-if="outlineMode === 'plannedChapter' && plannedChapter" class="vsc-chapter-outline-editor-body">
            <PlannedChapterEditor
              ref="outlineEditor"
              :assistant-open="assistantPresented"
              :work-item-id="current.id"
              :document="plannedChapter"
              :external-history="true"
              v-model:title="plannedChapterTitle"
              v-model:content="plannedChapterContent"
              :dirty="plannedChapterDirty"
              :busy="plannedChapterBusy"
              :starting="plannedChapterStarting"
              :error="plannedChapterError || outlineAutosaveError"
              :recovery="null"
              :recovery-error="''"
              @focus-mode="editorFocusMode = $event"
              @assistant-toggle="assistantPresented = !assistantPresented"
              @guidance="toggleGuidance"
              @history="openOutlineHistory"
              @save="saveCurrentOutlineImmediately"
              @start="startPlannedChapter"
              @reload="reloadPlannedChapter"
              @composing="plannedChapterComposing = $event"
            />
          </div>
          <div
            v-else
            class="planning-document-workspace vsc-chapter-outline-editor-body"
            :class="{ 'inspector-open': outlineInspectorOpen }"
          >
            <OutlineWorkspace />
          </div>
        </div>

        <!-- 5. Total Outline .md & Volume Outline .md -->
        <div
          v-else-if="activeTab?.kind === 'total-outline-md' || activeTab?.kind === 'volume-outline-md'"
          class="workbench-host-surface planning-document-workspace"
          :class="{ 'inspector-open': outlineInspectorOpen }"
          :data-testid="activeTab?.kind === 'total-outline-md' ? 'total-outline-md-loader' : 'volume-outline-md-loader'"
        >
          <OutlineWorkspace />
        </div>

        <!-- 6. Manuscript Prose .md -->
        <div
          v-else-if="activeTab?.kind === 'manuscript-prose-md'"
          class="workbench-host-surface"
          data-testid="manuscript-prose-md-loader"
        >
          <DeskWorkspace />
        </div>

        <!-- 7. Unified Pure Markdown Editor for 设定/*.md & 素材/*.md -->
        <div
          v-else-if="activeUnifiedDocKey"
          class="workbench-host-surface"
          :data-testid="activeTab?.kind === 'material-md' ? 'material-source-md-loader' : 'foundation-setting-md-loader'"
        >
          <UnifiedMarkdownDocEditor ref="unifiedDocRef" :doc-key="activeUnifiedDocKey" />
        </div>

        <!-- 8. Book Basic Specification Config (设定/作品定义) -->
        <div
          v-else-if="activeTab?.kind === 'setting-md'"
          class="workbench-host-surface"
          data-testid="foundation-setting-md-loader"
        >
          <DefinitionWorkbench v-if="['profile', 'preparation'].includes(active)" @import-project="importProject" />
        </div>

        <!-- 9. Quiet Book-Opening Frame (before first synchronous hydration completes) -->
        <div
          v-else-if="isBookOpening"
          class="vsc-editor-empty-state"
          data-testid="vsc-editor-opening-state"
          aria-busy="true"
        >
          <div class="vsc-editor-empty-card">
            <WorkbenchIcon name="loader" :size="20" />
            <p>正在载入《{{ current.title }}》…</p>
          </div>
        </div>

        <!-- 11. VS Code Empty Editor Group Watermark (when all tabs are closed via × or Ctrl+W) -->
        <div
          v-else
          class="vsc-editor-empty-state vsc-editor-watermark"
          data-testid="vsc-empty-editor-watermark"
        >
          <div class="vsc-watermark-inner">
            <div class="vsc-watermark-title">{{ current.title }}</div>
            <dl class="vsc-watermark-shortcuts">
              <div>
                <dt>快速打开文档与章节</dt>
                <dd><kbd>Ctrl</kbd><span>+</span><kbd>P</kbd></dd>
              </div>
              <div>
                <dt>显示所有命令</dt>
                <dd><kbd>Ctrl</kbd><span>+</span><kbd>Shift</kbd><span>+</span><kbd>P</kbd></dd>
              </div>
              <div>
                <dt>切换左侧资源管理器</dt>
                <dd><kbd>Ctrl</kbd><span>+</span><kbd>B</kbd></dd>
              </div>
              <div>
                <dt>打开工作台设置</dt>
                <dd><kbd>Ctrl</kbd><span>+</span><kbd>,</kbd></dd>
              </div>
            </dl>
            <div class="vsc-watermark-quick-links">
              <button type="button" class="vsc-inline-btn" @click="openQuickChapterSearch?.()">
                <WorkbenchIcon name="search" :size="13" />
                <span>打开文件…</span>
              </button>
              <button type="button" class="vsc-inline-btn" @click="openExplorerTotalOutline?.(false)">
                <WorkbenchIcon name="file-md" :size="13" />
                <span>总纲.md</span>
              </button>
              <button type="button" class="vsc-inline-btn" @click="openExplorerSettingMarkdown?.('profile', false)">
                <WorkbenchIcon name="settings" :size="13" />
                <span>作品定义</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- Optional Right Split Reference Editor Group -->
    <WorkbenchReferenceSplitPane />

    <ExplorerContextMenu
      :open="tabCtxMenu.open"
      :x="tabCtxMenu.x"
      :y="tabCtxMenu.y"
      :items="tabCtxMenu.items"
      test-id="tabstrip-context-menu"
      @close="tabCtxMenu.open = false"
    />
  </div>
</template>

<style scoped>
.vsc-chapter-outline-loader {
  display: flex;
  flex-direction: column;
  min-height: 0;
}

.vsc-chapter-outline-editor-body {
  flex: 1 1 auto;
  min-height: 0;
}

.vsc-chronicle-popover-wrap {
  position: relative;
}

.vsc-chronicle-floating-card {
  position: absolute;
  top: calc(100% + 6px);
  right: 0;
  z-index: 120;
  width: 340px;
  max-height: 360px;
  overflow-y: auto;
  padding: 10px 12px;
  border: 1px solid var(--vsc-border-strong);
  border-radius: var(--vsc-radius-md);
  background: var(--vsc-bg-editor);
  box-shadow: var(--vsc-shadow-popover);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.vsc-chronicle-floating-card > header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 12.5px;
  color: var(--vsc-fg);
}

.vsc-chronicle-mini-item {
  padding: 7px 9px;
  border: 1px solid var(--vsc-border);
  border-radius: var(--vsc-radius-sm);
  background: var(--vsc-bg-sidebar);
  font-size: 12px;
}

.vsc-chronicle-mini-item small {
  display: block;
  margin-bottom: 3px;
  color: var(--vsc-fg-muted);
  font-size: 11px;
}

.vsc-chronicle-mini-item p {
  margin: 0;
  color: var(--vsc-fg);
  line-height: 1.5;
}

.vsc-settings-migration-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin: 14px 20px 0;
  padding: 12px 16px;
  border: 1px solid var(--vsc-border);
  border-radius: var(--vsc-radius-md);
  background: var(--vsc-bg-sidebar);
}

.vsc-settings-migration-card b {
  display: block;
  font-size: 13px;
  margin-bottom: 3px;
}

.vsc-settings-migration-card small {
  color: var(--vsc-fg-muted);
  font-size: 12px;
}
</style>
