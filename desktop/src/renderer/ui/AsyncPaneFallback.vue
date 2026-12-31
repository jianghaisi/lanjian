<script setup lang="ts">
import { computed } from 'vue'
import StudioIcon from './StudioIcon.vue'

const props = defineProps<{ label?: string; error?: string | Error | null }>()
const label = computed(() => props.label || '设置')
const failed = computed(() => Boolean(props.error))
const reason = computed(() => {
  const error = props.error
  if (!error) return ''
  if (typeof error === 'string') return error
  return error.message || '本地资源读取失败'
})
function reload() { window.location.reload() }
</script>

<template>
  <div class="async-pane-fallback" :class="{ 'is-failed': failed }" role="status" aria-live="polite">
    <i aria-hidden="true">{{ failed ? '误' : '载' }}</i>
    <div class="async-pane-fallback-copy">
      <b>{{ failed ? `${label}没有载入完成` : `正在打开${label}…` }}</b>
      <small v-if="failed">{{ reason }}。界面其余部分仍可用，重新加载后会再次读取本地档案。</small>
      <small v-else>首次打开要读取本地档案，通常一两秒内完成。</small>
    </div>
    <button v-if="failed" type="button" class="control-button secondary compact" @click="reload">
      <StudioIcon name="restore" :size="15" />重新加载界面
    </button>
  </div>
</template>
<style scoped>
.async-pane-fallback{display:flex;align-items:flex-start;gap:14px;margin:18px 0;padding:18px 20px;border:1px solid var(--line-soft, rgba(0,0,0,.12));border-radius:14px;background:var(--paper-raised, rgba(255,255,255,.55))}
.async-pane-fallback>i{display:grid;place-items:center;flex:none;width:34px;height:34px;border-radius:11px;background:var(--seal-wash, rgba(0,0,0,.06));font-style:normal;font-size:15px}
.async-pane-fallback-copy{display:flex;flex-direction:column;gap:4px;min-width:0}
.async-pane-fallback-copy>b{font-size:14px;font-weight:600}
.async-pane-fallback-copy>small{font-size:12px;line-height:1.6;opacity:.72}
.async-pane-fallback.is-failed{border-color:var(--danger-line, rgba(180,60,50,.4))}
.async-pane-fallback.is-failed>i{background:var(--danger-wash, rgba(180,60,50,.12))}
.async-pane-fallback>button{margin-left:auto;flex:none}
@media(prefers-reduced-motion:reduce){.async-pane-fallback{animation:none}}
</style>
