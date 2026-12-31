<script setup lang="ts">
import StudioIcon from '../../../ui/StudioIcon.vue'

const emit = defineEmits<{ import: []; video: []; close: [] }>()
</script>

<template>
  <header class="inspiration-header knowledge-library-header">
    <div class="knowledge-library-title">
      <div>
        <h1>资料与灵感库</h1>
        <small>支持 TXT / Markdown / DOCX 原文入库与 B站 / 抖音剧情提取</small>
      </div>
    </div>
    <div class="inspiration-header-actions">
      <button type="button" class="inspiration-primary" @click="emit('import')"><StudioIcon name="folder" :size="15" />导入小说</button>
      <button type="button" @click="emit('video')"><StudioIcon name="spark" :size="15" />从视频提取</button>
    </div>
  </header>
</template>
