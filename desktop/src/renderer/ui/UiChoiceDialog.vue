<script setup lang="ts" generic="T extends string">
import UiButton from './UiButton.vue'
import UiDialog from './UiDialog.vue'
import type { ChoiceOption } from './dialog-types'

/**
 * 发起 AI 任务前的“如何生成”选择框（覆盖 / 接着生成 / 改写……）。
 * 和任务进度弹窗分开：选择框只做决定，不承载进度。
 */
withDefaults(defineProps<{
  open: boolean
  title: string
  options: ChoiceOption<T>[]
  eyebrow?: string
  description?: string
  testId?: string
  cancelLabel?: string
}>(), { eyebrow: '', description: '', testId: undefined, cancelLabel: '取消' })

const emit = defineEmits<{ choose: [value: T]; cancel: [] }>()
</script>

<template>
  <UiDialog :open="open" :title="title" :eyebrow="eyebrow" :description="description" :test-id="testId" @close="emit('cancel')">
    <slot />
    <template #actions>
      <UiButton variant="secondary" size="md" type="button" @click="emit('cancel')">{{ cancelLabel }}</UiButton>
      <UiButton
        v-for="option in options" :key="option.value" :variant="option.variant || 'secondary'" size="md" type="button"
        :autofocus="option.autofocus || undefined" :data-testid="option.testId" @click="emit('choose', option.value)"
      >{{ option.label }}</UiButton>
    </template>
  </UiDialog>
</template>
