<script setup lang="ts">
import { useAppearancePreferences, type ButtonHover, type MotionLevel } from '../composables/appearance-preferences'
import UiButton from '../../ui/UiButton.vue'
const emit = defineEmits<{ save: [] }>()
const { motion, buttonHover, setMotion, setButtonHover } = useAppearancePreferences()
const choices: ReadonlyArray<{ id: MotionLevel; label: string; hint: string }> = [
  { id: 'full', label: '完整', hint: '纸卡悬浮、翻页与开场动效' },
  { id: 'reduced', label: '精简', hint: '保留淡入，去掉位移与倾斜' },
  { id: 'off', label: '关闭', hint: '不位移、不倾斜、不过渡' }
]
const hoverChoices: ReadonlyArray<{ id: ButtonHover; label: string; hint: string }> = [
  { id: 'lift', label: '纸片抬起', hint: '微微提亮，上浮 1px，底部压出 2px 硬阴影' },
  { id: 'ink', label: '墨色渗开', hint: '只变颜色，位置完全不动' },
  { id: 'seal', label: '朱印压痕', hint: '下压 1px，内侧浮出朱红描边' },
  { id: 'glow', label: '光晕扩散', hint: '上浮 1px，带一圈柔和投影' }
]
function choose(id: MotionLevel) { setMotion(id); emit('save') }
function chooseHover(id: ButtonHover) { setButtonHover(id); emit('save') }
</script>
<template>
  <section class="appearance-block settings-card" data-testid="appearance-motion-settings" aria-labelledby="appearance-motion-title">
    <header class="appearance-card-heading"><h3 id="appearance-motion-title">动效强度</h3></header>
    <div class="appearance-segmented" role="radiogroup" aria-label="动效强度">
      <button v-for="item in choices" :key="item.id" type="button" role="radio" :aria-checked="motion === item.id" :data-testid="`appearance-motion-${item.id}`" @click="choose(item.id)">
        <b>{{ item.label }}</b><small>{{ item.hint }}</small>
      </button>
    </div>
  </section>
  <section class="appearance-block settings-card" data-testid="appearance-button-hover-settings" aria-labelledby="appearance-button-hover-title">
    <header class="appearance-card-heading"><h3 id="appearance-button-hover-title">按钮悬停效果</h3></header>
    <p class="appearance-card-hint">鼠标移到按钮上时的反馈。把指针移到下面的示例按钮上就能试。</p>
    <div class="appearance-segmented appearance-segmented--4" role="radiogroup" aria-label="按钮悬停效果">
      <button v-for="item in hoverChoices" :key="item.id" type="button" role="radio" :aria-checked="buttonHover === item.id" :data-testid="`appearance-button-hover-${item.id}`" @click="chooseHover(item.id)">
        <b>{{ item.label }}</b><small>{{ item.hint }}</small>
      </button>
    </div>
    <div class="appearance-button-hover-preview" aria-hidden="true">
      <UiButton variant="primary">立即保存</UiButton>
      <UiButton variant="secondary">历史版本</UiButton>
      <UiButton variant="ghost">设置</UiButton>
      <UiButton variant="danger">移至回收站</UiButton>
    </div>
  </section>
</template>
