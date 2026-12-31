<script setup lang="ts">
import { childrenForParent } from '../../library/services/workspace-navigation'
import StudioIcon from '../../../ui/StudioIcon.vue'
import '../../../assets/chronicle.css'

defineProps<{ activeLeaf?: string }>()
const emit = defineEmits<{ navigate: [id: string] }>()
const pages = childrenForParent('chronicle')
const subtitles: Record<string, string> = { 'event-timeline': '正文实际发生', 'world-map': '按地点查看' }
</script>

<template>
  <aside class="chronicle-sidebar" aria-label="纪事导航">
    <div class="chronicle-sidebar-title"><h2>纪事</h2><small>STORY ARCHIVE</small></div>
    <nav aria-label="纪事主视图">
      <button v-for="page in pages.filter(item => !item.auxiliary)" :key="page.id" type="button" :aria-current="activeLeaf === page.id ? 'page' : undefined" :data-testid="`timeline-mode-${page.target.timelineMode}`" @click="emit('navigate', page.id)">
        <i class="archive-index-mark" aria-hidden="true"></i><span><b>{{ page.label }}</b><small>{{ subtitles[page.id] }}</small></span><StudioIcon name="chevron-right" :size="13"/>
      </button>
    </nav>
    <nav class="chronicle-sidebar-tools" aria-label="辅助视图"><p>辅助视图</p>
      <button v-for="page in pages.filter(item => item.auxiliary)" :key="page.id" type="button" :title="page.description" :aria-current="activeLeaf === page.id ? 'page' : undefined" :data-testid="`timeline-mode-${page.target.timelineMode}`" @click="emit('navigate', page.id)"><StudioIcon :name="page.icon" :size="16"/><span>{{ page.label }}</span><span aria-hidden="true">↗</span></button>
    </nav>
    <footer><span aria-hidden="true">—</span><span class="archive-footer-mark" aria-hidden="true"></span></footer>
  </aside>
</template>
