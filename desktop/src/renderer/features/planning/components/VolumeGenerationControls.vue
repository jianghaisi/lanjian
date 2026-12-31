<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import UiButton from '../../../ui/UiButton.vue'
import UiDialog from '../../../ui/UiDialog.vue'
import StudioIcon from '../../../ui/StudioIcon.vue'
import type { VolumeGenerationJob } from '../../../../contracts/planning/types'

type MaterialEntry = { id: string; kind: '便签' | '自备资料' | '联网采风'; title: string; characters: number }

const props = defineProps<{
  draft: { id: string; volumes: Array<{ order: number; title: string; storyContent?: string; outlinePending?: true }>; adoption?: { volumeStructure?: unknown } } | null
  plannedVolumes: number; selectedVolume: number | null; mode: string; disabled: boolean
  job: VolumeGenerationJob | null
  review: { generate: Array<{ order: number; title: string }>; skip: Array<{ order: number; title: string }>; blankOnly: boolean } | null
  busy: boolean
  materialIndex: MaterialEntry[]
  estimate: { budgetTokens: number; fixedTokens: number; materialTokens: number; exceeds: boolean } | null
  /** 已有卷纲正文、需要作者确认覆盖的卷号。 */
  occupiedVolumes?: number[]
}>()
const emit = defineEmits<{
  prepare: [orders: number[], mode: 'skip' | 'overwrite' | 'rewrite', materialIds: string[] | undefined]
  dismiss: []; start: []; cancel: []; adopt: [order: number]; preparation: []
}>()
const eligible = () => props.draft?.volumes.map(item => item.order).filter(order => order <= props.plannedVolumes) || []
const selected = ref<number[]>([])
const rangeOpen = ref(false)
const materialOpen = ref(false)
const pickedMaterials = ref<string[]>([])
const outlineMode = ref<'skip' | 'overwrite' | 'rewrite'>('skip')
/** 选中范围里已有卷纲正文的卷，用来提示需要选择覆盖或改写。 */
const occupiedSelected = computed(() => selected.value.filter(order => (props.occupiedVolumes || []).includes(order)))
const needsMaterialPick = computed(() => Boolean(props.estimate?.exceeds))
const pickedTitles = computed(() => pickedMaterials.value
  .map(id => props.materialIndex.find(item => item.id === id)?.title)
  .filter((title): title is string => Boolean(title)))
watch(() => props.estimate?.exceeds, exceeds => { if (!exceeds) pickedMaterials.value = [] })
watch(() => props.draft?.id, () => { pickedMaterials.value = []; selected.value = [] })
/** 选择必须是连续的卷号区间：勾选会自动补齐中间卷，取消会收缩到连续段。 */
const selectedRange = computed(() => {
  const orders = [...new Set(selected.value)].sort((a, b) => a - b)
  if (orders.length < 2) return orders
  const contiguous = orders.every((order, index) => index === 0 || order === orders[index - 1] + 1)
  if (!contiguous) return orders.slice(0, 1)
  return orders
})
function toggle(order: number) {
  if (selected.value.includes(order)) { selected.value = selected.value.filter(item => item !== order); return }
  // 勾选卷号时补齐到当前选中卷之间的所有卷，保证生成范围连续。
  const next = new Set([...selected.value, order])
  if (selected.value.length) {
    const from = Math.min(...selected.value, order), to = Math.max(...selected.value, order)
    for (let index = from; index <= to; index += 1) next.add(index)
  }
  selected.value = [...next].sort((a, b) => a - b)
}
function addMaterial() {
  const remaining = props.materialIndex.filter(item => !pickedMaterials.value.includes(item.id))
  if (!remaining.length) return
  pickedMaterials.value = [...pickedMaterials.value, remaining[0]!.id]
}
function removeMaterial(id: string) {
  pickedMaterials.value = pickedMaterials.value.filter(item => item !== id)
}
/** “开始生成”：先校验选中卷，通过后直接生成；不符合时由上层提示具体原因。 */
function startSelected() {
  rangeOpen.value = false
  emit('prepare', selected.value.length ? selected.value : eligible(), outlineMode.value, needsMaterialPick.value ? pickedMaterials.value : undefined)
  // mode=skip 保留已有正文；overwrite 直接替换；rewrite 以现有卷纲为依据改写。
}
function requestSelected() {
  if (!selected.value.length) selected.value = props.selectedVolume ? [props.selectedVolume] : eligible()
  rangeOpen.value = true
}
defineExpose({ requestSelected })
</script>
<template>
  <section v-if="mode === 'volume' && draft" class="volume-generation-controls" :class="{ 'has-job': job }" aria-label="AI 卷纲生成">
    <UiDialog :open="rangeOpen" eyebrow="卷纲" title="选择生成范围" description="简要说明已在各卷正文中；这里生成卷纲正文。" test-id="volume-generation-range-modal" close-label="关闭生成范围" @close="rangeOpen = false">
            <div class="volume-selection" role="group" aria-label="选择卷纲生成范围"><label v-for="item in draft.volumes.filter(volume => volume.order <= plannedVolumes)" :key="item.order" class="volume-option"><input type="checkbox" :checked="selected.includes(item.order)" @change="toggle(item.order)" /><span class="volume-option-title">第 {{ item.order }} 卷《{{ item.title }}》</span><small>{{ item.storyContent ? '已有卷纲正文' : '卷纲正文为空' }}</small></label></div>
            <p v-if="selectedRange.length"><b>已选范围：</b>第 {{ selectedRange[0] }} 卷{{ selectedRange.length > 1 ? ` 至第 ${selectedRange[selectedRange.length - 1]} 卷（共 ${selectedRange.length} 卷）` : '' }}，点“开始生成”后会先检查格式，通过即生成。</p>
            <fieldset v-if="occupiedSelected.length" class="volume-overwrite-option" data-testid="volume-overwrite-option">
              <legend>第 {{ occupiedSelected.join('、') }} 卷已有卷纲正文，如何处理？</legend>
              <label><input type="radio" value="skip" v-model="outlineMode" /><span>保留原文，跳过这些卷</span></label>
              <label><input type="radio" value="rewrite" v-model="outlineMode" /><span>依据现有卷纲改写：保留原有事件与目标，只做补全与改进</span></label>
              <label><input type="radio" value="overwrite" v-model="outlineMode" /><span>直接覆盖：完全重新生成，不参考原文</span></label>
            </fieldset>
            <section v-if="needsMaterialPick" class="volume-material-picker" data-testid="volume-material-picker">
              <header><b>素材超出上下文预算</b><small>只放入你挑选的资料，其余本次不发送。</small></header>
              <ul v-if="pickedTitles.length"><li v-for="(title, index) in pickedTitles" :key="pickedMaterials[index]"><span>{{ title }}</span><button type="button" :aria-label="`移除 ${title}`" @click="removeMaterial(pickedMaterials[index]!)"><StudioIcon name="close" :size="14"/></button></li></ul>
              <button type="button" class="control-button secondary compact" data-testid="add-volume-material" :disabled="pickedMaterials.length >= materialIndex.length" @click="addMaterial"><StudioIcon name="plus" :size="14"/>添加资料</button>
              <small v-if="!pickedMaterials.length">未选择任何资料：本次生成不会发送素材。</small>
            </section>
      <template #actions>
        <UiButton variant="secondary" size="sm" type="button" @click="rangeOpen = false">取消</UiButton>
        <UiButton variant="primary" size="sm" type="button" data-testid="confirm-volume-generation" :disabled="busy || !selectedRange.length" @click="startSelected">开始生成</UiButton>
      </template>
    </UiDialog>
  </section>
</template>
<style scoped>
.volume-generation-controls { margin: 0; padding: 0; border: 0; background: transparent; line-height: 1.8; font-size: 13px; }
.volume-generation-controls.has-job { margin: 12px 0; padding: 14px; border: 1px solid var(--line); background: var(--surface-raised); }
.volume-generation-controls strong { color: var(--cinnabar); }
.expansion-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.volume-selection { display: grid; gap: 6px; margin: 12px 0; }
.volume-option { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 10px; padding: 10px; border: 1px solid var(--line); background: var(--surface-raised); }
.volume-option-title { min-width:0; overflow-wrap:anywhere; }
.volume-option small { color: var(--ink-soft); }
.volume-generation-review { margin-top: 12px; padding: 14px; border: 2px solid var(--jade); max-height: 40vh; overflow: auto; }
.volume-generation-review h3 { margin: 0; }
.volume-material-picker { display: grid; gap: 8px; margin-top: 12px; padding: 12px; border: 1px solid var(--line); background: var(--surface); }
.volume-material-picker header { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 10px; }
.volume-material-picker header small, .volume-material-picker > small { color: var(--ink-soft); }
.volume-material-picker ul { display: grid; gap: 6px; margin: 0; padding: 0; list-style: none; }
.volume-material-picker li { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 8px; padding: 6px 8px; border: 1px solid var(--line); }
.volume-material-picker li span { overflow-wrap: anywhere; }
</style>
