<script setup lang="ts">
import { computed } from 'vue'
import AiTaskDialog from '../../../ui/AiTaskDialog.vue'
import UiButton from '../../../ui/UiButton.vue'
import { aiTaskViewFromJob } from '../../../shared/ai-task/status'
import type { PlanningJob } from '../../../../contracts/planning/types'

/** 总纲 / 卷名任务弹窗：在统一 AI 任务弹窗上补充“取回 / 丢弃失败候选”。 */
const props = defineProps<{ visible: boolean; job: PlanningJob | null; busy: boolean; title: string; completedNote: string }>()
const emit = defineEmits<{ close: []; cancel: []; background: []; recover: []; discard: []; 'handoff-assistant': [] }>()

const view = computed(() => aiTaskViewFromJob(props.job))
const description = computed(() => {
  const status = props.job?.status
  if (status === 'running') return '任务正在运行；后台运行不会停止生成。'
  if (status === 'completed') return props.completedNote
  if (status === 'failed') return '任务未完成；正式内容未被不完整结果覆盖。'
  return '本轮已停止；正式内容未被不完整结果覆盖。'
})
</script>

<template>
  <AiTaskDialog
    :open="visible && Boolean(job)" :title="title" :view="view" :description="description"
    :eyebrow="job?.stage === 'volumePlan' ? '卷名生成' : 'AI 自动谋篇'"
    test-id="planning-task-modal" action-test-id-prefix="planning-task" :preview="job?.preview" handoff
    @cancel="emit('cancel')" @background="emit('background')" @close="emit('close')" @handoff="emit('handoff-assistant')"
  >
    <template #extra-actions="{ active }">
      <template v-if="!active && job?.status === 'failed' && job.rawResult">
        <UiButton variant="secondary" size="sm" type="button" data-testid="planning-task-discard-recovery" @click="emit('discard')">丢弃失败候选</UiButton>
        <UiButton variant="primary" size="sm" type="button" data-testid="planning-task-recover" @click="emit('recover')">取回候选到编辑器</UiButton>
      </template>
    </template>
  </AiTaskDialog>
</template>
