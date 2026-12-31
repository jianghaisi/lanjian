<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import type { OutlineHistoryEntry } from '../../../../contracts/planning/outlines-api'

const props = defineProps<{
  open: boolean; title: string; entries: OutlineHistoryEntry[]; loading: boolean; error: string; busy: boolean
}>()
const emit = defineEmits<{ close: []; restore: [id: string] }>()
const selectedId = ref('')
const closeButton = ref<HTMLButtonElement | null>(null)
const selected = computed(() => props.entries.find(item => item.id === selectedId.value) || props.entries[0] || null)
watch(() => props.open, open => { if (open) { selectedId.value = ''; void nextTick(() => closeButton.value?.focus()) } })
const copyText = () => { if (selected.value) void navigator.clipboard.writeText(selected.value.content).catch(() => {}) }
const labels: Record<string, string> = { manual: '手动保存', autosave: '自动保存', ai: '采用候选', restore: '恢复版本', legacy_import: '旧稿导入' }
</script>

<template>
  <div v-if="open" class="outline-history-backdrop" @click.self="emit('close')" @keydown.esc.stop.prevent="emit('close')">
    <section class="outline-history-dialog" role="dialog" aria-modal="true" aria-label="谋篇历史版本" data-testid="outline-history-dialog">
      <header><div><h2>{{ title }} · 历史版本</h2><small>恢复会生成新版本，不删除旧稿。旧版未记录标题时，只能恢复正文，保留当前标题。</small></div><button ref="closeButton" type="button" class="control-button secondary compact" @click="emit('close')">关闭</button></header>
      <p v-if="error" role="alert">{{ error }}</p>
      <p v-if="loading" role="status">正在读取历史版本…</p>
      <div v-else class="outline-history-body">
        <nav aria-label="历史版本列表">
          <button v-for="entry in entries" :key="entry.id" type="button" :aria-current="selected?.id === entry.id ? 'true' : undefined" @click="selectedId = entry.id">
            第 {{ entry.versionNo }} 版 · {{ labels[entry.reason] || '历史版本' }}{{ entry.isCurrent ? ' · 当前' : '' }}
            <small>{{ new Date(entry.createdAt).toLocaleString('zh-CN') }}</small>
          </button>
          <p v-if="!entries.length">暂无历史版本</p>
        </nav>
        <div class="outline-history-preview" v-if="selected"><textarea readonly :value="selected.content" aria-label="历史版本全文" spellcheck="false" /><footer><button class="control-button secondary compact" type="button" @click="copyText">复制全文</button><button class="control-button primary compact" type="button" :disabled="busy || selected.isCurrent" @click="emit('restore', selected.id)">恢复此版本</button></footer></div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.outline-history-backdrop { position: fixed; inset: 0; z-index: 9999; display: grid; place-items: center; background: rgba(18, 20, 24, .55); }
.outline-history-dialog { width: min(850px, 92vw); max-height: 86vh; padding: 20px; display: flex; flex-direction: column; gap: 16px; background: var(--surface-raised); border: 1px solid var(--line); color: var(--ink); box-shadow: 0 24px 60px #0004; }
.outline-history-dialog header { display: flex; justify-content: space-between; align-items: start; gap: 16px; }
.outline-history-dialog h2 { margin: 0; font-size: 20px; }
.outline-history-dialog small { display: block; font-size: 12px; color: var(--ink-soft); }
.outline-history-body { display: grid; grid-template-columns: minmax(160px, 32%) 1fr; gap: 14px; min-height: 250px; overflow: hidden; }
.outline-history-body nav { overflow: auto; display: flex; flex-direction: column; gap: 6px; }
.outline-history-body nav button { text-align: left; padding: 10px; border: 1px solid var(--line); background: transparent; color: inherit; }
.outline-history-body nav button[aria-current] { background: var(--surface-soft); }
.outline-history-preview { min-width: 0; display: flex; flex-direction: column; gap: 10px; }
.outline-history-preview textarea { flex: 1; min-height: 180px; resize: none; padding: 12px; color: var(--ink); background: var(--surface-raised); border: 1px solid var(--line); }
.outline-history-preview footer { display: flex; gap: 8px; justify-content: end; }
</style>
