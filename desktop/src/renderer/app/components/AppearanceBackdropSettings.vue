<script setup lang="ts">
import { computed, ref } from 'vue'
import { importBackdropImage, useAppearancePreferences, type BackdropFit } from '../composables/appearance-preferences'

const emit = defineEmits<{ save: [] }>()
const { backdrop, setBackdrop } = useAppearancePreferences()
const importError = ref('')
const importing = ref(false)
const hasImage = computed(() => Boolean(backdrop.value.image))
const fitChoices: ReadonlyArray<{ id: BackdropFit; label: string }> = [
  { id: 'cover', label: '铺满裁切' },
  { id: 'contain', label: '完整显示' }
]
function updateBackdrop(patch: Parameters<typeof setBackdrop>[0]) {
  setBackdrop(patch)
  emit('save')
}
async function chooseImage(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || importing.value) return
  importing.value = true
  importError.value = ''
  try {
    const image = await importBackdropImage(file)
    updateBackdrop({ image, mode: 'image' })
  } catch (error) {
    importError.value = error instanceof Error ? error.message : '图片导入失败，请重试。'
  } finally { importing.value = false }
}
</script>

<template>
  <section class="appearance-block appearance-backdrop-block settings-card" data-testid="appearance-backdrop-settings" aria-labelledby="appearance-backdrop-title">
    <header class="appearance-card-heading"><h3 id="appearance-backdrop-title">背景图</h3><button type="button" data-testid="appearance-backdrop-follow" @click="updateBackdrop({ mode: 'palette' })">跟随配色</button></header>
    <p class="appearance-backdrop-summary" data-testid="appearance-backdrop-summary">{{ hasImage ? (backdrop.mode === 'image' ? '当前：使用自定义图片' : '已上传图片，当前跟随配色') : '还没有背景图。选择一张后，我的作品、作品首页与写作界面都会使用它。' }}</p>
    <div class="appearance-backdrop-row">
      <label class="appearance-backdrop-import" :class="{ busy: importing }">
        <input type="file" accept="image/png,image/jpeg,image/webp" data-testid="appearance-backdrop-input" :disabled="importing" @change="chooseImage">
        <span>{{ importing ? '正在处理…' : hasImage ? '更换图片' : '选择图片' }}</span>
      </label>
      <img v-if="hasImage" class="appearance-backdrop-thumb" :src="backdrop.image ?? ''" alt="" draggable="false">
      <button v-if="hasImage" type="button" class="appearance-backdrop-remove" data-testid="appearance-backdrop-remove" @click="updateBackdrop({ mode: 'palette', image: null })">移除</button>
      <span class="appearance-backdrop-state">{{ backdrop.mode === 'image' ? '使用自定义图片' : '跟随配色' }}</span>
    </div>
    <div class="appearance-backdrop-controls" :class="{ muted: backdrop.mode !== 'image' }">
      <label class="appearance-slider"><span>不透明度</span><input type="range" min="5" max="100" step="1" :value="Math.round(backdrop.opacity * 100)" :disabled="backdrop.mode !== 'image'" data-testid="appearance-backdrop-opacity" @input="updateBackdrop({ opacity: Number(($event.target as HTMLInputElement).value) / 100 })"><output>{{ Math.round(backdrop.opacity * 100) }}%</output></label>
      <label class="appearance-slider"><span>模糊</span><input type="range" min="0" max="30" step="1" :value="backdrop.blur" :disabled="backdrop.mode !== 'image'" data-testid="appearance-backdrop-blur" @input="updateBackdrop({ blur: Number(($event.target as HTMLInputElement).value) })"><output>{{ backdrop.blur }}px</output></label>
      <label class="appearance-slider appearance-fit"><span>适配</span>
        <select :value="backdrop.fit" :disabled="backdrop.mode !== 'image'" data-testid="appearance-backdrop-fit" @change="updateBackdrop({ fit: ($event.target as HTMLSelectElement).value as BackdropFit })">
          <option v-for="item in fitChoices" :key="item.id" :value="item.id">{{ item.label }}</option>
        </select>
      </label>
    </div>
    <p class="appearance-hint">图片只在本机保存（压缩后不超过 1.5 MB），会铺在写作界面、作品库与作品首页后面；纸面窗口仍然保持不透明。</p>
    <p v-if="importError" class="appearance-error" role="alert">{{ importError }}</p>
  </section>
</template>