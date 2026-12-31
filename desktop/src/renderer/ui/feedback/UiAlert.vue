<script setup lang="ts">
import { computed } from 'vue'
import WorkbenchIcon from '../WorkbenchIcon.vue'
import type { AlertTone } from './feedback-types'

const props = withDefaults(
  defineProps<{
    tone?: AlertTone
    density?: 'compact' | 'comfortable'
    title?: string
    description?: string
    icon?: string
    closable?: boolean
    closeLabel?: string
    testId?: string
  }>(),
  {
    tone: 'info',
    density: 'comfortable',
    title: '',
    description: '',
    icon: '',
    closable: false,
    closeLabel: '关闭提示',
    testId: undefined
  }
)

const emit = defineEmits<{ close: [] }>()

const iconName = computed(() => {
  if (props.icon) return props.icon
  switch (props.tone) {
    case 'success':
      return 'check-circle'
    case 'warning':
      return 'alert'
    case 'danger':
      return 'x-circle'
    case 'locked':
      return 'lock'
    default:
      return 'info'
  }
})

const ariaRole = computed(() => (props.tone === 'danger' || props.tone === 'warning' ? 'alert' : 'status'))
</script>

<template>
  <div
    class="ui-alert"
    :class="[`ui-alert--${tone}`, density === 'compact' ? 'ui-alert--compact' : '']"
    :role="ariaRole"
    :data-testid="testId"
  >
    <span class="ui-alert__icon" aria-hidden="true">
      <WorkbenchIcon :name="iconName" :size="density === 'compact' ? 14 : 15" />
    </span>
    <div class="ui-alert__body">
      <p v-if="title" class="ui-alert__title">{{ title }}</p>
      <div v-if="description || $slots.default" class="ui-alert__content">
        <slot>{{ description }}</slot>
      </div>
    </div>
    <div v-if="$slots.actions" class="ui-alert__actions">
      <slot name="actions" />
    </div>
    <button
      v-if="closable"
      type="button"
      class="ui-banner__close"
      :aria-label="closeLabel"
      @click="emit('close')"
    >
      <WorkbenchIcon name="close" :size="13" />
    </button>
  </div>
</template>
