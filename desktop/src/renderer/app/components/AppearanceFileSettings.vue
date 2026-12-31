<script setup lang="ts">
import { ref } from 'vue'
import { useAppearancePreferences, type MotionLevel } from '../composables/appearance-preferences'
import { themePalettes } from '../composables/theme-palettes'
import type { ThemeChoice } from '../composables/theme-preferences'
const props = defineProps<{ theme: ThemeChoice }>()
const emit = defineEmits<{ 'update:theme': [value: ThemeChoice]; save: [] }>()
const { motion, accent, brightness, backdrop, reset, setMotion, setAccent, setBrightness, setBackdrop } = useAppearancePreferences()
const importError = ref('')
function exportLook() {
  const payload = {
    kind: 'lanjian-appearance', version: 1, theme: props.theme,
    accent: accent.value, brightness: brightness.value, motion: motion.value,
    backdrop: { opacity: backdrop.value.opacity, blur: backdrop.value.blur, fit: backdrop.value.fit }
  }
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `lanjian-appearance-${props.theme}.json`
  link.click()
  URL.revokeObjectURL(url)
}
async function importLook(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  importError.value = ''
  try {
    const parsed: unknown = JSON.parse(await file.text())
    // 文件可能是 null、数组或纯字符串：先确认是对象再读字段，否则会抛出英文 TypeError。
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('这不是岚笺的外观文件。')
    const payload = parsed as Record<string, unknown>
    if (payload.kind !== 'lanjian-appearance') throw new Error('这不是岚笺的外观文件。')
    const theme = themePalettes.find(palette => palette.id === payload.theme)?.id
    if (theme) emit('update:theme', theme)
    if (typeof payload.accent === 'string' || payload.accent === null) setAccent(payload.accent as string | null)
    if (typeof payload.brightness === 'number') setBrightness(payload.brightness)
    if (payload.motion === 'full' || payload.motion === 'reduced' || payload.motion === 'off') setMotion(payload.motion as MotionLevel)
    const look = payload.backdrop && typeof payload.backdrop === 'object' ? payload.backdrop as Record<string, unknown> : null
    if (look) setBackdrop({
      opacity: typeof look.opacity === 'number' ? look.opacity : backdrop.value.opacity,
      blur: typeof look.blur === 'number' ? look.blur : backdrop.value.blur,
      fit: look.fit === 'contain' ? 'contain' : 'cover'
    })
    emit('save')
  } catch (error) {
    importError.value = error instanceof Error ? error.message : '外观文件无法读取。'
  }
}
function resetAll() { reset(); emit('save') }
</script>
<template>
  <section class="appearance-block appearance-file-block settings-card" data-testid="appearance-file-settings" aria-labelledby="appearance-file-title">
    <header class="appearance-card-heading"><h3 id="appearance-file-title">外观文件</h3><button type="button" data-testid="appearance-reset-all" @click="resetAll">全部恢复默认</button></header>
    <div class="appearance-file-row">
      <button type="button" class="appearance-file-action" data-testid="appearance-export" @click="exportLook">导出当前外观</button>
      <label class="appearance-file-action">
        <input type="file" accept="application/json,.json" data-testid="appearance-import-input" @change="importLook">
        <span>导入外观文件</span>
      </label>
      <span class="appearance-hint">导出包含配色、强调色、明暗与动效；背景图片不随文件分享。</span>
    </div>
    <p v-if="importError" class="appearance-error" role="alert">{{ importError }}</p>
  </section>
</template>