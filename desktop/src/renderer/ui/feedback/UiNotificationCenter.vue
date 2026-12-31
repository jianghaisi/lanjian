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

function formatTime(ts: number): string {
  const d = new Date(ts)
  return d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
}

async function replayAction(item: ToastRecord) {
  if (!item.action) return
  notificationStore.toggleCenter(false)
  await item.action.onClick()
}
</script>

<template>
  <aside
    v-if="notificationStore.centerOpen.value"
    class="ui-notification-center"
    role="dialog"
    aria-label="通知中心"
    data-testid="ui-notification-center"
    @keydown.esc.stop.prevent="notificationStore.toggleCenter(false)"
  >
    <header class="ui-notification-center__head">
      <span class="ui-notification-center__title">
        通知中心 ({{ notificationStore.history.length }})
        <template v-if="notificationStore.doNotDisturb.value"> · 勿扰已开启</template>
      </span>
      <div class="ui-notification-center__tools">
        <button
          type="button"
          class="vsc-icon-btn"
          :class="{ active: notificationStore.doNotDisturb.value }"
          :aria-pressed="notificationStore.doNotDisturb.value"
          :title="notificationStore.doNotDisturb.value ? '关闭勿扰模式（恢复浮动通知）' : '开启勿扰模式（专注写作时仅静默记录）'"
          aria-label="切换勿扰模式"
          data-testid="notification-dnd-toggle"
          @click="notificationStore.setDoNotDisturb(!notificationStore.doNotDisturb.value)"
        >
          <WorkbenchIcon :name="notificationStore.doNotDisturb.value ? 'bell-off' : 'bell'" :size="14" />
        </button>
        <button
          v-if="notificationStore.history.length"
          type="button"
          class="vsc-icon-btn"
          title="清空全部历史通知"
          aria-label="清空全部历史通知"
          data-testid="notification-clear-all"
          @click="notificationStore.clearHistory()"
        >
          <WorkbenchIcon name="trash" :size="14" />
        </button>
        <button
          type="button"
          class="vsc-icon-btn"
          title="收起通知中心"
          aria-label="收起通知中心"
          @click="notificationStore.toggleCenter(false)"
        >
          <WorkbenchIcon name="close" :size="14" />
        </button>
      </div>
    </header>

    <ul v-if="notificationStore.history.length" class="ui-notification-center__list">
      <li
        v-for="item in notificationStore.history"
        :key="item.id"
        class="ui-notification-center__item"
        :class="{ 'is-unread': !item.read }"
      >
        <span class="ui-toast__icon" aria-hidden="true">
          <WorkbenchIcon :name="iconForTone(item.tone)" :size="14" />
        </span>
        <div class="ui-toast__main">
          <p class="ui-toast__title">{{ item.title }}</p>
          <p v-if="item.description" class="ui-toast__desc">{{ item.description }}</p>
          <div class="ui-notification-center__meta">
            <time>{{ formatTime(item.updatedAt) }}</time>
            <button
              v-if="item.action"
              type="button"
              class="ui-toast__action-btn"
              @click="replayAction(item)"
            >
              {{ item.action.label }}
            </button>
          </div>
        </div>
        <button
          type="button"
          class="ui-toast__close"
          aria-label="移除此条通知记录"
          @click="notificationStore.removeHistoryItem(item.id)"
        >
          <WorkbenchIcon name="close" :size="12" />
        </button>
      </li>
    </ul>

    <div v-else class="ui-notification-center__empty">
      暂无新通知。操作结果、后台生成进度与异常提醒都会汇总在此。
    </div>
  </aside>
</template>
