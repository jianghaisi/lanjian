<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { type QuickChapter } from '../../manuscript/services/quick-chapter-search'
import StudioIcon from '../../../ui/StudioIcon.vue'

const props = defineProps<{ chapters: QuickChapter[]; lastEditedId?: number; recentError?: boolean; openChapter: (id: number) => Promise<boolean> }>()
defineEmits<{ manuscript: [] }>()
const pending = ref<number | null>(null), error = ref('')
const chapterList = ref<HTMLElement | null>(null)
// Two real views of the same chapter list: the seven chapters around the last edit,
// or every chapter. Order is a separate, explicit choice; nothing else is fabricated.
const RECENT_WINDOW = 7
const mode = ref<'recent' | 'all'>('recent')
const order = ref<'asc' | 'desc'>('asc')
const ascending = computed(() => [...props.chapters].sort((left, right) => left.position - right.position))
const recentWindow = computed(() => {
  const list = ascending.value
  if (list.length <= RECENT_WINDOW) return list
  const index = list.findIndex(chapter => chapter.id === props.lastEditedId)
  const start = index < 0 ? 0 : Math.min(Math.max(index - Math.floor(RECENT_WINDOW / 2), 0), list.length - RECENT_WINDOW)
  return list.slice(start, start + RECENT_WINDOW)
})
const shownChapters = computed(() => {
  const list = mode.value === 'recent' ? recentWindow.value : ascending.value
  return order.value === 'asc' ? list : [...list].reverse()
})
// The list keeps its own scroll: the last edited chapter sits in the middle of the
// recent view, while the full list always starts at the first row of the current order
// (ascending → chapter 1, descending → the last chapter, since shownChapters is reversed).
function centerLastEdited() {
  const list = chapterList.value
  if (!list) return
  const row = Array.from(list.querySelectorAll<HTMLElement>('[data-chapter-id]'))
    .find(element => Number(element.dataset.chapterId) === props.lastEditedId)
  list.scrollTop = row
    ? list.scrollTop + row.getBoundingClientRect().top - list.getBoundingClientRect().top - (list.clientHeight - row.offsetHeight) / 2
    : 0
}
function scrollToStart() {
  const list = chapterList.value
  if (!list) return
  // shownChapters already holds the chosen order, so the top of the list is the start in both orders.
  list.scrollTop = 0
}
async function alignList() {
  await nextTick()
  if (mode.value === 'recent') centerLastEdited()
  else scrollToStart()
}
function setMode(next: 'recent' | 'all') { if (mode.value !== next) mode.value = next }
function toggleOrder() { order.value = order.value === 'asc' ? 'desc' : 'asc' }
watch([mode, order], () => { void alignList() }, { flush: 'post' })
watch([() => props.lastEditedId, () => props.chapters.map(chapter => chapter.id).join(',')], async (_, __, onCleanup) => {
  let stale = false
  onCleanup(() => { stale = true })
  await nextTick()
  // The full list never jumps on its own: only the recent view follows the last edit.
  if (!stale && mode.value === 'recent') centerLastEdited()
}, { immediate: true, flush: 'post' })
let disposed = false
// Re-centring on resize is a recent-view behaviour; the full list keeps the reader's position.
const listObserver = new ResizeObserver(() => { if (!disposed && mode.value === 'recent') centerLastEdited() })
watch(chapterList, (list, _, onCleanup) => {
  if (!list) return
  listObserver.observe(list)
  onCleanup(() => listObserver.unobserve(list))
}, { flush: 'post' })
onBeforeUnmount(() => { disposed = true; listObserver.disconnect() })
async function open(id: number) {
  if (pending.value !== null) return
  pending.value = id; error.value = ''
  try {
    if (!await props.openChapter(id) && !disposed) error.value = '暂未打开章节，请处理保存提示后重试。'
  } catch {
    if (!disposed) error.value = '章节读取失败，请稍后重试。'
  } finally { if (!disposed) pending.value = null }
}
</script>

<template>
  <aside class="home-reading" aria-label="正文章节">
    <section class="home-chapters" aria-labelledby="home-chapters-title">
      <header>
        <h2 id="home-chapters-title"><StudioIcon name="manuscript" :size="22"/>正文章节 <small>共 {{ chapters.length }} 章</small></h2>
        <div class="home-chapter-tools">
          <div class="home-chapter-modes" role="group" aria-label="章节范围">
            <button type="button" data-testid="home-chapter-mode-recent" :aria-pressed="mode === 'recent'" @click="setMode('recent')">最近编辑</button>
            <button type="button" data-testid="home-chapter-mode-all" :aria-pressed="mode === 'all'" @click="setMode('all')">全部章节</button>
          </div>
          <button type="button" class="home-chapter-order" data-testid="home-chapter-order" :aria-pressed="order === 'desc'" :aria-label="order === 'asc' ? '章节排序：正序，按下切换为倒序' : '章节排序：倒序，按下切换为正序'" @click="toggleOrder">{{ order === 'asc' ? '正序' : '倒序' }}</button>
          <button type="button" class="home-chapter-enter" @click="$emit('manuscript')">进入书稿 <span aria-hidden="true">↗</span></button>
        </div>
      </header>
      <nav ref="chapterList" class="home-chapter-list" aria-label="正文章节列表" data-testid="home-chapter-list" :aria-busy="pending !== null">
        <button v-for="chapter in shownChapters" :key="chapter.id" type="button" :disabled="pending !== null" :data-chapter-id="chapter.id" :class="{ 'is-recent': chapter.id === lastEditedId }" :aria-current="chapter.id === lastEditedId ? 'true' : undefined" :title="chapter.title" @click="open(chapter.id)">
          <span class="home-chapter-number">{{ String(chapter.position).padStart(2, '0') }}</span><span class="home-chapter-title">{{ chapter.title }}</span><small>{{ pending === chapter.id ? '打开中…' : chapter.id === lastEditedId ? '上次编辑' : `${chapter.wordCount.toLocaleString('zh-CN')} 字` }}</small><span aria-hidden="true">→</span>
        </button>
        <p v-if="!chapters.length" class="home-reading-empty">还没有正文章节，可以进入书稿开始整理。</p>
      </nav>
      <p v-if="recentError" class="home-chapter-error" role="status">最近编辑记录暂未更新，显示已知章节位置。</p>
      <p v-if="error" class="home-chapter-error" role="alert">{{ error }}</p>
    </section>
  </aside>
</template>

<style scoped>
/* Colours come from the same --home-* palette tokens as the overview card and the six
   stage entries in studio-book-home.css: paper surface, ink text, muted secondary text,
   --jade as the accent and --home-coral/--home-mint for the pressed and recent states.
   No theme-specific (and no hard-coded purple/cyan) colour lives here. */
.home-reading{height:100%;min-width:0;min-height:0;color:var(--home-ink)}
.home-chapters{display:flex;flex-direction:column;height:100%;min-height:0;padding:clamp(14px,1.5cqi,22px) clamp(14px,1.6cqi,24px) clamp(8px,.9cqi,12px);border:1px solid color-mix(in srgb,var(--home-edge) 82%,var(--home-ink));border-radius:15px;background-color:var(--home-paper);background-image:url('../../../assets/floating-studio/home-v2/paper-grain.svg');background-blend-mode:multiply;box-shadow:0 12px 28px color-mix(in srgb,var(--home-edge) 44%,transparent)}
.home-reading header{display:flex;flex:none;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px 12px;padding-bottom:10px;border-bottom:1px solid color-mix(in srgb,var(--home-edge) 60%,transparent)}
.home-reading h2{display:flex;align-items:center;gap:10px;margin:0;font:750 clamp(19px,1.7vw,25px)/1.4 var(--home-serif);color:inherit}
.home-reading h2 small{font:13px var(--home-sans);color:var(--home-muted)}
.home-chapter-tools{display:flex;flex-wrap:wrap;align-items:center;gap:8px;min-width:0}
.home-chapter-modes{display:inline-flex;padding:2px;border:1px solid color-mix(in srgb,var(--home-edge) 70%,transparent);border-radius:9px;background:color-mix(in srgb,var(--home-ink) 6%,transparent)}
.home-chapter-modes button{border:0;border-radius:7px;padding:3px 9px;background:transparent;color:var(--home-muted);font:600 13px/1.5 var(--home-sans);cursor:pointer}
/* The pressed segment shares the resume button's mint-on-paper recipe. */
.home-chapter-modes button[aria-pressed=true]{background:color-mix(in srgb,var(--home-mint) 72%,var(--home-paper));color:var(--home-ink)}
.home-chapter-order{border:1px solid color-mix(in srgb,var(--home-edge) 70%,transparent);border-radius:8px;padding:3px 10px;background:transparent;color:var(--home-muted);font:600 13px/1.5 var(--home-sans);cursor:pointer}
.home-chapter-order[aria-pressed=true]{border-color:color-mix(in srgb,var(--home-coral) 62%,transparent);color:color-mix(in srgb,var(--home-coral) 70%,var(--home-ink))}
.home-reading header .home-chapter-enter{flex:none;border:0;background:none;color:var(--jade);font:14px/1.6 var(--home-sans);cursor:pointer;padding:4px 0}
.home-chapter-list{flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:color-mix(in srgb,var(--jade) 34%,transparent) transparent}
.home-chapter-list::-webkit-scrollbar{width:9px}
.home-chapter-list::-webkit-scrollbar-thumb{border-radius:8px;background:color-mix(in srgb,var(--jade) 34%,transparent)}
.home-chapter-list::-webkit-scrollbar-track{background:transparent}
.home-chapter-list button{display:grid;grid-template-columns:32px minmax(0,1fr) auto 18px;align-items:center;gap:10px;width:100%;min-height:52px;padding:8px 10px;border:0;border-bottom:1px solid color-mix(in srgb,var(--home-edge) 60%,transparent);background:transparent;color:inherit;text-align:left;cursor:pointer;font:14px/1.5 var(--home-sans)}
.home-chapter-number{font:600 16px var(--home-serif);color:var(--jade);font-variant-numeric:tabular-nums}
.home-chapter-title{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.home-chapter-list small{font:12px var(--home-sans);color:var(--home-muted);white-space:nowrap}
.home-chapter-list button.is-recent{background:color-mix(in srgb,var(--home-mint) 46%,transparent);border:1px solid color-mix(in srgb,var(--home-mint) 78%,var(--home-edge));border-left:4px solid color-mix(in srgb,var(--home-mint) 60%,var(--jade));border-radius:7px;padding-left:7px}
.home-chapter-list button:enabled:is(:hover,:focus-visible){background:color-mix(in srgb,var(--home-mint) 32%,transparent);border-radius:7px}
.home-reading button:focus-visible{outline:2px solid var(--jade);outline-offset:2px}
.home-reading button:disabled{opacity:.6;cursor:wait}
.home-reading-empty{margin:16px 0;color:var(--home-muted);font:14px/1.9 var(--home-sans)}
.home-chapter-error{margin:8px 0;color:color-mix(in srgb,var(--home-coral) 70%,var(--home-ink));font:13px/1.6 var(--home-sans)}
@media(max-width:700px){.home-chapters{padding:18px}.home-reading h2{font-size:21px}}
</style>
