<script setup lang="ts">
import WorkbenchIcon from '../WorkbenchIcon.vue'
import type { FeedbackTone, ToastRecord } from './feedback-types'
import { notificationStore } from './notification-store'

function iconForTone(tone: FeedbackTone): string {
  switch (tone) {
    case 'success':
      return 'check-circle'
    case 'warning':
      return 'alert'
    case 'error':
      return 'x-circle'
    case 'loading':
      return 'loader'
    default:
      return 'info'
  }
}

function progressPercent(item: ToastRecord): number | null {
  if (!item.progress || !item.progress.total) return null
  return Math.max(0, Math.min(100, Math.round((item.progress.completed / item.progress.total) * 100)))
}
</script>

<template>
  <section
    class="ui-toast-region"
    aria-label="实时通知与快捷操作提示"
    data-testid="ui-toast-region"
    @pointerenter="notificationStore.pauseTimers()"
    @pointerleave="notificationStore.resumeTimers()"
    @focusin="notificationStore.pauseTimers()"
    @focusout="notificationStore.resumeTimers()"
  >
    <TransitionGroup name="ui-toast-list">
      <article
        v-for="item in notificationStore.visibleToasts"
        :key="item.id"
        class="ui-toast"
        :class="[
          `ui-toast--${item.tone}`,
          item.action || item.secondaryAction ? 'ui-toast--snackbar' : ''
        ]"
        :role="item.tone === 'error' || item.tone === 'warning' ? 'alert' : 'status'"
        :aria-live="item.tone === 'error' ? 'assertive' : 'polite'"
        :data-testid="item.action ? 'ui-snackbar' : 'ui-toast'"
        :data-toast-tone="item.tone"
      >
        <span class="ui-toast__icon" aria-hidden="true">
          <WorkbenchIcon :name="iconForTone(item.tone)" :size="15" />
        </span>

        <div class="ui-toast__main">
          <p class="ui-toast__title">{{ item.title }}</p>
          <p v-if="item.description" class="ui-toast__desc">{{ item.description }}</p>
          <div v-if="progressPercent(item) !== null" class="ui-toast__progress" aria-hidden="true">
            <span :style="{ width: `${progressPercent(item)}%` }" />
          </div>
        </div>

        <div v-if="item.action || item.secondaryAction" class="ui-toast__actions">
          <button
            v-if="item.secondaryAction"
            type="button"
            class="ui-toast__action-btn is-secondary"
            @click="notificationStore.triggerAction(item, 'secondary')"
          >
            {{ item.secondaryAction.label }}
          </button>
          <button
            v-if="item.action"
            type="button"
            class="ui-toast__action-btn"
            data-testid="ui-snackbar-action"
            @click="notificationStore.triggerAction(item, 'primary')"
          >
            {{ item.action.label }}
          </button>
        </div>

        <button
          type="button"
          class="ui-toast__close"
          aria-label="关闭通知"
          title="关闭"
          @click="notificationStore.dismiss(item.id)"
        >
          <WorkbenchIcon name="close" :size="13" />
        </button>
      </article>
    </TransitionGroup>
  </section>
</template>
