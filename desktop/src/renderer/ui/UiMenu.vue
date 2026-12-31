<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, useAttrs, watch } from 'vue'
import StudioIcon from './StudioIcon.vue'
import { useMenuPosition, type MenuAnchor } from './useMenuPosition'
import { Download, Upload } from '@lucide/vue'

/**
 * 全应用唯一的溢出/右键菜单组件（对标 UiButton 契约；样式在 assets/ui-fields.css）。
 * 行为基准是 LibraryWorksGallery 的菜单：Arrow 循环、Escape 恢复触发器焦点、
 * pointerdown 捕获外点关闭（右键按下不误关）。
 *
 * 用法（受控）：
 *   <UiMenu ref="menu" :items="items" @select="onSelect" />
 *   menu.value.show({ kind: 'point', x: e.clientX, y: e.clientY })   // 右键
 *   menu.value.show({ kind: 'trigger', el: event.currentTarget })    // 溢出按钮
 */
export type UiMenuItem = {
  key: string
  label: string
  icon?: string
  danger?: boolean
  disabled?: boolean
  /** 分隔线：渲染在该项之前。 */
  divider?: boolean
  /** 补充说明：用于解释次要操作。 */
  description?: string
  testId?: string
  /** 分组标题：渲染在该项之前。 */
  group?: string
}

defineOptions({ inheritAttrs: false })

const props = withDefaults(defineProps<{
  items: UiMenuItem[]
  /** 关闭后是否把焦点还给触发元素（右键菜单一般要还）。 */
  restoreFocus?: boolean
  /** 供拥有独特表面视觉的页面扩展面板外观。 */
  panelClass?: string
}>(), { restoreFocus: true, panelClass: '' })

const emit = defineEmits<{
  select: [key: string]
  'update:open': [open: boolean]
}>()

const attrs = useAttrs()
const open = ref(false)
const panel = ref<HTMLElement | null>(null)
const { style, show, hide, place } = useMenuPosition(panel, open)
let triggerEl: HTMLElement | null = null

const visibleItems = computed(() => props.items)

const activeIndex = ref(-1)

function focusables(): HTMLButtonElement[] {
  if (!panel.value) return []
  return Array.from(panel.value.querySelectorAll<HTMLButtonElement>('.ui-menu__item:not(:disabled)'))
}

async function showMenu(anchor: MenuAnchor) {
  triggerEl = anchor.kind === 'trigger' ? anchor.el : null
  await show(anchor)
  emit('update:open', true)
  activeIndex.value = focusables().findIndex(button => !button.disabled)
  await nextTick()
  const buttons = focusables()
  const target = buttons[activeIndex.value]
  if (target && anchor.kind === 'trigger') target.focus()
  else if (anchor.kind === 'point') panel.value?.focus()
}

async function placeWithPanel() {
  await nextTick()
  place()
}

function closeMenu(restore = props.restoreFocus) {
  if (!open.value) return
  hide()
  activeIndex.value = -1
  if (restore) triggerEl?.focus()
  emit('update:open', false)
}

function choose(item: UiMenuItem) {
  if (item.disabled) return
  emit('select', item.key)
  closeMenu()
}

function moveFocus(step: number) {
  const buttons = focusables()
  if (!buttons.length) return
  const current = buttons.findIndex(button => button === document.activeElement)
  const next = current < 0 ? (step > 0 ? 0 : buttons.length - 1) : (current + step + buttons.length) % buttons.length
  buttons[next].focus()
  activeIndex.value = next
}

const imeGuard = (event: KeyboardEvent) => event.isComposing || event.keyCode === 229

function onPanelKeydown(event: KeyboardEvent) {
  if (imeGuard(event)) return
  if (event.key === 'ArrowDown') { event.preventDefault(); moveFocus(1) }
  else if (event.key === 'ArrowUp') { event.preventDefault(); moveFocus(-1) }
  else if (event.key === 'Home') { event.preventDefault(); focusables()[0]?.focus() }
  else if (event.key === 'End') { event.preventDefault(); focusables().at(-1)?.focus() }
  else if (event.key === 'Escape') {
    event.preventDefault()
    closeMenu()
  }
}

function onGlobalPointerDown(event: PointerEvent) {
  const target = event.target
  if (!(target instanceof Element)) return
  if (panel.value?.contains(target) || triggerEl?.contains(target)) return
  // 右键按下不关闭（用户正在另一行上再次打开右键菜单）。
  if (event.button === 2) return
  closeMenu(false)
}

function onGlobalKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && open.value && !imeGuard(event)) closeMenu()
}

function dismissOnScroll() { closeMenu(false) }

watch(open, isOpen => {
  if (isOpen) {
    window.addEventListener('pointerdown', onGlobalPointerDown, true)
    window.addEventListener('keydown', onGlobalKeydown)
    window.addEventListener('resize', placeWithPanel)
    document.addEventListener('scroll', dismissOnScroll, true)
  } else {
    window.removeEventListener('pointerdown', onGlobalPointerDown, true)
    window.removeEventListener('keydown', onGlobalKeydown)
    window.removeEventListener('resize', placeWithPanel)
    document.removeEventListener('scroll', dismissOnScroll, true)
  }
})
watch(() => props.items, () => { if (open.value) void placeWithPanel() })
onBeforeUnmount(() => {
  window.removeEventListener('pointerdown', onGlobalPointerDown, true)
  window.removeEventListener('keydown', onGlobalKeydown)
  window.removeEventListener('resize', placeWithPanel)
  document.removeEventListener('scroll', dismissOnScroll, true)
})

defineExpose({ show: showMenu, close: closeMenu, isOpen: open })
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      ref="panel"
      class="ui-menu__panel"
      :class="panelClass"
      role="menu"
      tabindex="-1"
      :aria-label="String(attrs['aria-label'] ?? '菜单')"
      :style="style"
      @keydown="onPanelKeydown"
      @contextmenu.prevent
    >
      <template v-for="item in visibleItems" :key="item.key">
        <div v-if="item.divider" class="ui-menu__divider" role="separator"></div>
        <div v-if="item.group" class="ui-menu__label" role="presentation">{{ item.group }}</div>
        <button
          type="button"
          class="ui-menu__item"
          :class="item.danger ? 'ui-menu__item--danger' : ''"
          role="menuitem"
          :disabled="item.disabled"
          :data-menu-key="item.key"
          :data-testid="item.testId"
          @click="choose(item)"
        >
          <Upload v-if="item.icon === 'upload'" :size="14" aria-hidden="true" />
          <Download v-else-if="item.icon === 'download'" :size="14" aria-hidden="true" />
          <StudioIcon v-else-if="item.icon" :name="item.icon" :size="14" aria-hidden="true" />
          <span class="ui-menu__copy"><span>{{ item.label }}</span><small v-if="item.description" class="ui-menu__description">{{ item.description }}</small></span>
        </button>
      </template>
    </div>
  </Teleport>
</template>
