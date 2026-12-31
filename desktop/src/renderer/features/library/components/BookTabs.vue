<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { ProjectSummary } from '../../../../contracts'
import type { BookTaskSummary } from '../../../../contracts/assistant/book-task-summary'
import WorkbenchIcon from '../../../ui/WorkbenchIcon.vue'
import UiAlert from '../../../ui/feedback/UiAlert.vue'
import { notificationStore } from '../../../ui/feedback/notification-store'
import WindowControls from './WindowControls.vue'

const props = defineProps<{
  books: ProjectSummary[]
  currentPath?: string
  disabled?: boolean
  compactTools?: boolean
  hideWindowControls?: boolean
  readTasks?: () => Promise<BookTaskSummary[]>
  taskNotice?: string
}>()
const emit = defineEmits<{
  select: [book: ProjectSummary]
  close: [book: ProjectSummary]
  library: []
  task: [task: BookTaskSummary]
}>()

const hasWindowControls = Boolean(window.novelDesktop?.app.windowControls)
const tasks = ref<BookTaskSummary[]>([])
const tasksOpen = ref(false)
const taskError = ref('')
const taskTrigger = ref<HTMLButtonElement | null>(null)
const taskPanel = ref<HTMLElement | null>(null)

watch(tasksOpen, async open => {
  if (!open) {
    if (!tasks.value.some(active)) {
      clearTimeout(timer)
      timer = undefined
    }
    return
  }
  void refreshTasks()
  await nextTick()
  if (tasksOpen.value) taskPanel.value?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true })
})

function closeTasks() {
  tasksOpen.value = false
  taskTrigger.value?.focus({ preventScroll: true })
}
function deactivate(element: Element) {
  ;(element as HTMLElement).inert = true
}
function resetTab(element: Element) {
  const tab = element as HTMLElement
  tab.inert = false
  for (const property of ['width', 'left', 'top']) tab.style.removeProperty(property)
}
function leaveTab(element: Element) {
  const tab = element as HTMLElement
  const parent = tab.parentElement
  const ownedFocus = tab.contains(document.activeElement)
  tab.style.width = `${tab.offsetWidth}px`
  tab.style.left = `${tab.offsetLeft}px`
  tab.style.top = `${tab.offsetTop}px`
  tab.inert = true
  if (ownedFocus) {
    void nextTick(() => {
      if (document.activeElement !== document.body && !tab.contains(document.activeElement)) return
      const buttons = Array.from(parent?.querySelectorAll<HTMLButtonElement>('[data-book-tab]:not(:disabled)') ?? []).filter(
        button => !button.closest('[inert]')
      )
      ;(buttons.find(button => button.hasAttribute('aria-current')) || buttons[0] || taskTrigger.value)?.focus({ preventScroll: true })
    })
  }
}

const active = (task: BookTaskSummary) => ['queued', 'resuming', 'preparing', 'running', 'streaming'].includes(task.status)
const running = computed(() => tasks.value.filter(active).length)
const completed = computed(() => tasks.value.filter(task => ['succeeded', 'completed'].includes(task.status)).length)
const attention = computed(() => tasks.value.filter(task => ['failed', 'interrupted', 'paused', 'unavailable'].includes(task.status)).length)
const notification = ref<BookTaskSummary | null>(null)

function dismissNotification() {
  notification.value = null
  taskTrigger.value?.focus({ preventScroll: true })
}

const label = (task: BookTaskSummary) =>
  ({
    queued: '排队中',
    resuming: '恢复中',
    preparing: '准备中',
    running: '运行中',
    streaming: '生成中',
    paused: '已暂停',
    succeeded: '已完成',
    completed: '已完成',
    failed: '失败',
    interrupted: '已中断',
    cancelled: '已停止',
    unavailable: '暂时无法读取'
  }[task.status] ?? task.status)

let timer: ReturnType<typeof setTimeout> | undefined
let disposed = false
let taskRefresh = 0

async function refreshTasks() {
  clearTimeout(timer)
  timer = undefined
  const request = ++taskRefresh
  try {
    const result = await props.readTasks?.()
    if (!disposed && request === taskRefresh) {
      for (const task of result ?? []) {
        const before = tasks.value.find(old => old.bookPath === task.bookPath && old.taskId === task.taskId && old.kind === task.kind)
        if (before && active(before) && !active(task) && task.kind !== '生成卷名候选' && task.bookPath !== props.currentPath) {
          notificationStore.snackbar(
            `《${task.bookTitle}》${task.kind}：${label(task)}`,
            { label: '前往查看', onClick: () => emit('task', task) },
            {
              id: `bg-task-done:${task.bookPath}:${task.taskId}`,
              tone: task.status === 'failed' ? 'error' : 'success'
            }
          )
        }
      }
      tasks.value = result ?? []
      taskError.value = ''
      if (
        notification.value &&
        !tasks.value.some(task => task.taskId === notification.value?.taskId && task.bookPath === notification.value?.bookPath)
      ) {
        notification.value = null
      }
    }
  } catch {
    if (!disposed && request === taskRefresh) taskError.value = '任务状态暂时无法读取'
  } finally {
    if (!disposed && request === taskRefresh && (tasks.value.some(active) || tasksOpen.value)) {
      timer = setTimeout(refreshTasks, 1500)
    }
  }
}

watch([() => props.currentPath, () => props.disabled], () => {
  if (!disposed) void refreshTasks()
})
onMounted(refreshTasks)
defineExpose({ refreshTasks })
onBeforeUnmount(() => {
  disposed = true
  clearTimeout(timer)
})

function navigate(event: KeyboardEvent) {
  const target = event.target as HTMLElement
  const buttons = Array.from(target.closest('nav')?.querySelectorAll<HTMLButtonElement>('[data-book-tab]:not(:disabled)') ?? []).filter(
    button => !button.closest('[inert]')
  )
  const index = buttons.indexOf(target as HTMLButtonElement)
  if (index < 0) return
  const next =
    event.key === 'Home'
      ? 0
      : event.key === 'End'
        ? buttons.length - 1
        : event.key === 'ArrowRight'
          ? (index + 1) % buttons.length
          : event.key === 'ArrowLeft'
            ? (index + buttons.length - 1) % buttons.length
            : -1
  if (next >= 0) {
    event.preventDefault()
    buttons[next]?.focus()
  }
}
</script>

<template>
  <nav
    class="book-tabs vsc-titlebar"
    :class="{ 'is-library': !currentPath, 'has-window-controls': hasWindowControls }"
    aria-label="已打开的作品"
    data-testid="book-tabs"
    @keydown="navigate"
  >
    <!-- Zone 1: Left Brand + Shelf Switch + Flat Book Tabs -->
    <div class="vsc-titlebar-left">
      <slot name="leading" />
      <button
        aria-label="返回我的作品"
        class="book-library project-switch vsc-shelf-btn"
        :class="{ active: !currentPath }"
        type="button"
        :disabled="disabled || !currentPath"
        @click="emit('library')"
      >
        <WorkbenchIcon name="shelf" :size="13" />
        <span>我的作品</span>
      </button>

      <TransitionGroup
        v-if="books.length"
        tag="div"
        name="book-strip"
        class="book-tabs-scroll"
        @before-leave="leaveTab"
        @before-enter="resetTab"
        @leave-cancelled="resetTab"
      >
        <div v-for="book in books" :key="book.path" class="book-tab" :class="{ selected: currentPath === book.path }">
          <button
            type="button"
            data-book-tab
            :data-book-path="book.path"
            :title="book.title"
            :aria-current="currentPath === book.path ? 'page' : undefined"
            :disabled="disabled"
            @click="emit('select', book)"
          >
            <WorkbenchIcon name="book" :size="12" />
            <span>{{ book.title }}</span>
            <i
              v-if="tasks.some(task => task.bookPath === book.path && active(task))"
              class="running-dot"
              aria-label="有任务进行中"
            />
          </button>
          <button
            class="close-book-tab"
            type="button"
            :aria-label="`关闭《${book.title}》标签`"
            title="关闭标签，作品仍在书架中"
            :disabled="disabled"
            @click="emit('close', book)"
          >
            <WorkbenchIcon name="close" :size="11" />
          </button>
        </div>
      </TransitionGroup>
    </div>

    <!-- Zone 2: Dead-Center VS Code Command Center -->
    <div class="vsc-titlebar-center">
      <slot name="center" />
      <slot name="quick" />
    </div>

    <!-- Zone 3: Right Flat VS Code Toolbar + Background Tasks + Flush Window Controls -->
    <div class="vsc-titlebar-right">
      <slot name="actions" />

      <div class="book-task-menu">
        <button
          ref="taskTrigger"
          type="button"
          class="vsc-icon-btn vsc-task-trigger"
          :class="{ active: tasksOpen || running > 0, attention: attention > 0 && !running }"
          :aria-expanded="tasksOpen"
          aria-controls="book-task-popover"
          aria-label="任务"
          title="各作品 AI 后台任务"
          data-testid="background-tasks-toggle"
          @click="tasksOpen = !tasksOpen; notification = null"
        >
          <WorkbenchIcon name="zap" :size="14" />
          <b v-if="running" class="vsc-task-count">{{ running }}</b>
          <b v-else-if="attention" class="vsc-task-count is-warn">{{ attention }}</b>
        </button>

        <Transition name="book-surface" @before-leave="deactivate">
          <section
            v-if="tasksOpen"
            ref="taskPanel"
            id="book-task-popover"
            class="book-task-popover"
            aria-label="各作品任务"
            @keydown.esc.prevent.stop="closeTasks"
          >
            <header>
              <b>各作品后台任务</b>
              <button type="button" class="vsc-icon-btn" aria-label="关闭任务列表" @click="closeTasks">
                <WorkbenchIcon name="close" :size="13" />
              </button>
            </header>
            <p v-if="tasks.length" class="book-task-stats">{{ running }} 进行中 / {{ completed }} 完成 / {{ attention }} 需处理</p>
            <UiAlert v-if="taskError" tone="warning" density="compact" :description="taskError" />
            <p v-else-if="!tasks.length">本次打开应用后，还没有发起后台任务。</p>
            <UiAlert v-if="taskNotice" tone="danger" density="compact" :description="taskNotice" />
            <button
              v-for="task in tasks"
              :key="`${task.bookPath}:${task.kind}:${task.taskId}`"
              class="book-task-row"
              type="button"
              :disabled="disabled || task.status === 'unavailable'"
              @click="emit('task', task); tasksOpen = false"
            >
              <strong>{{ task.bookTitle }}</strong>
              <span>{{ task.kind }} / {{ label(task) }}</span>
              <small v-if="task.status === 'failed' && task.errorMessage" class="task-diagnostic">{{ task.errorMessage }}</small>
              <small v-else-if="task.progress">{{ task.progress.message }} ({{ task.progress.completed }}/{{ task.progress.total }})</small>
              <small v-if="task.status === 'unavailable' && task.diagnostic" class="task-diagnostic">{{ task.diagnostic }}</small>
              <small v-if="task.status !== 'unavailable'" class="task-jump">前往查看 →</small>
            </button>
          </section>
        </Transition>

        <Transition name="book-notification" @before-leave="deactivate">
          <div v-if="notification && !tasksOpen" class="book-completion" role="status">
            <button type="button" :disabled="disabled" @click="emit('task', notification); notification = null">
              《{{ notification.bookTitle }}》{{ notification.kind }}：{{ label(notification) }}
              <small>前往查看 →</small>
            </button>
            <button type="button" aria-label="关闭任务通知" @click="dismissNotification">×</button>
          </div>
        </Transition>
      </div>

      <WindowControls v-if="hasWindowControls && !hideWindowControls" />
    </div>
  </nav>
</template>

<style scoped>
.vsc-titlebar {
  position: relative;
  z-index: 45;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: center;
  gap: 10px;
  height: var(--vsc-titlebar-height, 36px);
  min-height: var(--vsc-titlebar-height, 36px);
  padding: 0 0 0 10px;
  background: var(--vsc-bg-frame, var(--vsc-bg-titlebar, var(--surface)));
  border-bottom: 0;
  color: var(--vsc-fg, var(--ink));
  user-select: none;
}

.vsc-titlebar.has-window-controls {
  -webkit-app-region: drag;
}

.vsc-titlebar.has-window-controls :deep(button),
.vsc-titlebar.has-window-controls :deep(input),
.vsc-titlebar.has-window-controls :deep([role="dialog"]),
.vsc-titlebar.has-window-controls :deep(.book-task-popover),
.vsc-titlebar.has-window-controls :deep(.book-completion) {
  -webkit-app-region: no-drag;
}

.vsc-titlebar-left {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  overflow: hidden;
}

.vsc-titlebar-center {
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: 0;
}

.vsc-titlebar-right {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 2px;
  height: 100%;
  min-width: 0;
}

.vsc-shelf-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  flex: none;
  height: 24px;
  padding: 0 8px;
  border: 1px solid transparent;
  border-radius: 5px;
  background: transparent;
  color: var(--vsc-fg-muted, var(--muted));
  font: 500 12px/1 var(--sans);
  white-space: nowrap;
  cursor: pointer;
}

.vsc-shelf-btn:hover:not(:disabled) {
  background: var(--vsc-hover);
  color: var(--vsc-fg, var(--ink));
}

.vsc-shelf-btn.active {
  color: var(--vsc-fg, var(--ink));
  font-weight: 600;
  opacity: 1;
}

.vsc-shelf-btn:disabled:not(.active) {
  opacity: 0.5;
  cursor: default;
}

.book-tabs-scroll {
  position: relative;
  display: flex;
  align-items: center;
  gap: 3px;
  min-width: 0;
  height: 26px;
  padding-left: 4px;
  border-left: 1px solid var(--vsc-sash-border, var(--vsc-border, var(--line)));
  overflow-x: auto;
  scrollbar-width: none;
}

.book-tabs-scroll::-webkit-scrollbar {
  display: none;
}

.book-tab {
  position: relative;
  display: inline-flex;
  align-items: center;
  flex: 0 1 148px;
  min-width: 92px;
  max-width: 180px;
  height: 24px;
  border: 1px solid transparent;
  border-radius: 5px;
  color: var(--vsc-fg-muted, var(--muted));
  background: transparent;
  transition: background 120ms ease, color 120ms ease, border-color 120ms ease;
}

.book-tab:hover {
  background: var(--vsc-hover);
  color: var(--vsc-fg, var(--ink));
}

.book-tab.selected {
  color: var(--vsc-fg, var(--ink));
  background: var(--vsc-bg-editor, var(--surface-raised));
  border-color: var(--vsc-sash-border, var(--vsc-border, var(--line)));
}

.book-tab > [data-book-tab] {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  flex: 1 1 auto;
  min-width: 0;
  height: 100%;
  padding: 0 4px 0 8px;
  border: 0;
  background: transparent;
  color: inherit;
  font: 500 12px/1 var(--sans);
  text-align: left;
  cursor: pointer;
}

.book-tab span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.close-book-tab {
  flex: none;
  display: grid;
  place-items: center;
  width: 20px;
  height: 20px;
  margin-right: 2px;
  padding: 0;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: inherit;
  opacity: 0.65;
  cursor: pointer;
}

.close-book-tab:hover:not(:disabled) {
  opacity: 1;
  background: var(--vsc-hover);
  color: var(--danger);
}

.running-dot {
  width: 6px;
  height: 6px;
  flex: none;
  border-radius: 50%;
  background: var(--vsc-accent, var(--jade));
}

.book-task-menu {
  position: relative;
  display: inline-flex;
  align-items: center;
  flex: none;
}

.vsc-task-trigger {
  position: relative;
  width: auto !important;
  min-width: 26px;
  padding: 0 6px !important;
  display: inline-flex !important;
  align-items: center;
  gap: 4px;
}

.vsc-task-count {
  min-width: 14px;
  height: 14px;
  padding: 0 4px;
  border-radius: 999px;
  background: var(--vsc-accent, var(--jade));
  color: var(--action-primary-text, #ffffff);
  font: 600 10px/14px var(--sans);
  text-align: center;
}

.vsc-task-count.is-warn {
  background: var(--gold);
}

.book-task-popover {
  position: absolute;
  top: calc(100% + 6px);
  right: 0;
  width: min(340px, 85vw);
  max-height: 64vh;
  overflow: auto;
  z-index: 120;
  padding: 10px;
  border: 1px solid var(--vsc-border-strong, var(--line-strong));
  border-radius: var(--vsc-radius-md, 8px);
  background: var(--vsc-bg-editor, var(--surface));
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.22);
}

.book-task-popover header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 2px 4px 8px;
  border-bottom: 1px solid var(--vsc-border, var(--line));
  font-size: 12.5px;
}

.book-task-popover p {
  margin: 6px 4px;
  font-size: 12px;
  color: var(--vsc-fg-muted, var(--muted));
}

.book-task-row {
  display: grid;
  width: 100%;
  gap: 3px;
  padding: 8px 6px;
  border: 0;
  border-top: 1px solid var(--vsc-border, var(--line));
  background: transparent;
  color: var(--vsc-fg, var(--ink));
  font: 500 12px/1.45 var(--sans);
  text-align: left;
  cursor: pointer;
}

.book-task-row:hover:not(:disabled) {
  background: var(--vsc-hover);
}

.book-task-row span,
.book-task-row small {
  color: var(--vsc-fg-muted, var(--muted));
  font-weight: 400;
}

.book-task-row .task-jump {
  color: var(--vsc-accent, var(--jade));
}

.book-completion {
  position: absolute;
  top: calc(100% + 6px);
  right: 0;
  z-index: 121;
  display: flex;
  align-items: flex-start;
  gap: 8px;
  width: min(320px, 80vw);
  padding: 10px 12px;
  border: 1px solid var(--vsc-border-strong, var(--line-strong));
  border-radius: var(--vsc-radius-md, 8px);
  background: var(--vsc-bg-editor, var(--surface));
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.2);
}

.book-completion > button:first-child {
  flex: 1;
  border: 0;
  background: transparent;
  color: inherit;
  font: 500 12px/1.55 var(--sans);
  text-align: left;
  cursor: pointer;
}

.book-completion small {
  display: block;
  color: var(--vsc-accent, var(--jade));
}

.book-completion > button:last-child {
  border: 0;
  background: transparent;
  color: var(--vsc-fg-muted, var(--muted));
  cursor: pointer;
}

.book-strip-enter-active,
.book-surface-leave-active,
.book-notification-leave-active {
  transition: opacity 140ms ease;
}

.book-strip-enter-from,
.book-strip-leave-to,
.book-surface-leave-to,
.book-notification-leave-to {
  opacity: 0;
}
</style>
