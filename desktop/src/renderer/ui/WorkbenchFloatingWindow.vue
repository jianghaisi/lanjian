<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import WorkbenchIcon from './WorkbenchIcon.vue'

const props = withDefaults(
  defineProps<{
    open: boolean
    title: string
    subtitle?: string
    icon?: string
    modal?: boolean
    defaultWidth?: number
    defaultHeight?: number
    testId?: string
  }>(),
  {
    subtitle: '',
    icon: 'settings',
    modal: true,
    defaultWidth: 1040,
    defaultHeight: 680,
    testId: 'vsc-floating-window'
  }
)

const emit = defineEmits<{
  close: []
}>()

const maximized = ref(false)
const offsetX = ref(0)
const offsetY = ref(0)
const dragging = ref(false)

let dragStartX = 0
let dragStartY = 0
let baseOffsetX = 0
let baseOffsetY = 0

const windowStyle = computed(() => {
  if (maximized.value) {
    return {
      width: 'calc(100vw - 32px)',
      height: 'calc(100vh - 32px)',
      transform: 'translate(0px, 0px)'
    }
  }
  return {
    width: `min(${props.defaultWidth}px, calc(100vw - 40px))`,
    height: `min(${props.defaultHeight}px, calc(100vh - 48px))`,
    transform: `translate(${Math.round(offsetX.value)}px, ${Math.round(offsetY.value)}px)`
  }
})

function beginDrag(event: PointerEvent) {
  if (maximized.value || event.button !== 0) return
  const target = event.target as HTMLElement | null
  if (target?.closest('button, input, select, textarea, a')) return
  event.preventDefault()
  dragging.value = true
  dragStartX = event.clientX
  dragStartY = event.clientY
  baseOffsetX = offsetX.value
  baseOffsetY = offsetY.value
  window.addEventListener('pointermove', onDragMove)
  window.addEventListener('pointerup', endDrag, { once: true })
}

function onDragMove(event: PointerEvent) {
  if (!dragging.value) return
  const maxX = Math.max(120, Math.floor((window.innerWidth - 320) / 2))
  const maxY = Math.max(80, Math.floor((window.innerHeight - 200) / 2))
  offsetX.value = Math.min(maxX, Math.max(-maxX, baseOffsetX + (event.clientX - dragStartX)))
  offsetY.value = Math.min(maxY, Math.max(-maxY, baseOffsetY + (event.clientY - dragStartY)))
}

function endDrag() {
  dragging.value = false
  window.removeEventListener('pointermove', onDragMove)
}

function toggleMaximize() {
  maximized.value = !maximized.value
}

function handleKeydown(event: KeyboardEvent) {
  if (!props.open || event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return
  // Do not close parent floating window if an inner native <dialog open> is handling Escape
  if (document.querySelector('dialog[open]')) return
  event.preventDefault()
  emit('close')
}

watch(
  () => props.open,
  isOpen => {
    if (isOpen) {
      window.addEventListener('keydown', handleKeydown)
    } else {
      window.removeEventListener('keydown', handleKeydown)
      endDrag()
    }
  },
  { immediate: true }
)

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleKeydown)
  endDrag()
})
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="vsc-floating-layer"
      :class="{ 'is-modal': modal, 'is-non-modal': !modal }"
      :data-testid="`${testId}-layer`"
      @mousedown.self="modal && emit('close')"
    >
      <section
        class="vsc-floating-window"
        :class="{ 'is-maximized': maximized, 'is-dragging': dragging, 'is-non-modal-pane': !modal }"
        :style="windowStyle"
        role="dialog"
        :aria-modal="modal ? 'true' : undefined"
        :aria-label="title"
        :data-testid="testId"
      >
        <header
          class="vsc-floating-titlebar"
          @pointerdown="beginDrag"
          @dblclick="toggleMaximize"
        >
          <div class="vsc-floating-title-group">
            <WorkbenchIcon :name="icon" :size="14" />
            <strong class="vsc-floating-title">{{ title }}</strong>
            <span v-if="subtitle" class="vsc-floating-subtitle">{{ subtitle }}</span>
          </div>

          <div class="vsc-floating-window-controls">
            <slot name="header-actions" />
            <button
              type="button"
              class="vsc-icon-btn"
              :title="maximized ? '向下还原窗口大小' : '最大化窗口'"
              :aria-label="maximized ? '还原窗口' : '最大化窗口'"
              :data-testid="`${testId}-maximize`"
              @click="toggleMaximize"
            >
              <WorkbenchIcon :name="maximized ? 'minimize' : 'maximize'" :size="13" />
            </button>
            <button
              type="button"
              class="vsc-icon-btn vsc-floating-close-btn"
              title="关闭窗口 (Esc)"
              aria-label="关闭窗口"
              :data-testid="`${testId}-close`"
              @click="emit('close')"
            >
              <WorkbenchIcon name="close" :size="14" />
            </button>
          </div>
        </header>

        <div class="vsc-floating-body">
          <slot />
        </div>
      </section>
    </div>
  </Teleport>
</template>

<style scoped>
.vsc-floating-layer {
  position: fixed;
  inset: 0;
  z-index: 1080;
  display: grid;
  place-items: center;
  padding: 16px;
}

.vsc-floating-layer.is-modal {
  background: color-mix(in srgb, #000000 36%, transparent);
  backdrop-filter: blur(2px);
}

.vsc-floating-layer.is-non-modal {
  pointer-events: none;
  z-index: 1060;
  justify-items: end;
  align-items: end;
  padding: 48px 20px 36px;
}

.vsc-floating-window {
  pointer-events: auto;
  display: flex;
  flex-direction: column;
  min-width: 340px;
  min-height: 280px;
  max-width: calc(100vw - 24px);
  max-height: calc(100vh - 24px);
  border: 1px solid var(--vsc-sash-border, var(--vsc-border-strong, var(--line-strong)));
  border-radius: 8px;
  background: var(--vsc-bg-editor, var(--surface));
  color: var(--vsc-fg, var(--ink));
  box-shadow: 0 22px 64px rgba(0, 0, 0, 0.34), 0 2px 10px rgba(0, 0, 0, 0.14);
  overflow: hidden;
}

.vsc-floating-window.is-maximized {
  border-radius: 6px;
}

.vsc-floating-titlebar {
  flex: 0 0 36px;
  height: 36px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 0 8px 0 14px;
  border-bottom: 1px solid var(--vsc-sash-border, var(--vsc-border, var(--line)));
  background: var(--vsc-bg-titlebar, var(--surface-raised));
  user-select: none;
  cursor: grab;
}

.vsc-floating-window.is-dragging .vsc-floating-titlebar {
  cursor: grabbing;
}

.vsc-floating-window.is-maximized .vsc-floating-titlebar {
  cursor: default;
}

.vsc-floating-title-group {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  color: var(--vsc-fg, var(--ink));
}

.vsc-floating-title {
  font: 600 12.5px/1 var(--sans);
  white-space: nowrap;
}

.vsc-floating-subtitle {
  color: var(--vsc-fg-muted, var(--muted));
  font: 400 11.5px/1 var(--sans);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.vsc-floating-window-controls {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  flex: none;
}

.vsc-floating-close-btn:hover {
  background: color-mix(in srgb, var(--color-danger, #c43c35) 16%, transparent) !important;
  color: var(--color-danger, #c43c35) !important;
}

.vsc-floating-body {
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  overflow: auto;
  display: flex;
  flex-direction: column;
  background: var(--vsc-bg-editor, var(--surface));
}

.vsc-floating-body > :deep(*) {
  flex: 1 1 auto;
  min-height: 0;
}
</style>
