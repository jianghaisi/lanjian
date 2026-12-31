<script setup lang="ts">
import { computed } from 'vue'
import WorkbenchIcon from '../WorkbenchIcon.vue'
import type { AlertTone, BannerAction } from './feedback-types'

const props = withDefaults(
  defineProps<{
    tone?: AlertTone
    title?: string
    message: string
    actions?: BannerAction[]
    dismissible?: boolean
    testId?: string
  }>(),
  {
    tone: 'info',
    title: '',
    actions: () => [],
    dismissible: false,
    testId: undefined
  }
)

const emit = defineEmits<{ dismiss: [] }>()

const iconName = computed(() => {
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
</script>

<template>
  <div
    class="ui-banner"
    :class="`ui-banner--${tone}`"
    :role="tone === 'danger' || tone === 'warning' ? 'alert' : 'status'"
    :data-testid="testId"
  >
    <div class="ui-banner__lead">
      <span class="ui-banner__icon" aria-hidden="true">
        <WorkbenchIcon :name="iconName" :size="14" />
      </span>
      <div class="ui-banner__copy">
        <strong v-if="title" class="ui-banner__title">{{ title }}</strong>
        <span class="ui-banner__message">{{ message }}</span>
      </div>
    </div>

    <div v-if="actions.length || $slots.actions || dismissible" class="ui-banner__actions">
      <slot name="actions" />
      <button
        v-for="(act, idx) in actions"
        :key="idx"
        type="button"
        class="ui-banner__btn"
        :class="{ 'is-primary': act.primary }"
        :disabled="act.disabled"
        :data-testid="act.testId"
        @click="act.onClick()"
      >
        {{ act.label }}
      </button>
      <button
        v-if="dismissible"
        type="button"
        class="ui-banner__close"
        aria-label="收起此通知条"
        title="暂时收起"
        @click="emit('dismiss')"
      >
        <WorkbenchIcon name="close" :size="13" />
      </button>
    </div>
  </div>
</template>
