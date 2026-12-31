<script setup lang="ts">
import { computed, nextTick, ref, watch, onBeforeUnmount } from 'vue'
import { workspaceCreationNavigation, workspaceListForLeaf, type WorkspaceNavigationGroup } from '../../features/library/services/workspace-navigation'
import { workspaceSubpages, selectedSubpage } from '../../app/services/workspace-subpages'
import WindowChrome from './WindowChrome.vue'
import { useFloatingWindow } from './use-floating-window'
import StudioIcon from '../StudioIcon.vue'
import { settingsCategories, categoryForSettingsSection, firstSettingsSection } from '../../app/services/settings-navigation'
const props = defineProps<{ group: WorkspaceNavigationGroup; active?: string; settingsSection?: string; bookKey?: string; pending?: boolean; pages?: Record<string, string> }>()
const emit = defineEmits<{ navigate: [id: string]; settings: [id: string]; host: [element: HTMLElement | null]; list: [section: string]; page: [value: { parent: string; id: string }] }>()
const branch = ref('')
const branchLabel = computed(() => branch.value === 'companion' ? '写作伙伴' : '')
const moduleShortcuts = workspaceCreationNavigation.filter(entry => entry.id !== 'group')
type NavigationItem = { id: string; label: string; description: string; parent?: string; page?: string }
// 设置分组只有一层：永远是 5 个分类，子页由内容区标签行切换。
const items = computed<readonly NavigationItem[]>(() => {
  if (branch.value) return workspaceSubpages[branch.value] || []
  if (props.group.id === 'settings') return settingsCategories
  // 窗口导航只展示作者持续使用的正式工作区；候选生成和辅助视图从相关页面进入。
  return props.group.children
})
const surface = ref<HTMLElement | null>(null)
const content = ref<HTMLElement | null>(null)
const atRoot = ref(false)
function goModule(id: string) {
  const module = moduleShortcuts.find(entry => entry.id === id)
  if (!module) return
  atRoot.value = false
  emit('navigate', module.children[0]!.id)
}
const list = computed(() => atRoot.value ? '' : workspaceListForLeaf(props.active))
const showingList = computed(() => Boolean(list.value))
const floating = useFloatingWindow({ surface, enabled: computed(() => true), key: computed(() => 'navigation:' + props.group.id), kind: 'navigation' })
watch(content, element => emit('host', element), { flush: 'post' })
watch(list, value => emit('list', value), { immediate: true })
watch(() => [props.group.id, props.active, props.bookKey], () => { atRoot.value = false })
watch(() => [props.group.id, props.bookKey], () => { branch.value = '' })
watch(() => props.settingsSection, () => { if (props.group.id === 'settings') branch.value = '' })
onBeforeUnmount(() => emit('host', null))
async function back() {
  if (branch.value) {
    const id = branch.value
    branch.value = ''
    await nextTick()
    reveal(items.value.findIndex(item => item.id === id), true)
    return
  }
  atRoot.value = true
  void nextTick(() => navigation.value?.querySelector<HTMLButtonElement>('[aria-current=page]')?.focus())
}
const selectedId = computed(() => {
  if (branch.value) return props.settingsSection === branch.value ? selectedSubpage(branch.value, props.pages || {})?.id : ''
  if (props.group.id === 'settings') return categoryForSettingsSection(props.settingsSection || '').id
  return props.active
})
const navigation = ref<HTMLElement | null>(null)
const cursor = ref(0)
async function navigate(id: string) {
  const item = items.value.find(item => item.id === id)
  if (item?.parent && item.page) {
    emit('page', { parent: item.parent, id: item.page })
    if (props.settingsSection !== item.parent) emit('settings', item.parent)
    return
  }
  if (props.group.id === 'settings') {
    // 一次点击直达该分类：分类内的子页由内容区标签行切换，不再有第二层列表。
    emit('settings', firstSettingsSection(id))
    return
  }
  if (id === props.active) { atRoot.value = false }
  emit('navigate', id)
}
function reveal(index: number, focus = false) {
  cursor.value = Math.max(0, Math.min(items.value.length - 1, index))
  void nextTick(() => {
    const target = navigation.value?.querySelector<HTMLButtonElement>(`[data-paper-index="${cursor.value}"]`)
    target?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    if (focus) target?.focus({ preventScroll: true })
  })
}
function key(event: KeyboardEvent) {
  if (event.isComposing) return
  if (event.target === navigation.value && ['Enter', ' '].includes(event.key)) {
    event.preventDefault(); const item = items.value[cursor.value]; if (item) navigate(item.id); return
  }
  if (!['ArrowUp','ArrowDown','Home','End','PageUp','PageDown'].includes(event.key)) return
  event.preventDefault()
  const delta = event.key === 'PageDown' ? 3 : event.key === 'PageUp' ? -3 : event.key === 'ArrowDown' ? 1 : -1
  reveal(event.key === 'Home' ? 0 : event.key === 'End' ? items.value.length - 1 : cursor.value + delta, true)
}
watch([items, selectedId, () => props.pending], () => {
  if (!props.pending) reveal(Math.max(0, items.value.findIndex(item => item.id === selectedId.value)))
}, { immediate: true })
</script>
<template>
 <aside ref="surface" class="window-workspace-tabs paper-workspace-tabs floating-navigation" :class="{ 'showing-list': showingList }" :style="floating.style.value" :data-window-front="floating.front.value" data-floating-window="navigation" @pointerdown.capture="floating.raise" @focusin="floating.raise">
  <WindowChrome kind="navigation" :title="group.label" :maximized="floating.maximized.value" :error="floating.error.value" @begin="floating.begin" @keyboard="floating.keyboard" @reset="floating.reset" @maximize="floating.maximize"/>
  <button v-if="branch || showingList" class="navigation-back" type="button" data-testid="navigation-back" @click="back" :aria-label="`返回${group.label}`"><span class="navigation-back-arrow" aria-hidden="true">←</span><span class="navigation-back-label">返回</span><span class="navigation-back-group">{{ group.label }}</span></button>
  <!-- 所有分组的窗口标题栏已经写着分组名（定义/素材/设定/纪事/谋篇/书稿…），左侧导航不再重复书名；只有进入分支时显示分支名。 -->
  <header v-show="!showingList && Boolean(branchLabel)" class="navigation-group-heading"><p :title="branchLabel">{{ branchLabel }}</p></header>
  <nav v-show="!showingList" ref="navigation" tabindex="-1" :aria-label="branchLabel || (group.id === 'settings' ? '设置分类' : `${group.label}子功能`)" :aria-busy="pending" :style="{ '--paper-card-count': items.length }" @keydown="key">
   <button v-for="(item,index) in items" :key="item.id" type="button" class="paper-navigation-card" :data-paper-index="index" :data-window-tab="item.id" :data-nav-leaf="group.id === 'settings' ? undefined : item.id" :tabindex="index === cursor ? 0 : -1" :aria-current="selectedId === item.id ? 'page' : undefined" @focus="cursor = index" @click="navigate(item.id)">
    <span class="paper-navigation-dot" aria-hidden="true"/><b>{{ item.id === 'total-outline' ? '总纲' : item.label }}</b><small>{{ item.description }}</small><span class="paper-navigation-leaf" aria-hidden="true"/>
   </button>
  </nav>
  <div v-show="showingList" ref="content" class="paper-navigation-content" data-testid="navigation-list" />
  <footer v-if="!showingList && !branch" class="navigation-utilities">
   <nav class="navigation-module-shortcuts" aria-label="创作流程">
    <button v-for="module in moduleShortcuts" :key="module.id" type="button" :data-testid="`shortcut-go-${module.id}`" :data-nav-group="module.id" :aria-current="group.id === module.id ? 'true' : undefined" :title="`${module.label} · ${module.description}`" @click="goModule(module.id)">
     <StudioIcon :name="module.icon" :size="16"/><span>{{ module.label }}</span>
    </button>
   </nav>
  </footer>
 </aside>
</template>
