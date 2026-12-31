<script setup lang="ts">
import { themeChoices, type ThemeChoice } from '../composables/theme-preferences'
import { themePaletteById } from '../composables/theme-palettes'

defineProps<{ modelValue: ThemeChoice; error?: string }>()
const emit = defineEmits<{ 'update:modelValue': [value: ThemeChoice] }>()
// 模板内联箭头里引用导入的只读数组会被推断成对数组取 .value，放到脚本侧取值。
const themeChoiceIds = () => themeChoices.map(choice => choice.id)

/** Each swatch previews its own palette, so the grid stays readable as palettes are added. */
function miniStyle(id: ThemeChoice) {
  if (id === 'system') return undefined
  const { vars } = themePaletteById(id)
  return {
    '--mini-paper': vars['--surface'] ?? '',
    '--mini-line': vars['--line'] ?? '',
    '--mini-muted': vars['--surface-muted'] ?? '',
    '--mini-accent': vars['--jade'] ?? '',
    // The second tone is the palette's counter-colour, so each preview reads as a pair, not one hue.
    '--mini-counter': vars['--gold'] ?? ''
  }
}
</script>

<template>
  <section class="theme-settings settings-card" data-testid="theme-settings">
    <header><h3>主题配色</h3><span role="status">{{ error ? '尚未保存' : '自动保存' }}</span></header>
    <p class="theme-note">选一套配色，写作界面、作品库与作品首页会一起换色。</p>
    <div v-assist-field="{id:'ThemeSelector.theme',read:()=>modelValue,write:value=>emit('update:modelValue',value as ThemeChoice),options:()=>themeChoiceIds()}" class="theme-choices" role="radiogroup" aria-label="应用主题配色">
      <label v-for="item in themeChoices" :key="item.id" class="theme-choice" :class="{ selected: modelValue === item.id }" :data-preview-theme="item.id">
        <input type="radio" name="app-theme" :value="item.id" :checked="modelValue === item.id" :data-testid="`theme-${item.id}`" @change="emit('update:modelValue', item.id)">
        <span class="theme-mini" aria-hidden="true" :style="miniStyle(item.id)"><i class="mini-title"></i><i class="mini-nav"></i><span class="mini-lines"><i></i><i></i><i></i><i></i></span></span>
        <span class="theme-name">{{ item.label }}</span>
      </label>
    </div>
    <p v-if="error" role="alert">{{ error }}</p>
  </section>
</template>

<style scoped>
.theme-note { margin: 0 0 .75rem; color: var(--muted); font: .75rem/1.5 var(--sans); }
</style>
