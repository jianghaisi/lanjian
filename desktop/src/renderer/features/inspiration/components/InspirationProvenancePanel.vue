<script setup lang="ts">
import type { ProjectSummary } from '../../../../contracts'
import type { InspirationCard, InspirationReadSource, InspirationSource } from '../../../../contracts/inspiration/types'
import StudioIcon from '../../../ui/StudioIcon.vue'
import InspirationSourceReader from './InspirationSourceReader.vue'
import { sourceLink, videoTime as duration } from '../utils/source-link'

defineProps<{
  selected: InspirationCard | null
  inspectedSource: InspirationSource | null
  activeSource: InspirationSource | null
  reading: InspirationReadSource | null
  readingBusy: boolean
  evidenceReading: InspirationReadSource | null
  projects: ProjectSummary[]
  modelValue: string
  busy: boolean
}>()
const emit = defineEmits<{
  close: []
  more: []
  inspect: [source: InspirationSource]
  prepareSelection: []
  'update:modelValue': [value: string]
}>()
</script>

<template>
  <aside v-if="(selected && activeSource) || inspectedSource" class="inspiration-provenance knowledge-provenance-panel" :aria-label="selected ? '情节与出处' : '完整来源'">
    <header>
      <div>
        <span class="knowledge-eyebrow">{{ selected ? 'TRACE / EVIDENCE' : 'SOURCE / ORIGINAL' }}</span>
        <small>{{ selected ? '沿着故事的来处' : '完整来源 · 随时回读' }}</small>
      </div>
      <button type="button" :aria-label="selected ? '关闭情节详情' : '关闭来源阅读'" @click="emit('close')"><StudioIcon name="close" :size="17" /></button>
    </header>
    <h2>{{ selected?.title || inspectedSource?.title }}</h2>
    <template v-if="selected">
      <p class="inspiration-narrative">{{ selected.narrative }}</p>
      <dl>
        <dt>冲突</dt><dd>{{ selected.conflict || '来源未明确' }}</dd>
        <dt>人物选择</dt><dd>{{ selected.choice || '来源未明确' }}</dd>
        <dt>结果与转折</dt><dd>{{ selected.outcome }} {{ selected.turn }}</dd>
        <dt>伏笔</dt><dd>{{ selected.foreshadowing || '来源未明确' }}</dd>
      </dl>
      <h3>原文依据</h3>
      <blockquote v-for="(e, index) in selected.evidence" :key="index">
        {{ e.quote }}
        <small>{{ evidenceReading?.segments.find(segment => segment.id === e.segmentId)?.title || '实际来源片段' }}<span v-if="evidenceReading?.segments.find(segment => segment.id === e.segmentId)?.startSeconds != null"> · {{ duration(evidenceReading?.segments.find(segment => segment.id === e.segmentId)?.startSeconds ?? null) }}—{{ duration(evidenceReading?.segments.find(segment => segment.id === e.segmentId)?.endSeconds ?? null) }}</span></small>
        <a v-if="evidenceReading?.source.platform === 'bilibili' && evidenceReading.segments.some(segment => segment.id === e.segmentId && segment.startSeconds !== null) && sourceLink(evidenceReading.source, evidenceReading.segments.find(segment => segment.id === e.segmentId)?.startSeconds)" :href="sourceLink(evidenceReading.source, evidenceReading.segments.find(segment => segment.id === e.segmentId)?.startSeconds)" target="_blank" rel="noopener noreferrer">查看对应视频片段 ↗</a>
      </blockquote>
      <p v-if="selected.stale" class="knowledge-warning" role="status">来源已更新，这张旧版本卡不能取用。</p>
      <label>收入哪本书<select :value="modelValue" aria-label="目标作品" @change="emit('update:modelValue', ($event.target as HTMLSelectElement).value)"><option value="">选择已有作品</option><option v-for="project in projects" :key="project.id" :value="project.id">{{ project.title }}</option></select></label>
      <button type="button" class="inspiration-primary" :disabled="busy || selected.stale || !modelValue" @click="emit('prepareSelection')">核对并收入素材</button>
      <details>
        <summary>阅读完整来源</summary>
        <InspirationSourceReader :reading="reading" :busy="readingBusy" @more="emit('more')" />
        <button v-if="!reading && !readingBusy && activeSource" type="button" @click="emit('inspect', activeSource)">重新读取来源</button>
      </details>
    </template>
    <template v-else-if="inspectedSource">
      <InspirationSourceReader :reading="reading" :busy="readingBusy" @more="emit('more')" />
      <button v-if="!reading && !readingBusy" type="button" @click="emit('inspect', inspectedSource!)">重新读取来源</button>
    </template>
  </aside>
</template>
