<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { libraryClient } from '../services/library-client'
import type { ProjectSummary } from '../../../../contracts'
import { workspaceCreationNavigation, type WorkspaceNavigationLeaf } from '../services/workspace-navigation'
import StudioHomeModule from './StudioHomeModule.vue'
import { studioHomeArtwork } from './studio-home-artwork'
import wordmark from '../../../assets/floating-studio/home-v2/wordmark.png'
import BookHomeReading from './BookHomeReading.vue'
import BookHomeSynopsis from './BookHomeSynopsis.vue'
import type { QuickChapter } from '../../manuscript/services/quick-chapter-search'
import '../../../assets/studio-book-home.css'

const props = defineProps<{ project: ProjectSummary; wordCount: number; chapterCount: number; lastLeaf?: WorkspaceNavigationLeaf; synopsis?: string; chapters: QuickChapter[]; openChapter: (id: number) => Promise<boolean> }>()
defineEmits<{ navigate: [leaf: string] }>()
const lastEditedId = ref<number>(), recentError = ref(false)
watch(() => props.project.path, async (path, _, onCleanup) => {
  let stale = false
  onCleanup(() => { stale = true })
  lastEditedId.value = props.project.manuscript.lastEditedChapter?.id
  recentError.value = false
  try {
    const id = await libraryClient.recentChapter(path)
    if (!stale) lastEditedId.value = id
  } catch { if (!stale) recentError.value = true }
}, { immediate: true })
const modules = workspaceCreationNavigation.filter(group => group.id !== 'group')
const resume = computed(() => props.lastLeaf || modules[0]!.children[0]!)
const resumeGroup = computed(() => modules.find(group => group.children.some(leaf => leaf.id === resume.value.id)))
// A long title is set as two lines: a smaller opening line and a larger closing line, which
// gives the card a poster-like headline. The cut prefers a punctuation mark near the middle so
// the two halves still read as phrases; short titles stay on one line and are centred.
const TITLE_BREAKS = ['，', '。', '、', '！', '？', '：', '；', ',', '.', ' ', '·', '—']
const titleLines = computed(() => {
  const raw = props.project.title.trim()
  if (raw.length <= 10) return [raw]
  const ideal = Math.round(raw.length * .58)
  const low = Math.max(2, Math.round(raw.length * .35)), high = Math.min(raw.length - 2, Math.round(raw.length * .75))
  let cut = -1
  for (let index = low; index <= high; index++) {
    if (!TITLE_BREAKS.includes(raw[index - 1] ?? '')) continue
    if (cut < 0 || Math.abs(index - ideal) < Math.abs(cut - ideal)) cut = index
  }
  if (cut < 0) cut = ideal
  const head = raw.slice(0, cut).trim(), tail = raw.slice(cut).trim()
  return head && tail ? [head, tail] : [raw]
})
</script>

<template>
  <article class="book-home island-home" data-testid="book-home" aria-labelledby="book-home-title">
   <div class="island-home-page">

    <section class="island-home-hero">
      <!-- Left column: one paper overview card. The content column owns the whole card
           width and the resume note is its own full-width row under it. -->
      <div class="island-book-identity" data-testid="home-overview">
        <div class="island-book-identity-main">
          <header class="island-book-heading">
            <div class="island-book-title-slot">
              <h2 id="book-home-title" class="island-book-title" :class="{ 'is-two-line': titleLines.length > 1 }" :title="project.title"><span v-for="(line, index) in titleLines" :key="index" class="island-book-title-line" :class="titleLines.length > 1 ? (index === 0 ? 'is-primary' : 'is-secondary') : 'is-single'">{{ line }}</span></h2>
            </div>
            <p class="island-book-meta"><span>{{ project.genre || '未分类' }}</span><span>{{ chapterCount.toLocaleString('zh-CN') }} 章</span><span>{{ wordCount.toLocaleString('zh-CN') }} 字</span></p>
          </header>
          <!-- The studio wordmark sits right of the title row only; it never runs alongside the
               synopsis, which owns the full width of the row below. -->
          <img class="island-book-brand" :src="wordmark" alt="" draggable="false" aria-hidden="true" />
          <BookHomeSynopsis :key="project.path" :synopsis="synopsis" @definition="$emit('navigate', 'profile')" />
        </div>
        <button type="button" class="island-resume" data-testid="home-write" @click="$emit('navigate', resume.id)">
          <span class="island-resume-copy"><small><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h8l4 4v14H6zM14 3v5h4M9 12h6m-6 4h4" /></svg>{{ lastLeaf ? '上次工作' : '从这里开始' }}</small><b>{{ lastLeaf && resumeGroup ? `${resumeGroup.label} · ` : '' }}{{ resume.label }}</b></span>
          <strong class="island-resume-action">{{ lastLeaf ? '继续上次工作' : '完善作品' }}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h15m-6-6 6 6-6 6" /></svg></strong>
          <svg class="island-paperclip" viewBox="0 0 28 58" aria-hidden="true"><path d="M18 39V12a7 7 0 0 0-14 0v32a10 10 0 0 0 20 0V18M10 16v27a3 3 0 0 0 6 0V22" /></svg>
        </button>
      </div>
      <BookHomeReading class="island-home-reading" :key="project.path" :chapters="chapters" :last-edited-id="lastEditedId" :recent-error="recentError" :open-chapter="openChapter" @manuscript="$emit('navigate', 'chapters')" />
    </section>
    <nav class="island-home-modules" aria-label="作品功能">
      <StudioHomeModule v-for="group in modules" :key="group.id" :group="group" :artwork="studioHomeArtwork[group.id]!"
        @open="$emit('navigate', group.children[0]!.id)" />
    </nav>

   </div>
  </article>
</template>

