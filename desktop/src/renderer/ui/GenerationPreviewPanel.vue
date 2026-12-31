<script setup lang="ts">
import type { FoundationGenerationPreview } from '../../contracts/worldbuilding/types'

defineProps<{ preview: FoundationGenerationPreview | null; label: string }>()
</script>

<template>
  <section v-if="preview?.transport === 'stream' && preview.content" class="generation-preview" aria-live="off" data-testid="generation-inline-preview">
    <header><strong>{{ label }} · 只读生成预览</strong><small>生成完成并校验后才会进入正式内容</small></header>
    <pre>{{ preview.content }}</pre>
  </section>
</template>

<style scoped>
.generation-preview { display:grid; gap:10px; min-width:0; max-height:45vh; overflow:auto; padding:16px; border:1px solid var(--border); border-radius:12px; background:var(--surface-raised); }
.generation-preview header { display:flex; flex-wrap:wrap; align-items:baseline; gap:8px 16px; }
.generation-preview small { color:var(--muted); }
.generation-preview pre { margin:0; white-space:pre-wrap; overflow-wrap:anywhere; font:inherit; user-select:text; }
</style>
