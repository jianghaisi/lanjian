<script setup lang="ts">
import { computed } from 'vue'
import { NOVEL_GENRES, type NovelGenreId } from '../../../../contracts/inspiration/genres'
import type { InspirationSource } from '../../../../contracts/inspiration/types'

const props = defineProps<{
  sources: InspirationSource[]
  kind: string
  genre: NovelGenreId | ''
  channel?: '' | 'male' | 'female'
  platform: '' | 'bilibili' | 'douyin'
  classificationReady: boolean
  genreCount: (id: NovelGenreId) => number
}>()
const emit = defineEmits<{
  kind: [value: string]
  genre: [value: NovelGenreId | '']
  channel: [value: '' | 'male' | 'female']
  platform: [value: '' | 'bilibili' | 'douyin']
}>()
const VIDEO_PLATFORMS = [{ id: 'bilibili', label: 'B站' }, { id: 'douyin', label: '抖音' }] as const
const CHANNEL_TABS = [
  { id: '', label: '全部' },
  { id: 'male', label: '男频' },
  { id: 'female', label: '女频' }
] as const

const visibleGenres = computed(() => {
  if (props.channel === 'male') return NOVEL_GENRES.filter((item) => item.channel === 'male')
  if (props.channel === 'female') return NOVEL_GENRES.filter((item) => item.channel === 'female' || item.id === 'romance')
  return NOVEL_GENRES
})
</script>

<template>
  <aside class="inspiration-sidebar knowledge-library-sidebar" aria-label="资料分类">
    <div class="knowledge-sidebar-heading">
      <h2>资料分类</h2>
    </div>
    <nav aria-label="知识库筛选">
      <button type="button" :aria-pressed="!kind" :class="{ selected: !kind }" @click="emit('kind', '')">
        <span>全部资料</span><b>{{ sources.length }}</b>
      </button>
      <button type="button" :aria-pressed="kind === 'novel' && !genre && !channel" :class="{ selected: kind === 'novel' && !genre && !channel }" @click="emit('kind', 'novel'); emit('channel', ''); emit('genre', '')">
        <span>参考小说</span><b>{{ sources.filter(source => source.kind === 'novel').length }}</b>
      </button>
      <button type="button" :aria-pressed="kind === 'video'" :class="{ selected: kind === 'video' }" @click="emit('kind', 'video')">
        <span>视频资料</span><b>{{ sources.filter(source => source.kind === 'video').length }}</b>
      </button>
    </nav>

    <template v-if="kind === 'novel'">
      <div class="inspiration-channel-filter" role="group" aria-label="小说频道" data-testid="inspiration-channel-filter">
        <button
          v-for="tab in CHANNEL_TABS"
          :key="tab.id || 'all'"
          type="button"
          :aria-pressed="(channel ?? '') === tab.id"
          :class="{ selected: (channel ?? '') === tab.id }"
          :disabled="!classificationReady"
          @click="emit('channel', tab.id)"
        >
          {{ tab.label }}
        </button>
      </div>
      <nav aria-label="小说题材">
        <button v-for="item in visibleGenres" :key="item.id" type="button" :aria-pressed="genre === item.id" :class="{ selected: genre === item.id }" :disabled="!classificationReady" @click="emit('genre', item.id)">
          <span>{{ item.label }}</span><b>{{ classificationReady ? genreCount(item.id) : '—' }}</b>
        </button>
      </nav>
    </template>
    <template v-else-if="kind === 'video'">
      <div class="inspiration-rule" />
      <div class="knowledge-sidebar-heading knowledge-sidebar-subheading">
        <h3>视频平台</h3>
      </div>
      <nav aria-label="视频平台">
        <button type="button" :aria-pressed="!platform" :class="{ selected: !platform }" @click="emit('platform', '')"><span>全部</span><b>{{ sources.filter(source => source.kind === 'video').length }}</b></button>
        <button v-for="item in VIDEO_PLATFORMS" :key="item.id" type="button" :aria-pressed="platform === item.id" :class="{ selected: platform === item.id }" @click="emit('platform', item.id)"><span>{{ item.label }}</span><b>{{ sources.filter(source => source.kind === 'video' && source.platform === item.id).length }}</b></button>
      </nav>
    </template>

  </aside>
</template>
