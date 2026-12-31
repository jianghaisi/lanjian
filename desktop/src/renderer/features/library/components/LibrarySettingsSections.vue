<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
const props = defineProps<{ models?: boolean; requestedSection?: string }>()
const selected = ref('appearance')
const content = ref<HTMLElement>()
const tabs = computed(() => [
  { id: 'appearance', label: '外观与画面', number: '01' },
  ...(props.models ? [{ id: 'models', label: '模型设置', number: '02' }] : [])
])
const positions = new Map<string, number>()
let navigation = 0
async function select(id: string) {
  if (id === selected.value) return
  positions.set(selected.value, content.value?.scrollTop || 0)
  const ticket = ++navigation
  selected.value = id
  await nextTick()
  if (ticket === navigation && content.value?.isConnected) content.value.scrollTop = positions.get(id) || 0
}
watch(() => props.requestedSection, id => { if (id) void select(id) }, { immediate: true })
onBeforeUnmount(() => { navigation++ })
</script>

<template>
  <div class="library-settings-layout">
    <nav aria-label="作品库设置分类">
      <button v-for="tab in tabs" :key="tab.id" type="button" :aria-current="selected === tab.id ? 'page' : undefined" :data-testid="tab.id === 'models' ? 'library-global-models' : `library-settings-${tab.id}`" @click="select(tab.id)"><small>{{ tab.number }}</small>{{ tab.label }}</button>
    </nav>
    <div ref="content" class="library-settings-content">
      <!-- 只挂载当前分区：以前用 v-show，全部设置面板（含模型连接、看板娘 3D）会在启动时就建好。 -->
      <template v-for="tab in tabs" :key="tab.id">
        <section v-if="selected === tab.id" :aria-label="tab.label"><slot :name="tab.id" :active="selected === tab.id" /></section>
      </template>
    </div>
  </div>
</template>

<style scoped>
.library-settings-layout { display:grid; grid-template-columns:170px minmax(0,1fr); min-height:0; overflow:hidden; }
nav { display:flex; flex-direction:column; gap:6px; padding:20px 12px; border-right:1px solid var(--line); overflow:auto; }
nav > button { display:flex; align-items:center; gap:12px; padding:12px 10px; color:var(--muted); background:transparent; border:1px solid transparent; text-align:left; font:13px var(--sans); transition:background-color 160ms,color 160ms; }
nav > button[aria-current] { background:var(--surface-muted); border-color:var(--line); color:var(--jade); }
nav small { font-size:10px; opacity:.7; }
.library-settings-content { min-width:0; min-height:0; overflow:auto; overscroll-behavior:contain; padding:24px; scrollbar-gutter:stable; }
nav button:focus-visible { outline:2px solid var(--jade); outline-offset:2px; }
@media(max-width:760px) { .library-settings-layout { grid-template-columns:minmax(0,1fr); grid-template-rows:auto minmax(0,1fr); }nav { flex-direction:row; flex-wrap:wrap; padding:8px; border-right:0; border-bottom:1px solid var(--line); gap:2px; }nav > button { padding:10px 8px; }nav small { display:none; }.library-settings-content { padding:16px; } }
@media(prefers-reduced-motion:reduce) { nav > button { transition:none; } }
</style>
