<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, useAttrs, useId, watch } from 'vue'
import { ChevronDown } from '@lucide/vue'

/**
 * 全应用唯一的下拉选择组件（对标 UiButton 的"组件零字面量"约定）。
 * 样式全部来自 assets/ui-fields.css 的 --field-* / --menu-* 变量。
 * 行为蓝本是 ModelCatalogPicker：搜索 + 分组、dialog 内 teleport、IME 守卫。
 *
 * 用法：
 *   <UiSelect v-model="category" :options="categoryOptions" aria-label="类别" />
 *   <UiSelect v-model="font" searchable :options="[{ value: 's', label: '宋体', group: '衬线' }]" />
 */
export type UiSelectOption = {
  value: string
  label: string
  group?: string
  disabled?: boolean
}

defineOptions({ inheritAttrs: false })

const props = withDefaults(defineProps<{
  modelValue: string
  options: UiSelectOption[]
  /** 提供搜索框（选项多时用）。 */
  searchable?: boolean
  placeholder?: string
  disabled?: boolean
  size?: 'sm' | 'md'
  testId?: string
}>(), {
  searchable: false,
  placeholder: '',
  disabled: false,
  size: 'md',
  testId: ''
})

const emit = defineEmits<{ 'update:modelValue': [value: string] }>()

const attrs = useAttrs()
const instanceId = useId()
const trigger = ref<HTMLButtonElement | null>(null)
const panel = ref<HTMLElement | null>(null)
const search = ref<HTMLElement | null>(null)
const open = ref(false)
const query = ref('')
/** 键盘高亮索引（-1 表示无），可选项过滤后定位。 */
const activeIndex = ref(-1)

const groups = computed(() => {
  const keyword = query.value.trim().toLowerCase()
  const matched = keyword
    ? props.options.filter(option => option.label.toLowerCase().includes(keyword))
    : props.options
  const order: string[] = []
  const map = new Map<string, UiSelectOption[]>()
  for (const option of matched) {
    const key = option.group ?? ''
    if (!map.has(key)) { map.set(key, []); order.push(key) }
    map.get(key)!.push(option)
  }
  return order.map(key => ({ group: key, options: map.get(key)! }))
})

const flatOptions = computed(() => groups.value.flatMap(item => item.options))
const selected = computed(() => props.options.find(option => option.value === props.modelValue))
const placeholderText = computed(() => selected.value?.label || props.placeholder)

// 位于 <dialog> 内时，原生 popover 面板要 teleport 进同一个 dialog（top-layer 内 fixed 才可见）。
const dialogHost = computed(() => (trigger.value?.closest('dialog') as HTMLElement | null) ?? null)
// 面板宽度对齐触发器宽度（仿 ModelCatalogPicker 的锚宽做法）。
const anchorWidth = ref(0)

const imeGuard = (event: KeyboardEvent) => event.isComposing || event.keyCode === 229

function syncAnchorWidth() {
  const rect = trigger.value?.getBoundingClientRect()
  anchorWidth.value = rect ? Math.round(rect.width) : 0
}

/** 面板定位：默认贴触发器下方，放不下则翻转到上方；视口左右夹取。 */
function placePanel() {
  const el = panel.value
  const anchor = trigger.value?.getBoundingClientRect()
  if (!el || !anchor) return
  el.style.setProperty('--ui-select-anchor-width', `${anchor.width}px`)
  const rect = el.getBoundingClientRect()
  const below = anchor.bottom + 4
  const top = below + rect.height > window.innerHeight - 8 && anchor.top - rect.height - 4 > 8
    ? Math.max(8, anchor.top - rect.height - 4)
    : below
  el.style.top = `${top}px`
  el.style.left = `${Math.max(8, Math.min(anchor.left, window.innerWidth - rect.width - 8))}px`
}

function openPanel() {
  if (props.disabled) return
  open.value = true
  query.value = ''
  activeIndex.value = flatOptions.value.findIndex(option => option.value === props.modelValue)
  void nextTick(() => { placePanel(); if (props.searchable) search.value?.focus() })
}

function closePanel(restoreFocus = true) {
  if (!open.value) return
  open.value = false
  activeIndex.value = -1
  if (restoreFocus) trigger.value?.focus()
}

function choose(option: UiSelectOption) {
  if (option.disabled) return
  emit('update:modelValue', option.value)
  closePanel()
}

function moveActive(step: number) {
  const list = flatOptions.value.filter(option => !option.disabled)
  if (!list.length) return
  const current = activeIndex.value >= 0
    ? list.findIndex(option => option.value === flatOptions.value[activeIndex.value]?.value)
    : -1
  activeIndex.value = flatOptions.value.indexOf(list[(current + step + list.length) % list.length])
}

function commitActive() {
  const option = flatOptions.value[activeIndex.value]
  if (option) choose(option)
}

function onTriggerKeydown(event: KeyboardEvent) {
  if (imeGuard(event)) return
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault()
    if (open.value) moveActive(event.key === 'ArrowDown' ? 1 : -1)
    else openPanel()
  } else if (event.key === 'Enter' && open.value) {
    event.preventDefault()
    commitActive()
  } else if (event.key === 'Escape' && open.value) {
    event.preventDefault()
    closePanel()
  } else if (event.key === 'Home' && open.value) {
    event.preventDefault()
    activeIndex.value = flatOptions.value.findIndex(option => !option.disabled)
  } else if (event.key === 'End' && open.value) {
    event.preventDefault()
    const list = flatOptions.value
    for (let i = list.length - 1; i >= 0; i -= 1) {
      if (!list[i].disabled) { activeIndex.value = i; break }
    }
  }
}

function onSearchKeydown(event: KeyboardEvent) {
  if (imeGuard(event)) return
  if (event.key === 'ArrowDown') { event.preventDefault(); moveActive(1) }
  else if (event.key === 'ArrowUp') { event.preventDefault(); moveActive(-1) }
  else if (event.key === 'Enter') { event.preventDefault(); commitActive() }
  else if (event.key === 'Escape') { event.preventDefault(); closePanel() }
}

function onGlobalPointerDown(event: PointerEvent) {
  const target = event.target
  if (!(target instanceof Element)) return
  if (panel.value?.contains(target) || trigger.value?.contains(target)) return
  closePanel(false)
}

function onGlobalKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && open.value && !imeGuard(event)) closePanel()
}

const closeOnResize = () => closePanel(false)

watch(open, isOpen => {
  if (isOpen) {
    window.addEventListener('pointerdown', onGlobalPointerDown, true)
    window.addEventListener('keydown', onGlobalKeydown)
    window.addEventListener('resize', closeOnResize)
    document.addEventListener('scroll', placePanel, true)
  } else {
    window.removeEventListener('pointerdown', onGlobalPointerDown, true)
    window.removeEventListener('keydown', onGlobalKeydown)
    window.removeEventListener('resize', closeOnResize)
    document.removeEventListener('scroll', placePanel, true)
  }
})
watch(query, () => {
  activeIndex.value = flatOptions.value.findIndex(option => !option.disabled)
})
watch(() => props.options, () => { if (open.value) void nextTick(placePanel) })
onBeforeUnmount(() => {
  window.removeEventListener('pointerdown', onGlobalPointerDown, true)
  window.removeEventListener('keydown', onGlobalKeydown)
  window.removeEventListener('resize', closeOnResize)
  document.removeEventListener('scroll', placePanel, true)
})

if (import.meta.env.DEV && !attrs['aria-label'] && !attrs['aria-labelledby']) {
  console.warn('[UiSelect] 请提供 aria-label 或 aria-labelledby，否则读屏用户不知道这个下拉是什么。')
}
</script>


<template>
  <div class="ui-select" :class="size === 'sm' ? 'ui-select--sm' : ''">
    <button
      ref="trigger"
      type="button"
      class="ui-select__trigger"
      :data-testid="testId ? `${testId}-trigger` : undefined"
      :disabled="disabled"
      v-bind="attrs"
      :role="searchable ? undefined : 'combobox'"
      :aria-haspopup="'listbox'"
      :aria-expanded="open"
      :aria-controls="open ? `${instanceId}-listbox` : undefined"
      :aria-activedescendant="open && activeIndex >= 0 ? `${instanceId}-option-${activeIndex}` : undefined"
      @click="open ? closePanel() : openPanel()"
      @keydown="onTriggerKeydown"
    >
      <span class="ui-select__value" :class="{ 'is-placeholder': !selected }">{{ placeholderText }}</span>
      <ChevronDown class="ui-select__caret" :size="14" aria-hidden="true" />
    </button>
    <Teleport :to="dialogHost ?? 'body'">
      <div
        v-if="open"
        ref="panel"
        :id="`${instanceId}-listbox`"
        class="ui-select__panel"
        role="listbox"
        :aria-label="String(attrs['aria-label'] ?? '')"
        :data-testid="testId ? `${testId}-panel` : undefined"
      >
        <input
          v-if="searchable"
          ref="search"
          v-model="query"
          type="search"
          class="ui-select__search"
          role="combobox"
          aria-autocomplete="list"
          aria-haspopup="listbox"
          :aria-expanded="open"
          :aria-controls="`${instanceId}-listbox`"
          :aria-activedescendant="activeIndex >= 0 ? `${instanceId}-option-${activeIndex}` : undefined"
          aria-label="搜索选项"
          @keydown="onSearchKeydown"
        >
        <template v-for="item in groups" :key="item.group">
          <div v-if="item.group" class="ui-select__group-label" role="presentation">{{ item.group }}</div>
          <div
            v-for="option in item.options"
            :id="`${instanceId}-option-${flatOptions.indexOf(option)}`"
            :key="option.value"
            class="ui-select__option"
            role="option"
            :aria-selected="option.value === modelValue"
            :aria-disabled="option.disabled || undefined"
            :data-active="option === flatOptions[activeIndex] ? 'true' : undefined"
            @mousedown.prevent
            @click="choose(option)"
          >{{ option.label }}</div>
        </template>
        <p v-if="!flatOptions.length" class="ui-select__empty" role="status">没有匹配的选项。</p>
      </div>
    </Teleport>
  </div>
</template>
