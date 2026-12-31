<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import WorkbenchIcon from '../../../ui/WorkbenchIcon.vue'
import UiAlert from '../../../ui/feedback/UiAlert.vue'
import { searchQuickChapters, type QuickChapter } from '../services/quick-chapter-search'

export interface QuickDocumentEntry {
  key: string
  label: string
  relativePath: string
  badge: string
  icon: string
  chapterId?: number
  open: (inSplit?: boolean) => Promise<void> | void
  canSplit?: boolean
}

export interface QuickCommandEntry {
  id: string
  category: string
  title: string
  shortcut?: string
  keywords?: string[]
  run: () => Promise<void> | void
}

const props = withDefaults(
  defineProps<{
    chapters: QuickChapter[]
    selectedId: number | null
    openChapter: (id: number) => Promise<boolean>
    documents?: QuickDocumentEntry[]
    commands?: QuickCommandEntry[]
  }>(),
  {
    documents: () => [],
    commands: () => []
  }
)

const dialog = ref<HTMLDialogElement | null>(null)
const dialogOpen = ref(false)
const input = ref<HTMLInputElement | null>(null)
const query = ref('')
const index = ref(0)
const pending = ref(false)
const error = ref('')
const visibleCount = ref(48)
let restoreFocus: HTMLElement | null = null

const isCommandMode = computed(() => query.value.trimStart().startsWith('>'))

const filteredCommands = computed<QuickCommandEntry[]>(() => {
  if (!dialogOpen.value || !isCommandMode.value) return []
  const q = query.value.trimStart().replace(/^>\s*/, '').trim().toLocaleLowerCase('zh-CN')
  if (!q) return props.commands
  return props.commands.filter(cmd => {
    const hay = `${cmd.category} ${cmd.title} ${(cmd.keywords ?? []).join(' ')} ${cmd.id}`.toLocaleLowerCase('zh-CN')
    return hay.includes(q)
  })
})

const chapterResults = computed(() => (dialogOpen.value ? searchQuickChapters(props.chapters, query.value) : []))

const filteredDocuments = computed<QuickDocumentEntry[]>(() => {
  if (!dialogOpen.value || isCommandMode.value) return []
  const q = query.value.trim().toLocaleLowerCase('zh-CN')
  const matchedChapterIds = new Set(chapterResults.value.map(ch => ch.id))

  if (!props.documents.length) {
    return chapterResults.value.map(ch => ({
      key: `chapter-${ch.id}`,
      label: `第 ${ch.position} 章 · ${ch.title || '未命名'}`,
      relativePath: `正文/第${String(ch.position).padStart(2, '0')}章-${ch.title || '未命名'}.md`,
      badge: ch.id === props.selectedId ? '当前章节' : `${ch.wordCount.toLocaleString()} 字`,
      icon: 'file-md',
      chapterId: ch.id,
      canSplit: false,
      open: async () => {
        await chooseChapter(ch.id)
      }
    }))
  }

  if (!q) return props.documents
  return props.documents.filter(doc => {
    if (doc.chapterId && matchedChapterIds.has(doc.chapterId)) return true
    const hay = `${doc.label} ${doc.relativePath} ${doc.badge}`.toLocaleLowerCase('zh-CN')
    return hay.includes(q)
  })
})

const activeListLength = computed(() =>
  isCommandMode.value ? filteredCommands.value.length : filteredDocuments.value.length
)

const visibleDocuments = computed(() => filteredDocuments.value.slice(0, visibleCount.value))
const visibleCommands = computed(() => filteredCommands.value.slice(0, visibleCount.value))

watch(query, () => {
  index.value = 0
  visibleCount.value = 48
  error.value = ''
})

watch(activeListLength, len => {
  index.value = Math.min(index.value, Math.max(0, len - 1))
})

async function open(initialQuery = '') {
  dialogOpen.value = true
  if (!dialog.value?.open) {
    restoreFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    dialog.value?.showModal()
  }
  query.value = initialQuery
  index.value = 0
  visibleCount.value = 48
  error.value = ''
  await nextTick()
  if (dialog.value?.open && input.value) {
    input.value.focus()
    const pos = query.value.length
    input.value.setSelectionRange(pos, pos)
  }
}

async function openCommands() {
  await open('> ')
}

function switchMode(commandMode: boolean) {
  if (commandMode && !isCommandMode.value) {
    query.value = `> ${query.value.trim()}`
  } else if (!commandMode && isCommandMode.value) {
    query.value = query.value.trimStart().replace(/^>\s*/, '')
  }
  void nextTick(() => input.value?.focus())
}

function close() {
  if (pending.value) return
  dialog.value?.close()
}

function restore() {
  if (dialog.value?.open) return
  dialogOpen.value = false
  if (
    restoreFocus?.isConnected &&
    !restoreFocus.closest('[inert]') &&
    (document.activeElement === document.body || dialog.value?.contains(document.activeElement))
  ) {
    restoreFocus.focus({ preventScroll: true })
  }
  restoreFocus = null
}

async function chooseChapter(id: number): Promise<boolean> {
  if (pending.value) return false
  pending.value = true
  error.value = ''
  try {
    if (!(await props.openChapter(id))) {
      error.value = '未能切换。请先处理当前稿件的保存提示，再重试。'
      return false
    }
    restoreFocus = null
    dialog.value?.close()
    await nextTick()
    document.querySelector<HTMLElement>('[data-testid="manuscript-input"]')?.focus({ preventScroll: true })
    return true
  } catch {
    error.value = '章节未能打开，当前稿件仍保留。请关闭此窗口查看提示，或重新尝试。'
    return false
  } finally {
    pending.value = false
  }
}

async function chooseDocument(doc: QuickDocumentEntry, inSplit = false) {
  if (pending.value) return
  if (doc.chapterId && !inSplit) {
    await chooseChapter(doc.chapterId)
    return
  }
  pending.value = true
  error.value = ''
  try {
    await doc.open(inSplit)
    restoreFocus = null
    dialog.value?.close()
  } catch (err) {
    error.value = err instanceof Error ? err.message : '文档未能打开，请稍后重试。'
  } finally {
    pending.value = false
  }
}

async function chooseCommand(cmd: QuickCommandEntry) {
  if (pending.value) return
  pending.value = true
  error.value = ''
  try {
    restoreFocus = null
    dialog.value?.close()
    await cmd.run()
  } catch (err) {
    error.value = err instanceof Error ? err.message : '命令执行失败。'
  } finally {
    pending.value = false
  }
}

async function onKey(event: KeyboardEvent) {
  if (event.isComposing || pending.value) return
  if (event.key === 'Enter') {
    event.preventDefault()
    if (isCommandMode.value) {
      const cmd = filteredCommands.value[index.value]
      if (cmd) await chooseCommand(cmd)
    } else {
      const doc = filteredDocuments.value[index.value]
      if (doc) await chooseDocument(doc, Boolean((event.ctrlKey || event.metaKey) && doc.canSplit))
    }
  } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault()
    const total = activeListLength.value
    if (!total) return
    index.value = Math.max(0, Math.min(total - 1, index.value + (event.key === 'ArrowDown' ? 1 : -1)))
    visibleCount.value = Math.max(visibleCount.value, index.value + 1)
    await nextTick()
    dialog.value?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  }
}

defineExpose({ open, openCommands, close })
</script>

<template>
  <dialog
    ref="dialog"
    class="vsc-command-palette quick-chapter-open"
    data-testid="quick-chapter-open"
    aria-labelledby="quick-chapter-title"
    @cancel.prevent="close"
    @close="restore"
    @click.self="close"
  >
    <div class="vsc-palette-shell">
      <header class="vsc-palette-header">
        <span id="quick-chapter-title" class="visually-hidden">
          {{ isCommandMode ? '工作台全局命令面板' : '快速打开文档与章节' }}
        </span>
        <div class="vsc-palette-modes" role="tablist" aria-label="命令中心模式">
          <button
            type="button"
            role="tab"
            class="vsc-palette-mode-pill"
            :class="{ active: !isCommandMode }"
            :aria-selected="!isCommandMode"
            data-testid="palette-mode-files"
            @click="switchMode(false)"
          >
            <WorkbenchIcon name="file-md" :size="12" />
            <span>文档与章节</span>
            <kbd>Ctrl+P</kbd>
          </button>
          <button
            type="button"
            role="tab"
            class="vsc-palette-mode-pill"
            :class="{ active: isCommandMode }"
            :aria-selected="isCommandMode"
            data-testid="palette-mode-commands"
            @click="switchMode(true)"
          >
            <WorkbenchIcon name="command" :size="12" />
            <span>全局命令</span>
            <kbd>&gt;</kbd>
          </button>
        </div>
        <button
          type="button"
          class="vsc-icon-btn"
          aria-label="关闭快速打开"
          :disabled="pending"
          @click="close"
        >
          <WorkbenchIcon name="close" :size="14" />
        </button>
      </header>

      <div class="vsc-palette-input-row">
        <WorkbenchIcon :name="isCommandMode ? 'command' : 'search'" :size="14" />
        <input
          id="quick-chapter-query"
          ref="input"
          v-model="query"
          v-assist-field="{
            id: 'QuickChapterOpen.query',
            read: () => query,
            write: value => {
              query = String(value)
            }
          }"
          data-testid="quick-chapter-query"
          role="combobox"
          aria-autocomplete="list"
          aria-controls="quick-chapter-results"
          aria-expanded="true"
          :disabled="pending"
          autocomplete="off"
          :placeholder="
            isCommandMode
              ? '输入 > 搜索并执行工作台命令（如：深色、分栏、通知中心、检查正文）…'
              : '搜索全书 .md 文档、章名或章号（输入 > 切换全局命令）…'
          "
          @keydown="onKey"
        />
      </div>

      <UiAlert v-if="error" tone="danger" density="compact" :description="error" class="vsc-palette-error" />

      <!-- Mode A: Global Workbench Commands (`>`) -->
      <div
        v-if="isCommandMode"
        id="quick-chapter-results"
        class="vsc-palette-results"
        role="listbox"
        aria-label="全局命令列表"
        data-testid="palette-command-results"
      >
        <button
          v-for="(cmd, cmdIndex) in visibleCommands"
          :key="cmd.id"
          type="button"
          role="option"
          class="vsc-palette-row"
          :aria-selected="cmdIndex === index"
          :data-testid="`palette-cmd-${cmd.id}`"
          :disabled="pending"
          @pointermove="index = cmdIndex"
          @click="chooseCommand(cmd)"
        >
          <WorkbenchIcon name="command" :size="13" />
          <span class="vsc-palette-row-main">
            <small class="vsc-palette-cat">{{ cmd.category }}:</small>
            <b>{{ cmd.title }}</b>
          </span>
          <kbd v-if="cmd.shortcut" class="vsc-palette-kbd">{{ cmd.shortcut }}</kbd>
        </button>
        <p v-if="!filteredCommands.length" class="vsc-palette-empty">没有匹配的工作台命令。</p>
      </div>

      <!-- Mode B: Cross-Folder .md Documents & Chapters (`Ctrl+P`) -->
      <div
        v-else
        id="quick-chapter-results"
        class="vsc-palette-results"
        role="listbox"
        aria-label="文档与章节搜索结果"
      >
        <div
          v-for="(doc, docIndex) in visibleDocuments"
          :id="doc.chapterId ? `quick-chapter-${doc.chapterId}` : `quick-doc-${doc.key}`"
          :key="doc.key"
          role="option"
          class="vsc-palette-row-wrap"
          :aria-selected="docIndex === index"
          @pointermove="index = docIndex"
        >
          <button
            type="button"
            class="vsc-palette-row"
            :disabled="pending"
            :title="doc.relativePath"
            @click="chooseDocument(doc, false)"
          >
            <WorkbenchIcon :name="doc.icon" :size="13" />
            <span class="vsc-palette-row-main">
              <b>{{ doc.label }}</b>
              <small class="vsc-palette-path">{{ doc.relativePath }}</small>
            </span>
            <small class="vsc-palette-badge">{{ doc.badge }}</small>
          </button>
          <button
            v-if="doc.canSplit"
            type="button"
            class="vsc-icon-btn vsc-palette-split"
            title="向右分栏对照打开 (Ctrl+Enter)"
            aria-label="向右分栏打开"
            @click.stop="chooseDocument(doc, true)"
          >
            <WorkbenchIcon name="split-right" :size="13" />
          </button>
        </div>

        <p v-if="!filteredDocuments.length" class="vsc-palette-empty">
          没有匹配的 `.md` 文档或章节；输入 <code>&gt;</code> 可搜索全局命令。
        </p>
        <button
          v-if="visibleDocuments.length < filteredDocuments.length"
          type="button"
          class="vsc-inline-btn vsc-palette-more"
          :disabled="pending"
          @click="visibleCount += 48"
        >
          显示更多 ({{ filteredDocuments.length - visibleDocuments.length }})
        </button>
      </div>

      <footer class="vsc-palette-footer">
        <span>↑↓ 选择 · Enter 执行 / 打开 · Ctrl+Enter 向右分栏 · 输入 &gt; 切换命令 · Esc 关闭</span>
      </footer>
    </div>
  </dialog>
</template>

<style scoped>
.vsc-command-palette {
  position: fixed;
  inset: 40px 0 auto 0;
  margin: 0 auto;
  padding: 0;
  width: min(600px, calc(100vw - 28px));
  max-height: min(520px, calc(100vh - 80px));
  border: 1px solid var(--vsc-border-strong, var(--line-strong));
  border-radius: var(--vsc-radius-md, 8px);
  background: var(--vsc-bg-editor, var(--surface-raised));
  color: var(--vsc-fg, var(--ink));
  box-shadow: 0 18px 48px color-mix(in srgb, var(--ink, #000000) 28%, transparent);
  overflow: hidden;
  z-index: 1150;
}

.vsc-command-palette::backdrop {
  background: color-mix(in srgb, var(--ink, #000000) 22%, transparent);
}

.vsc-palette-shell {
  display: flex;
  flex-direction: column;
  max-height: min(518px, calc(100vh - 82px));
}

.vsc-palette-header {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 8px 6px 10px;
  border-bottom: 1px solid var(--vsc-border, var(--line));
  background: var(--vsc-bg-sidebar, var(--surface));
}

.vsc-palette-modes {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.vsc-palette-mode-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 24px;
  padding: 0 8px;
  border: 1px solid transparent;
  border-radius: 4px;
  background: transparent;
  color: var(--vsc-fg-muted, var(--muted));
  font: 500 11.5px/1 var(--sans);
  cursor: pointer;
}

.vsc-palette-mode-pill:hover {
  background: var(--vsc-hover);
  color: var(--vsc-fg, var(--ink));
}

.vsc-palette-mode-pill.active {
  border-color: color-mix(in srgb, var(--vsc-accent, var(--jade)) 32%, var(--vsc-border));
  background: var(--vsc-accent-soft, var(--jade-wash));
  color: var(--vsc-accent, var(--jade));
  font-weight: 600;
}

.vsc-palette-mode-pill kbd,
.vsc-palette-kbd {
  padding: 1px 5px;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: 3px;
  background: var(--vsc-bg-editor, var(--surface-raised));
  color: var(--vsc-fg-muted, var(--muted));
  font: 500 10px/1.2 var(--mono, monospace);
}

.vsc-palette-input-row {
  flex: none;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border-bottom: 1px solid var(--vsc-border, var(--line));
  color: var(--vsc-fg-muted, var(--muted));
}

.vsc-palette-input-row input {
  flex: 1 1 auto;
  min-width: 0;
  height: 26px;
  padding: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--vsc-fg, var(--ink));
  font: 400 13px/1.4 var(--sans);
}

.vsc-palette-error {
  margin: 6px 10px 0;
}

.vsc-palette-results {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  padding: 4px;
}

.vsc-palette-row-wrap {
  display: flex;
  align-items: center;
  border-radius: 5px;
}

.vsc-palette-row {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 32px;
  padding: 5px 8px;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: var(--vsc-fg, var(--ink));
  font: 400 12.5px/1.35 var(--sans);
  text-align: left;
  cursor: pointer;
}

.vsc-palette-row:hover,
.vsc-palette-row-wrap:hover {
  background: var(--vsc-hover);
}

.vsc-palette-row[aria-selected='true'],
.vsc-palette-row-wrap[aria-selected='true'] {
  background: var(--vsc-accent-soft, var(--jade-wash));
  color: var(--vsc-fg, var(--ink));
}

.vsc-palette-row-main {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  align-items: baseline;
  gap: 6px;
  overflow: hidden;
}

.vsc-palette-row-main b {
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.vsc-palette-cat {
  flex: none;
  color: var(--vsc-accent, var(--jade));
  font-weight: 600;
  font-size: 11.5px;
}

.vsc-palette-path {
  color: var(--vsc-fg-muted, var(--muted));
  font-size: 11px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.vsc-palette-badge {
  flex: none;
  color: var(--vsc-fg-muted, var(--muted));
  font-size: 11px;
}

.vsc-palette-split {
  flex: none;
  margin-right: 4px;
}

.vsc-palette-empty {
  margin: 0;
  padding: 20px 12px;
  text-align: center;
  color: var(--vsc-fg-muted, var(--muted));
  font-size: 12px;
}

.vsc-palette-more {
  margin: 6px auto;
}

.vsc-palette-footer {
  flex: none;
  padding: 5px 12px;
  border-top: 1px solid var(--vsc-border, var(--line));
  background: var(--vsc-bg-sidebar, var(--surface));
  color: var(--vsc-fg-muted, var(--muted));
  font: 400 11px/1.3 var(--sans);
}
</style>
