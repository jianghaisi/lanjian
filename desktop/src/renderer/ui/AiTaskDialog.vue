<script setup lang="ts">
import { computed } from 'vue'
import UiButton from './UiButton.vue'
import UiDialog from './UiDialog.vue'
import {
  aiTaskDetailLabel, aiTaskPercentLabel, aiTaskProgressValue, isAiTaskActive,
  type AiTaskView
} from '../shared/ai-task/status'

/**
 * 所有 AI 任务的统一进度弹窗。
 *
 * 只承载生命周期：进度、错误、停止 / 后台运行 / 关闭，以及失败后的“交给智能助笔”。
 * 支持流式时，原始增量预览显示在内容最终落地的编辑器里，不进弹窗。
 * 领域特有的结果或按钮通过默认插槽和 extra-actions 插槽补充。
 *
 * 关闭语义：任务运行中，关闭按钮 / Esc / 点击遮罩 = 后台运行（不终止）；
 * 只有“停止任务”按钮会终止任务。任务结束后三者都等于关闭。
 */
const props = withDefaults(defineProps<{
  open: boolean
  title: string
  view: AiTaskView
  description?: string
  eyebrow?: string
  testId?: string
  /** 标准按钮的 data-testid 前缀：`${prefix}-cancel|background|close|handoff`；默认取 testId。 */
  actionTestIdPrefix?: string
  /** 关键写入阶段（如正在保存）不可停止。 */
  cancelable?: boolean
  /** 失败时显示“交给智能助笔”。 */
  handoff?: boolean
  /** 只读预览的传输方式，用于提示作者去哪里看增量内容。 */
  preview?: { transport?: 'stream' | 'staged'; streamUnavailable?: boolean } | null
}>(), { description: '', eyebrow: 'AI 任务', testId: 'ai-task-dialog', cancelable: true, handoff: false, preview: null })

const emit = defineEmits<{ cancel: []; background: []; close: []; handoff: [] }>()

const active = computed(() => isAiTaskActive(props.view.status))
const prefix = computed(() => props.actionTestIdPrefix || props.testId)
const progressValue = computed(() => aiTaskProgressValue(props.view))
const previewHint = computed(() => {
  if (props.view.status !== 'running' || !props.preview) return ''
  if (props.preview.streamUnavailable) return '当前模型不支持流式预览，任务会按实际阶段完成，结果生成后显示在对应位置。'
  if (props.preview.transport === 'stream') return '真实增量预览正在对应编辑器的只读区域显示。'
  return ''
})
function dismiss() { if (active.value) emit('background'); else emit('close') }
</script>

<template>
  <UiDialog
    :open="open" :title="title" :eyebrow="eyebrow" :description="description" :test-id="testId"
    :data-status="view.status" :tall="active" :close-label="active ? '后台运行任务' : '关闭'" @close="dismiss"
  >
    <div class="ai-task-progress" role="status">
      <div><b>{{ aiTaskDetailLabel(view) }}</b><span>{{ aiTaskPercentLabel(view) }}</span></div>
      <progress v-if="progressValue == null" class="ai-task-indeterminate" aria-label="生成进度"></progress>
      <progress v-else :value="progressValue" max="100" aria-label="生成进度"></progress>
    </div>
    <p v-if="previewHint" class="ai-task-hint">{{ previewHint }}</p>
    <p v-if="view.error" class="ai-task-error" role="alert">{{ view.error }}</p>
    <slot />
    <template #actions>
      <slot name="extra-actions" :active="active" />
      <template v-if="active">
        <UiButton v-if="cancelable" variant="secondary" size="sm" type="button" :data-testid="`${prefix}-cancel`" @click="emit('cancel')">停止任务</UiButton>
        <UiButton variant="primary" size="sm" type="button" :data-testid="`${prefix}-background`" @click="emit('background')">后台运行</UiButton>
      </template>
      <template v-else>
        <UiButton v-if="handoff && view.status === 'failed'" variant="secondary" size="sm" type="button" :data-testid="`${prefix}-handoff`" @click="emit('handoff')">交给智能助笔</UiButton>
        <UiButton variant="secondary" size="sm" type="button" :data-testid="`${prefix}-close`" @click="emit('close')">关闭</UiButton>
      </template>
    </template>
  </UiDialog>
</template>

<style scoped>
.ai-task-progress { display:grid; gap:10px; margin-bottom:16px; }
.ai-task-progress > div { display:flex; justify-content:space-between; gap:12px; }
.ai-task-progress > div span { flex:none; color:var(--muted); }
.ai-task-progress progress { display:block; width:100%; height:8px; margin:0; accent-color:var(--jade); }
.ai-task-indeterminate { animation:ai-task-pulse 1.4s ease-in-out infinite; }
@keyframes ai-task-pulse { 50% { opacity:.5; } }
.ai-task-hint { color:var(--muted); }
.ai-task-error { color:var(--danger); overflow-wrap:anywhere; }
@media (prefers-reduced-motion:reduce) { .ai-task-indeterminate { animation:none; } }
</style>
