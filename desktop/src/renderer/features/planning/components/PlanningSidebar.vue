<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import StudioIcon from '../../../ui/StudioIcon.vue'
import UiMenu, { type UiMenuItem } from '../../../ui/UiMenu.vue'
import OutlineVolumeName from './OutlineVolumeName.vue'
import { matchesPlanningSearch, type PlanningChapter } from '../services/planning-directory'
import type { DeletedOutlineVolume, DeletedPlannedChapter } from '../../../../contracts/planning/types'
import '../../../assets/planning.css'

const props = defineProps<{
  section?: string
  bookKey: string
  activeLeaf?: string
  mode: string
  selectedVolume: number | null
  selectedChapter: number | null
  volumes: { volume: number; title: string }[]
  draftVolumes?: Array<{ order: number; title: string }>
  chapters: PlanningChapter[]
  loading: string
  error: string
  disabled?: boolean
  deletedVolumes?: DeletedOutlineVolume[]
  deletedPlannedChapters?: DeletedPlannedChapter[]
}>()
const emit = defineEmits<{
  navigate: [leaf: string]
  volume: [id: number]
  chapter: [chapter: PlanningChapter]
  renameVolume: [volume: number, title: string]
  createVolume: []
  createChapter: [volume?: number]
  recovery: []
  retry: []
  deleteVolume: [volume: number]
  deleteChapter: [chapter: PlanningChapter]
  restoreVolume: [volume: number]
  restorePlannedChapter: [chapterId: number]
}>()
const pendingDelete = ref('')
const askDelete = (key: string) => { pendingDelete.value = key }
const cancelDelete = () => { pendingDelete.value = '' }
function confirmDeleteVolume(volume: number) {
  pendingDelete.value = ''
  emit('deleteVolume', volume)
}
function confirmDeleteChapter(chapter: PlanningChapter) {
  pendingDelete.value = ''
  emit('deleteChapter', chapter)
}
type ContextMenu = { kind: 'volume' | 'chapter'; id: number }
const menu = ref<ContextMenu | null>(null)
const menuRef = ref<InstanceType<typeof UiMenu> | null>(null)
function openMenu(event: MouseEvent, kind: ContextMenu['kind'], id: number) {
  if (props.disabled) return
  menu.value = { kind, id }
  void menuRef.value?.show({ kind: 'point', x: event.clientX, y: event.clientY })
}
function closeMenu() { menu.value = null }
const menuItems = computed<UiMenuItem[]>(() => {
  const target = menu.value
  if (target?.kind === 'volume') return [
    { key: 'open', label: '打开本卷卷纲', icon: 'outline', description: '进入本卷目标、冲突与结尾', testId: 'planning-menu-open-volume' },
    { key: 'create', label: '新建章节并写章纲', icon: 'plus', description: '建立下一章，再补写章纲', testId: 'planning-menu-create-chapter' },
    { key: 'rename', label: '重命名本卷', icon: 'nav-manuscript', testId: 'planning-menu-rename-volume' },
  ]
  const chapter = target ? props.chapters.find(item => item.id === target.id) : null
  return [
    { key: 'open', label: chapter?.plannedOnly ? '打开本章章纲' : '打开正文', icon: chapter?.plannedOnly ? 'outline' : 'manuscript', description: chapter?.plannedOnly ? '继续完善这条独立章纲' : '进入正文编辑器', testId: 'planning-menu-open-chapter' },
  ]
})
function onMenuSelect(key: string) {
  const target = menu.value
  closeMenu()
  menuRef.value?.close()
  if (!target) return
  if (target.kind === 'volume') {
    if (key === 'open') emit('volume', target.id)
    if (key === 'create') emit('createChapter', target.id)
    if (key === 'rename') void editVolume(target.id)
    return
  }
  const chapter = props.chapters.find(item => item.id === target.id)
  if (!chapter) return
  if (key === 'open') emit('chapter', chapter)
}
const outlineTrashCount = computed(() => (props.deletedVolumes?.length || 0) + (props.deletedPlannedChapters?.length || 0))
const host = ref<HTMLElement | null>(null)
const query = ref('')
const editingVolume = ref<number | null>(null)
async function editVolume(volume: number) {
  editingVolume.value = volume
  await nextTick()
  host.value?.querySelector<HTMLInputElement>('.planning-volume-edit input')?.focus()
}
function commitVolumeRename(volume: number, title: string) {
  emit('renameVolume', volume, title)
  editingVolume.value = null
}
watch(() => props.volumes, (next, previous) => {
  if (editingVolume.value !== null && next.find(v => v.volume === editingVolume.value)?.title !== previous.find(v => v.volume === editingVolume.value)?.title) editingVolume.value = null
})
watch(() => props.bookKey, () => { editingVolume.value = null })
const openGroups = ref(['total', 'volume', 'chapter'])
const openVolumes = ref<number[]>([])
const toggleGroup = (key: string) => { openGroups.value = openGroups.value.includes(key) ? openGroups.value.filter(item => item !== key) : [...openGroups.value, key] }
const toggleVolume = (key: number) => { openVolumes.value = openVolumes.value.includes(key) ? openVolumes.value.filter(item => item !== key) : [...openVolumes.value, key] }
// 卷名候选尚未采用为正式分卷时，目录仍要显示作者刚生成的卷名，否则左侧会只剩总纲。
const catalogVolumes = computed(() => props.volumes.length
  ? props.volumes
  : (props.draftVolumes || []).map(volume => ({ volume: volume.order, title: volume.title })))
const visibleVolumes = computed(() => catalogVolumes.value.filter(volume => matchesPlanningSearch(query.value, `第${volume.volume}卷`, volume.title)))
const visibleChapters = computed(() => props.chapters.filter(chapter => matchesPlanningSearch(query.value,
  `第${chapter.position}章`, chapter.title, chapter.volume ? `第${chapter.volume}卷` : '待归卷', props.volumes.find(volume => volume.volume === chapter.volume)?.title)))
const chapterGroups = computed(() => props.volumes.map(volume => ({ ...volume, chapters: visibleChapters.value.filter(chapter => chapter.volume === volume.volume) })).filter(volume => !query.value || volume.chapters.length))
const unassigned = computed(() => visibleChapters.value.filter(chapter => !chapter.volume))
const searchLabel = computed(() => props.section === 'volume' ? '搜索卷纲' : props.section === 'chapter' ? '搜索章纲' : '搜索全部大纲')
const searchPlaceholder = computed(() => props.section === 'volume' ? '查找卷名' : props.section === 'chapter' ? '查找章节' : '查找大纲、卷名、章节')
const hasSearchResults = computed(() => {
  if (props.section === 'volume') return visibleVolumes.value.length > 0
  if (props.section === 'chapter') return visibleChapters.value.length > 0
  return visibleVolumes.value.length > 0 || visibleChapters.value.length > 0 || matchesPlanningSearch(query.value, '全书总纲')
})
watch(() => props.section, () => { query.value = '' })
const isChapter = (chapter: PlanningChapter) => props.selectedChapter === chapter.id && props.mode === (chapter.plannedOnly ? 'plannedChapter' : 'chapter') && props.activeLeaf === 'chapter-outline'
watch(() => props.bookKey, () => { query.value = ''; openGroups.value = ['total', 'volume', 'chapter']; openVolumes.value = [] })
watch(() => [props.mode, props.selectedChapter, props.selectedVolume, props.activeLeaf, props.chapters, query.value] as const, async () => {
  const volume = props.mode === 'chapter' || props.mode === 'plannedChapter' ? props.chapters.find(chapter => chapter.id === props.selectedChapter)?.volume : props.selectedVolume
  if (volume && !openVolumes.value.includes(volume)) openVolumes.value = [...openVolumes.value, volume]
  await nextTick()
  host.value?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: 'nearest' })
}, { immediate: true })
</script>

<template>
  <aside ref="host" class="planning-sidebar" aria-label="谋篇目录">
    <div class="planning-toolbar">
      <label class="planning-search"><StudioIcon name="search" :size="15"/><input v-assist-field="{ id: 'AppShell.outlineChapterSearch', read: () => query, write: value => { query = String(value) } }" v-model="query" type="search" :placeholder="searchPlaceholder" :aria-label="searchLabel"></label>
      <button v-if="section" type="button" class="planning-add" :disabled="disabled" :aria-label="section === 'chapter' ? '新建章节并写章纲' : '新建卷'" :title="section === 'chapter' ? '新建章节，同时加入书稿目录' : '新建卷'" @click="section === 'chapter' ? emit('createChapter') : emit('createVolume')"><StudioIcon name="plus" :size="15"/></button>
    </div>
    <nav class="planning-directory" aria-label="大纲文档">
      <section v-if="!section" class="planning-group">
        <header><button type="button" :aria-expanded="openGroups.includes('total')" @click="toggleGroup('total')"><StudioIcon name="chevron-right" :size="13"/><StudioIcon name="folder" :size="16"/><b>总纲</b></button></header>
        <button v-if="openGroups.includes('total') && matchesPlanningSearch(query, '全书总纲')" type="button" class="planning-document" data-nav-leaf="total-outline" :aria-current="activeLeaf === 'total-outline' ? 'page' : undefined" @click="emit('navigate', 'total-outline')"><StudioIcon name="outline" :size="15"/><span>全书总纲</span></button>
      </section>
      <section v-if="!section || section === 'volume'" class="planning-group">
        <header v-if="!section"><button type="button" :aria-expanded="openGroups.includes('volume')" @click="toggleGroup('volume')"><StudioIcon name="chevron-right" :size="13"/><StudioIcon name="folder" :size="16"/><b>卷纲</b></button><button type="button" class="planning-add" :disabled="disabled" aria-label="新建卷" title="新建卷" @click="emit('createVolume')"><StudioIcon name="plus" :size="15"/></button></header>
        <div v-if="!section || openGroups.includes('volume')">
          <template v-for="volume in visibleVolumes" :key="volume.volume">
            <div class="planning-volume-row" @contextmenu.prevent="openMenu($event, 'volume', volume.volume)">
              <div v-if="editingVolume === volume.volume" class="planning-volume-edit"><OutlineVolumeName explicit-save :volume="volume.volume" :title="volume.title" @rename="commitVolumeRename(volume.volume, $event)" @cancel="editingVolume = null"/></div>
              <template v-else><button type="button" class="planning-document" :data-testid="`planning-volume-${volume.volume}`" :title="`第 ${volume.volume} 卷 · ${volume.title}（右键重命名或删除）`" :aria-current="activeLeaf === 'volume-outline' && selectedVolume === volume.volume && mode === 'volume' ? 'page' : undefined" @click="emit('volume', volume.volume)"><i>{{ volume.volume }}</i><span>{{ volume.title }}</span></button><template v-if="pendingDelete === `volume:${volume.volume}`"><button type="button" class="planning-row-confirm" :disabled="disabled" @click="confirmDeleteVolume(volume.volume)">确认删除</button><button type="button" class="planning-row-cancel" @click="cancelDelete">取消</button></template></template>
            </div>
          </template>
          <p v-if="!catalogVolumes.length" class="planning-empty"><button type="button" :disabled="disabled" @click="emit('createVolume')">建立第一卷</button></p>
        </div>
      </section>
      <!-- <section v-if="!section || section === 'chapter'" class="planning-group">
        <header v-if="!section"><button type="button" :aria-expanded="openGroups.includes('chapter')" @click="toggleGroup('chapter')"><StudioIcon name="chevron-right" :size="13"/><StudioIcon name="folder" :size="16"/><b>章纲</b></button><button type="button" class="planning-add" :disabled="disabled" aria-label="新建章节并写章纲" title="新建章节，同时加入书稿目录" @click="emit('createChapter')"><StudioIcon name="plus" :size="15"/></button></header>
        <div v-if="!section || openGroups.includes('chapter')">
          <section v-for="volume in chapterGroups" :key="volume.volume" class="planning-chapter-group">
            <button type="button" class="planning-volume-folder" :aria-expanded="Boolean(query) || openVolumes.includes(volume.volume)" @click="toggleVolume(volume.volume)"><StudioIcon name="chevron-right" :size="12"/><span :title="volume.title">第 {{ volume.volume }} 卷 · {{ volume.title }}</span><small>{{ volume.chapters.length }}</small></button>
            <div v-if="query || openVolumes.includes(volume.volume)">
              <div v-for="chapter in volume.chapters" :key="chapter.id" class="planning-chapter-row" @contextmenu.prevent="openMenu($event, 'chapter', chapter.id)">
                <button type="button" class="planning-document planning-chapter" :data-testid="chapter.plannedOnly ? `open-planned-chapter-${chapter.id}` : `planning-chapter-${chapter.id}`" :title="`第 ${chapter.position} 章 · ${chapter.title}${chapter.plannedOnly ? ' · 正文未写' : ''}`" :aria-current="isChapter(chapter) ? 'page' : undefined" @click="emit('chapter', chapter)"><i>{{ chapter.position }}</i><span>{{ chapter.title }}</span><small v-if="chapter.plannedOnly">纲</small></button>
                <template v-if="pendingDelete === `chapter:${chapter.id}`"><button type="button" class="planning-row-confirm" :disabled="disabled" @click="confirmDeleteChapter(chapter)">确认删除</button><button type="button" class="planning-row-cancel" @click="cancelDelete">取消</button></template>
              </div>
              <p v-if="!volume.chapters.length" class="planning-empty">本卷还没有章节。</p>
            </div>
          </section>
          <p v-if="unassigned.length" class="planning-unassigned">待归卷 <span>{{ unassigned.length }}</span></p>
          <div v-for="chapter in unassigned" :key="chapter.id" class="planning-chapter-row" @contextmenu.prevent="openMenu($event, 'chapter', chapter.id)">
            <button type="button" class="planning-document planning-chapter" :data-testid="chapter.plannedOnly ? `open-planned-chapter-${chapter.id}` : `planning-chapter-${chapter.id}`" :title="`第 ${chapter.position} 章 · ${chapter.title}`" :aria-current="isChapter(chapter) ? 'page' : undefined" @click="emit('chapter', chapter)"><i>{{ chapter.position }}</i><span>{{ chapter.title }}</span><small v-if="chapter.plannedOnly">纲</small></button>
            <template v-if="pendingDelete === `chapter:${chapter.id}`"><button type="button" class="planning-row-confirm" :disabled="disabled" @click="confirmDeleteChapter(chapter)">确认删除</button><button type="button" class="planning-row-cancel" @click="cancelDelete">取消</button></template>
          </div>
          <p v-if="!chapters.length" class="planning-empty"><button type="button" :disabled="disabled" @click="emit('createChapter')">新建章节并写章纲</button></p>
        </div>
      </section> -->
      <p v-if="query && !hasSearchResults" class="planning-empty" role="status">没有找到对应大纲，试试卷名或章号。</p>
    </nav>
    <div v-if="loading || error" class="planning-feedback" :role="error ? 'alert' : 'status'"><span>{{ error || loading }}</span><button v-if="error" type="button" @click="emit('retry')">重试打开</button></div>
    <UiMenu ref="menuRef" :items="menuItems" aria-label="大纲行操作" @select="onMenuSelect" />
  </aside>
</template>
