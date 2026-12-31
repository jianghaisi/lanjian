<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import type { Chapter } from '../../../../contracts/index'
import UiMenu, { type UiMenuItem } from '../../../ui/UiMenu.vue'
import {
  projectChapterTree,
  projectChapterVolumeGroups,
  type ChapterTreeGroup,
  type ChapterTreePlacement,
  type ChapterTreeVolume
} from '../../../../contracts/manuscript/chapter-tree-window'
import StudioIcon from '../../../ui/StudioIcon.vue'
import OutlineVolumeName from '../../planning/components/OutlineVolumeName.vue'

const props = withDefaults(defineProps<{
  chapters: Chapter[]
  selectedId: number | null
  selectedTitle: string
  volumes?: ChapterTreeVolume[]
  placements?: ChapterTreePlacement[]
  externalSearch?: boolean
  deletable?: boolean
  orderLocked?: boolean
}>(), { volumes: () => [], placements: () => [], deletable: false, orderLocked: false })

const emit = defineEmits<{
  select: [chapter: Chapter]
  delete: [chapter: Chapter]
  renameVolume: [volume: number, title: string]
  deleteVolume: [volume: number]
  createChapterInVolume: [volume: number]
  placeChapter: [chapter: Chapter, volume: number | null]
  reorderChapter: [chapter: Chapter, position: number]
}>()
const query = defineModel<string>('query', { default: '' })
const list = ref<HTMLElement | null>(null)
const expandedGroups = ref(new Set<string>())
const projected = computed(() => projectChapterTree(props.chapters, query.value))
const groups = computed(() => projectChapterVolumeGroups(projected.value.items, props.volumes, props.placements))
const allGroups = computed(() => projectChapterVolumeGroups(props.chapters, props.volumes, props.placements))
const grouped = computed(() => props.volumes.length > 0)
// 只有当前正在写的卷高亮；其余分卷保持纸面色，避免整列都是同一种强调色。
const selectedVolume = computed(() => props.placements.find(item => item.chapterId === props.selectedId)?.volume ?? null)

watch(query, () => {
  void revealCurrentChapter()
})
watch(() => [props.chapters, props.selectedId, props.volumes, props.placements] as const, () => {
  const selectedGroup = allGroups.value.find((group) => group.chapters.some((chapter) => chapter.id === props.selectedId))
    ?? allGroups.value[0]
  if (selectedGroup && grouped.value) {
    expandedGroups.value = new Set([...expandedGroups.value, selectedGroup.key])
  }
  void revealCurrentChapter()
}, { immediate: true, deep: true, flush: 'post' })

function volumeLabel(group: ChapterTreeGroup) {
  return group.volume === null ? group.title : `第 ${group.volume} 卷 · ${group.title}`
}

function groupIsOpen(group: ChapterTreeGroup) {
  // 未归卷的章节没有卷名可折叠，始终直接列出。
  return group.volume === null || !grouped.value || Boolean(query.value.trim()) || expandedGroups.value.has(group.key)
}

function groupIsSelected(group: ChapterTreeGroup) {
  return group.volume !== null && group.volume === selectedVolume.value
}

function toggleGroup(group: ChapterTreeGroup) {
  const next = new Set(expandedGroups.value)
  next.has(group.key) ? next.delete(group.key) : next.add(group.key)
  expandedGroups.value = next
}

function chooseChapter(chapter: Chapter) {
  if (chapter.id !== props.selectedId) emit('select', chapter)
}

async function revealCurrentChapter() {
  await nextTick()
  list.value?.querySelector<HTMLElement>('[aria-current="page"]')?.scrollIntoView({ block: 'nearest' })
}

type TreeMenu =
  | { kind: 'volume'; volume: number }
  | { kind: 'chapter'; chapter: Chapter }
const menu = ref<TreeMenu | null>(null)
const menuRef = ref<InstanceType<typeof UiMenu> | null>(null)
const editingVolume = ref<number | null>(null)

function openVolumeMenu(event: MouseEvent, group: ChapterTreeGroup) {
  if (!grouped.value || group.volume === null) return
  event.preventDefault()
  menu.value = { kind: 'volume', volume: group.volume }
  void menuRef.value?.show({ kind: 'point', x: event.clientX, y: event.clientY })
}

function openChapterMenu(event: MouseEvent, chapter: Chapter) {
  if (!props.deletable) return
  event.preventDefault()
  menu.value = { kind: 'chapter', chapter }
  void menuRef.value?.show({ kind: 'point', x: event.clientX, y: event.clientY })
}

function closeMenu() { menu.value = null }

const menuItems = computed<UiMenuItem[]>(() => {
  const target = menu.value
  if (target?.kind === 'volume') {
    return [
      { key: 'create', label: '在本卷新建章节', icon: 'plus', description: '建立正文并自动选中', testId: 'chapter-tree-menu-create' },
      { key: 'rename', label: '重命名本卷', icon: 'nav-manuscript', testId: 'chapter-tree-menu-rename-volume' },
      { key: 'delete', label: '移入最近删除', icon: 'trash', danger: true, testId: 'chapter-tree-menu-delete-volume' }
    ]
  }
  if (target?.kind === 'chapter') {
    const chapter = target.chapter
    const index = props.chapters.findIndex(item => item.id === chapter.id)
    const currentVolume = props.placements.find(item => item.chapterId === chapter.id)?.volume ?? null
    return [
      { key: 'rename', label: '打开并编辑正文', icon: 'manuscript', description: '标题和正文都可直接修改', testId: 'chapter-tree-menu-open-chapter' },
      ...props.volumes.map(volume => ({ key: `place:${volume.volume}`, label: `移入第 ${volume.volume} 卷 · ${volume.title}`, icon: 'folder', disabled: currentVolume === volume.volume || props.orderLocked, testId: `chapter-tree-menu-place-${volume.volume}` })),
      { key: 'place:unassigned', label: '设为待归卷', icon: 'folder', disabled: currentVolume === null || props.orderLocked, testId: 'chapter-tree-menu-unassigned' },
      { key: 'up', label: '上移一章', icon: 'arrow', disabled: props.orderLocked || index <= 0 || Boolean(query.value.trim()), testId: 'chapter-tree-menu-up' },
      { key: 'down', label: '下移一章', icon: 'arrow', disabled: props.orderLocked || index < 0 || index >= props.chapters.length - 1 || Boolean(query.value.trim()), testId: 'chapter-tree-menu-down' },
      { key: 'delete', label: '移到回收站', icon: 'trash', danger: true, testId: 'chapter-tree-menu-delete' }
    ]
  }
  return []
})

function onMenuSelect(key: string) {
  const target = menu.value
  closeMenu()
  menuRef.value?.close()
  if (!target) return
  if (target.kind === 'volume') {
    if (key === 'create') emit('createChapterInVolume', target.volume)
    if (key === 'rename') void editVolume(target.volume)
    if (key === 'delete') emit('deleteVolume', target.volume)
    return
  }
  if (key === 'rename') emit('select', target.chapter)
  if (key.startsWith('place:')) emit('placeChapter', target.chapter, key === 'place:unassigned' ? null : Number(key.slice('place:'.length)))
  if (key === 'up' || key === 'down') {
    const index = props.chapters.findIndex(item => item.id === target.chapter.id)
    const position = target.chapter.position + (key === 'up' ? -1 : 1)
    if (index >= 0) emit('reorderChapter', target.chapter, position)
  }
  if (key === 'delete') emit('delete', target.chapter)
}

async function editVolume(volume: number) {
  editingVolume.value = volume
  await nextTick()
  list.value?.querySelector<HTMLInputElement>('.chapter-volume-rename input')?.focus()
}

function renameEditing(title: string) {
  const volume = editingVolume.value
  editingVolume.value = null
  if (volume !== null) emit('renameVolume', volume, title)
}

watch(() => props.volumes, (next, previous) => {
  if (editingVolume.value === null) return
  const before = previous.find(volume => volume.volume === editingVolume.value)?.title
  const after = next.find(volume => volume.volume === editingVolume.value)?.title
  if (before !== after) editingVolume.value = null
})
</script>

<template>
  <section ref="list" class="chapter-tree-list" data-testid="chapter-tree-window" :data-rendered-count="projected.items.length" :data-total-count="projected.total">
    <label v-if="!externalSearch" class="chapter-tree-search">
      <span>查找章节</span>
      <input v-assist-field="{ id: 'ChapterTreeList.query', read: () => query, write: (value: unknown) => { query = String(value) } }" v-model="query" type="search" data-testid="chapter-tree-search" placeholder="章名或第 X 章" autocomplete="off" />
      <small v-if="query.trim()">{{ projected.total }} 项</small>
    </label>
    <article v-for="group in groups" :key="group.key" class="chapter-volume-group" :class="{ 'is-selected': groupIsSelected(group), 'is-renaming': editingVolume === group.volume, 'is-unassigned': group.volume === null }" :data-volume="group.volume ?? 'unassigned'" @contextmenu="openVolumeMenu($event, group)">
      <div v-if="grouped && editingVolume === group.volume" class="chapter-volume-rename">
        <OutlineVolumeName explicit-save :volume="group.volume ?? 0" :title="group.title" @rename="renameEditing" @cancel="editingVolume = null" />
        <button type="button" aria-label="取消修改卷名" @click="editingVolume = null">×</button>
      </div>
      <button v-else-if="grouped && group.volume !== null" class="chapter-volume-toggle" type="button" :aria-expanded="groupIsOpen(group)" :aria-label="`${groupIsOpen(group) ? '收起' : '展开'}${volumeLabel(group)}（右键重命名或删除本卷）`" :title="`${volumeLabel(group)}（右键重命名或删除）`" @click="toggleGroup(group)">
        <StudioIcon name="chevron-right" :size="14" />
        <b :title="volumeLabel(group)">{{ volumeLabel(group) }}</b>
        <small>{{ group.chapters.length }} 章</small>
      </button>
      <div class="chapter-volume-fold" :class="{ 'is-open': groupIsOpen(group) }" :aria-hidden="!groupIsOpen(group)" :inert="!groupIsOpen(group) || undefined">
      <div class="chapter-volume-children">
        <div v-for="chapter in group.chapters" :key="chapter.id" class="chapter-tree-row-shell" :class="{ selected: selectedId === chapter.id }" @contextmenu="openChapterMenu($event, chapter)">
          <button class="tree-item chapter-tree-row" :class="{ selected: selectedId === chapter.id }" type="button" :title="`第 ${chapter.position} 章 · ${selectedId === chapter.id ? selectedTitle : chapter.title} · ${chapter.word_count.toLocaleString()} 字`" :aria-label="`第 ${chapter.position} 章，${selectedId === chapter.id ? selectedTitle : chapter.title}，${chapter.word_count.toLocaleString()} 字${selectedId === chapter.id ? '，当前编辑' : ''}`" :aria-current="selectedId === chapter.id ? 'page' : undefined" @click="chooseChapter(chapter)">
            <span class="chapter-no">第{{ chapter.position }}章</span>
            <b class="chapter-row-title">{{ selectedId === chapter.id ? selectedTitle : chapter.title }}</b>
            <small class="archive-chapter-meta">{{ chapter.word_count.toLocaleString() }}字</small>
          </button>
        </div>
      </div>
      </div>
    </article>
    <div v-if="!projected.items.length" class="tree-empty">{{ chapters.length ? '没有匹配的章节' : '还没有章节' }}</div>
    <UiMenu ref="menuRef" :items="menuItems" aria-label="目录行操作" @select="onMenuSelect" />
  </section>
</template>

<style scoped>
.chapter-volume-fold{display:grid;grid-template-rows:0fr;opacity:0;transition:grid-template-rows 220ms cubic-bezier(.2,.8,.2,1),opacity 160ms ease}
.chapter-volume-fold.is-open{grid-template-rows:1fr;opacity:1}
.chapter-volume-fold>.chapter-volume-children{min-height:0;overflow:hidden}
.chapter-volume-fold:not(.is-open){pointer-events:none}
@media(prefers-reduced-motion:reduce){.chapter-volume-fold{transition:none}}
/* 右键菜单贴在鼠标处：脱离浮窗的层叠与裁剪，用视口坐标定位。 */
</style>
