<script setup lang="ts">
import { computed } from 'vue'
import {
  useEditorPreferences,
  type EditorFontFamily,
  type EditorGuideStyle
} from '../../features/manuscript/composables/editor-preferences'

const props = defineProps<{ interfaceFontSize: number }>()
const emit = defineEmits<{ 'update:interfaceFontSize': [value: number]; save: [] }>()

const { fontScale, leading, fontFamily, pageWidth, guideStyle, save: saveEditorPreferences, reset: resetEditorPreferences } = useEditorPreferences()

const fontChoices: ReadonlyArray<{ id: EditorFontFamily; label: string }> = [
  { id: 'serif', label: '书卷衬线' },
  { id: 'song', label: '宋体' },
  { id: 'kai', label: '楷体' },
  { id: 'sans', label: '黑体' }
]
const guideChoices: ReadonlyArray<{ id: EditorGuideStyle; label: string }> = [
  { id: 'solid', label: '实线' },
  { id: 'dashed', label: '虚线' },
  { id: 'off', label: '关闭' }
]
/** One click for the three ways authors actually read their own draft. */
const presets = [
  { id: 'compact', label: '紧凑', hint: '一屏看得更多', values: { fontScale: .9, leading: 1.65, pageWidth: 680, fontFamily: 'serif' as EditorFontFamily } },
  { id: 'comfort', label: '舒适', hint: '默认节奏', values: { fontScale: 1, leading: 1.8, pageWidth: 760, fontFamily: 'serif' as EditorFontFamily } },
  { id: 'large', label: '大字', hint: '长时间写作', values: { fontScale: 1.15, leading: 2.1, pageWidth: 840, fontFamily: 'serif' as EditorFontFamily } },
  { id: 'proof', label: '校稿', hint: '宽版心、宋体', values: { fontScale: .95, leading: 2, pageWidth: 900, fontFamily: 'song' as EditorFontFamily } }
] as const

const activePreset = computed(() => presets.find(preset =>
  preset.values.fontScale === fontScale.value &&
  preset.values.leading === leading.value &&
  preset.values.pageWidth === pageWidth.value &&
  preset.values.fontFamily === fontFamily.value
)?.id ?? '')

function commit() {
  saveEditorPreferences()
  emit('save')
}

function applyPreset(values: { fontScale: number; leading: number; pageWidth: number; fontFamily: EditorFontFamily }) {
  fontScale.value = values.fontScale
  leading.value = values.leading
  pageWidth.value = values.pageWidth
  fontFamily.value = values.fontFamily
  commit()
}

function updateInterfaceFontSize(event: Event) {
  const value = Number((event.target as HTMLInputElement).value)
  emit('update:interfaceFontSize', value)
  emit('save')
}

function reset() {
  resetEditorPreferences()
  emit('update:interfaceFontSize', 14)
  emit('save')
}
</script>

<template>
  <section class="appearance-reading settings-card" data-testid="appearance-reading-settings" aria-labelledby="appearance-reading-title">
    <header class="appearance-card-heading"><h3 id="appearance-reading-title">写作排版</h3><button type="button" data-testid="appearance-reading-reset" @click="reset">恢复默认</button></header>
    <p class="appearance-reading-hint">正文的字体、行距与版心宽度，只影响本机阅读与写作视图。</p>

    <div class="appearance-presets" role="group" aria-label="排版预设">
      <button v-for="preset in presets" :key="preset.id" type="button" :aria-pressed="activePreset === preset.id" :data-testid="`appearance-reading-preset-${preset.id}`" @click="applyPreset(preset.values)">
        <b>{{ preset.label }}</b><small>{{ preset.hint }}</small>
      </button>
    </div>

    <div class="appearance-reading-controls">
      <label class="appearance-reading-font"><span>正文字体</span>
        <div class="appearance-reading-choices" role="group" aria-label="正文字体">
          <button v-for="item in fontChoices" :key="item.id" type="button" :aria-pressed="fontFamily === item.id" :data-testid="`appearance-reading-font-${item.id}`" @click="fontFamily = item.id; commit()">{{ item.label }}</button>
        </div>
      </label>
      <label class="appearance-reading-font"><span>横线辅助</span>
        <div class="appearance-reading-choices" role="group" aria-label="横线辅助">
          <button v-for="item in guideChoices" :key="item.id" type="button" :aria-pressed="guideStyle === item.id" @click="guideStyle = item.id; commit()">{{ item.label }}</button>
        </div>
      </label>
      <label><span>字号</span><input v-model.number="fontScale" type="range" min="0.85" max="1.25" step="0.01" data-testid="appearance-reading-scale" @change="commit"><output>{{ Math.round(fontScale * 100) }}%</output></label>
      <label><span>行距</span><input v-model.number="leading" type="range" min="1.6" max="2.5" step="0.05" data-testid="appearance-reading-leading" @change="commit"><output>{{ leading.toFixed(2) }}</output></label>
      <label><span>版心宽度</span><input v-model.number="pageWidth" type="range" min="620" max="980" step="10" data-testid="appearance-reading-width" @change="commit"><output>{{ pageWidth }}px</output></label>
      <label><span>界面字号</span><input :value="props.interfaceFontSize" type="range" min="12" max="15" step="1" data-testid="appearance-interface-font-size" @input="updateInterfaceFontSize"><output>{{ props.interfaceFontSize }}px</output></label>
    </div>
  </section>
</template>

<style scoped>
.appearance-reading{margin:0 0 1rem;min-inline-size:0;box-sizing:border-box;padding:1rem;border:1px solid var(--line);border-radius:var(--radius-panel,.375rem);background:var(--studio-paper-material,var(--surface-raised));box-shadow:var(--studio-shadow-soft)}
.appearance-reading>.appearance-card-heading{display:flex;align-items:center;justify-content:space-between;gap:.75rem;flex-wrap:wrap;margin:0 0 .75rem}
.appearance-reading>.appearance-card-heading h3{margin:0;border-inline-start:3px solid var(--settings-accent,var(--jade));padding-inline-start:.75rem;color:var(--ink);font:600 var(--form-heading,.875rem)/1.4 var(--sans)}
.appearance-reading>.appearance-card-heading button{min-height:var(--form-control-height,2rem);padding:.25rem .75rem;border:1px solid var(--line);border-radius:var(--radius-control,.25rem);background:var(--surface-raised);color:var(--ink);font:500 var(--form-text,.8125rem)/1.4 var(--sans);cursor:pointer}
.appearance-reading-hint{margin:.25rem 0 .625rem;color:var(--muted);font:400 var(--form-help,.75rem)/1.5 var(--sans)}
.appearance-presets{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:.5rem;margin-block-end:.75rem}
.appearance-presets>button{display:grid;gap:.125rem;padding:.5rem .625rem;border:1px solid var(--line);background:var(--surface);color:var(--ink);text-align:left;cursor:pointer}
.appearance-presets>button[aria-pressed=true]{border-color:var(--jade);box-shadow:inset 0 -.125rem var(--jade)}
.appearance-presets b{font:600 var(--form-text,.8125rem)/1.35 var(--sans)}.appearance-presets small{color:var(--muted);font:400 var(--form-help,.75rem)/1.45 var(--sans)}
.appearance-reading-controls{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.625rem 1.25rem}
.appearance-reading-controls label{display:grid;grid-template-columns:5.5rem minmax(0,1fr) 3.5rem;align-items:center;gap:.5rem;font:500 var(--form-text,.8125rem)/1.4 var(--sans);color:var(--ink)}
.appearance-reading-controls input{min-inline-size:0;inline-size:100%;accent-color:var(--jade)}
.appearance-reading-controls output{text-align:end;color:var(--jade);font-size:var(--form-help,.75rem);font-variant-numeric:tabular-nums}
.appearance-reading-font{grid-column:1/-1;grid-template-columns:5.5rem minmax(0,1fr)!important}
.appearance-reading-choices{display:flex;flex-wrap:wrap;gap:.375rem}
.appearance-reading-choices>button{padding:.25rem .625rem;border:1px solid var(--line);background:var(--surface);color:var(--muted);font:500 var(--form-text,.8125rem)/1.35 var(--sans);cursor:pointer}
.appearance-reading-choices>button[aria-pressed=true]{border-color:var(--jade);color:var(--jade)}
.appearance-reading :is(input,button):focus-visible{outline:2px solid var(--focus);outline-offset:2px}
@media(max-width:52rem){.appearance-presets{grid-template-columns:repeat(2,minmax(0,1fr))}.appearance-reading-controls{grid-template-columns:minmax(0,1fr)}}
</style>
