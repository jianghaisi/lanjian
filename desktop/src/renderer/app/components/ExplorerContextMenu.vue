<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import WorkbenchIcon from '../../ui/WorkbenchIcon.vue'

export interface ExplorerContextMenuItem {
  id: string
  label?: string
  shortcut?: string
  icon?: string
  danger?: boolean
  disabled?: boolean
  separator?: boolean
  testId?: string
  action?: () => void | Promise<void>
}

const props = defineProps<{
  open: boolean
  x: number
  y: number
  items: ExplorerContextMenuItem[]
  testId?: string
}>()

const emit = defineEmits<{
  close: []
}>()

const menuEl = ref<HTMLElement | null>(null)
const pos = ref({ left: 0, top: 0 })
const activeIdx = ref(-1)

const actionableIndices = computed(() =>
  props.items
    .map((item, idx) => (!item.separator && !item.disabled ? idx : -1))
    .filter(idx => idx >= 0)
)

function clampPosition() {
  const el = menuEl.value
  const pad = 8
  const w = el?.offsetWidth || 248
  const h = el?.offsetHeight || 280
  const maxLeft = Math.max(pad, window.innerWidth - w - pad)
  const maxTop = Math.max(pad, window.innerHeight - h - pad)
  pos.value = {
    left: Math.min(Math.max(pad, props.x), maxLeft),
    top: Math.min(Math.max(pad, props.y), maxTop)
  }
}

watch(
  () => [props.open, props.x, props.y, props.items.length],
  async ([isOpen]) => {
    if (!isOpen) {
      activeIdx.value = -1
      return
    }
    pos.value = { left: props.x, top: props.y }
    await nextTick()
    clampPosition()
    menuEl.value?.focus({ preventScroll: true })
  },
  { immediate: true }
)

function trigger(item: ExplorerContextMenuItem) {
  if (item.separator || item.disabled) return
  emit('close')
  void item.action?.()
}

function onWindowPointerDown(event: PointerEvent) {
  if (!props.open) return
  const target = event.target as Node | null
  if (target && menuEl.value?.contains(target)) return
  emit('close')
}

function onWindowKeydown(event: KeyboardEvent) {
  if (!props.open) return
  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    emit('close')
    return
  }
  const indices = actionableIndices.value
  if (!indices.length) return
  if (event.key === 'ArrowDown') {
    event.preventDefault()
    const cur = indices.indexOf(activeIdx.value)
    activeIdx.value = indices[(cur + 1) % indices.length]!
  } else if (event.key === 'ArrowUp') {
    event.preventDefault()
    const cur = indices.indexOf(activeIdx.value)
    activeIdx.value = indices[(cur - 1 + indices.length) % indices.length]!
  } else if (event.key === 'Enter' && activeIdx.value >= 0) {
    event.preventDefault()
    const item = props.items[activeIdx.value]
    if (item) trigger(item)
  }
}

function onWindowBlur() {
  if (props.open) emit('close')
}

onMounted(() => {
  window.addEventListener('pointerdown', onWindowPointerDown, true)
  window.addEventListener('keydown', onWindowKeydown, true)
  window.addEventListener('blur', onWindowBlur)
  window.addEventListener('resize', onWindowBlur)
})

onBeforeUnmount(() => {
  window.removeEventListener('pointerdown', onWindowPointerDown, true)
  window.removeEventListener('keydown', onWindowKeydown, true)
  window.removeEventListener('blur', onWindowBlur)
  window.removeEventListener('resize', onWindowBlur)
})
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open && items.length"
      ref="menuEl"
      class="vsc-context-menu"
      role="menu"
      tabindex="-1"
      :data-testid="testId || 'vsc-context-menu'"
      :style="{ left: `${pos.left}px`, top: `${pos.top}px` }"
      @contextmenu.prevent
    >
      <template v-for="(item, idx) in items" :key="item.id">
        <div v-if="item.separator" class="vsc-context-menu-sep" role="separator" />
        <button
          v-else
          type="button"
          role="menuitem"
          class="vsc-context-menu-item"
          :class="{ active: activeIdx === idx, danger: item.danger }"
          :disabled="item.disabled"
          :data-testid="item.testId || `ctx-item-${item.id}`"
          @pointerenter="activeIdx = item.disabled ? -1 : idx"
          @click="trigger(item)"
        >
          <span class="vsc-context-menu-icon">
            <WorkbenchIcon v-if="item.icon" :name="item.icon" :size="13" />
          </span>
          <span class="vsc-context-menu-label">{{ item.label }}</span>
          <kbd v-if="item.shortcut" class="vsc-context-menu-shortcut">{{ item.shortcut }}</kbd>
        </button>
      </template>
    </div>
  </Teleport>
</template>

<style scoped>
.vsc-context-menu {
  position: fixed;
  z-index: 1260;
  min-width: 236px;
  max-width: 320px;
  padding: 4px;
  border: 1px solid var(--vsc-border-strong, var(--line-strong));
  border-radius: 6px;
  background: var(--vsc-bg-editor, var(--surface-raised));
  color: var(--vsc-fg, var(--ink));
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.22), 0 2px 6px rgba(0, 0, 0, 0.12);
  outline: none;
  user-select: none;
  font: 400 12.5px/1.35 var(--sans);
}

.vsc-context-menu-sep {
  height: 1px;
  margin: 4px 6px;
  background: var(--vsc-border, var(--line));
}

.vsc-context-menu-item {
  width: 100%;
  display: grid;
  grid-template-columns: 16px minmax(0, 1fr) auto;
  align-items: center;
  gap: 8px;
  height: 26px;
  padding: 0 10px 0 8px;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: var(--vsc-fg, var(--ink));
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.vsc-context-menu-item.active:not(:disabled),
.vsc-context-menu-item:hover:not(:disabled) {
  background: var(--vsc-accent, var(--jade));
  color: var(--action-primary-text, #ffffff);
}

.vsc-context-menu-item.danger:not(:hover):not(.active) {
  color: var(--cinnabar, #c25744);
}

.vsc-context-menu-item:disabled {
  opacity: 0.42;
  cursor: default;
}

.vsc-context-menu-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  opacity: 0.85;
}

.vsc-context-menu-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.vsc-context-menu-shortcut {
  font: 400 11px/1 var(--sans);
  opacity: 0.72;
  padding-left: 12px;
  white-space: nowrap;
}

.vsc-context-menu-item.active:not(:disabled) .vsc-context-menu-shortcut,
.vsc-context-menu-item:hover:not(:disabled) .vsc-context-menu-shortcut {
  opacity: 0.95;
}
</style>
