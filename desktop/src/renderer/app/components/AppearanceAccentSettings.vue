<script setup lang="ts">
import { computed } from 'vue'
import { accentChoices, useAppearancePreferences } from '../composables/appearance-preferences'
const emit = defineEmits<{ save: [] }>()
const { accent, brightness, setAccent, setBrightness } = useAppearancePreferences()
const followPalette = computed(() => accent.value === null)
function chooseAccent(value: string | null) { setAccent(value); emit('save') }
function chooseBrightness(event: Event) { setBrightness(Number((event.target as HTMLInputElement).value)); emit('save') }
</script>
<template>
  <section class="appearance-block settings-card" data-testid="appearance-accent-settings" aria-labelledby="appearance-accent-title">
    <header class="appearance-card-heading"><h3 id="appearance-accent-title">配色微调</h3><button type="button" :aria-pressed="followPalette" data-testid="appearance-accent-follow" @click="chooseAccent(null)">跟随配色</button></header>
    <div class="appearance-accent-row">
      <button v-for="color in accentChoices" :key="color" type="button" class="appearance-swatch" :style="{ backgroundColor: color }" :aria-pressed="accent === color" :aria-label="`强调色 ${color}`" :data-testid="`appearance-accent-${color.slice(1)}`" @click="chooseAccent(color)"/>
      <label class="appearance-accent-custom"><input type="color" :value="accent ?? '#397d75'" data-testid="appearance-accent-custom" @input="chooseAccent(($event.target as HTMLInputElement).value)"><span>自定义</span></label>
      <span class="appearance-accent-value">{{ accent ?? '跟随当前配色' }}</span>
    </div>
    <label class="appearance-slider"><span>明暗</span><input type="range" min="-12" max="12" step="1" :value="brightness" data-testid="appearance-brightness" @input="chooseBrightness"><output>{{ brightness > 0 ? `+${brightness}` : brightness }}%</output></label>
    <p class="appearance-hint">明暗只移动纸面与线条；正文颜色保持不变，过暗时会自动收住以保证可读。</p>
  </section>
</template>