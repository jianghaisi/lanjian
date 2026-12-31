<script setup lang="ts">
import WorkbenchIcon from '../../ui/WorkbenchIcon.vue'
import { notificationStore } from '../../ui/feedback/notification-store'
import { useWorkspace } from '../workspace-context'

/** VS Code 24px 底部状态栏：消费 WorkbenchContributionRegistry 左/右贡献项，并在最右侧提供历史通知中心与勿扰入口。 */
const workspace = useWorkspace()
const { workbenchRegistry } = workspace
</script>

<template>
  <footer class="vsc-statusbar" aria-label="工作台状态栏" data-testid="vsc-statusbar">
    <div v-if="workbenchRegistry" class="vsc-statusbar-left">
      <template v-for="item in workbenchRegistry.leftStatusBarItems.value" :key="item.id">
        <button
          v-if="item.onClick"
          type="button"
          class="vsc-status-item"
          :class="{ warning: item.tone?.() === 'warning', accent: item.tone?.() === 'accent' }"
          :title="item.title?.()"
          :data-testid="item.testId"
          @click="item.onClick()"
        >
          <WorkbenchIcon v-if="item.icon" :name="item.icon" :size="12" />
          <span>{{ item.text() }}</span>
        </button>
        <span
          v-else
          class="vsc-status-item"
          :class="{ warning: item.tone?.() === 'warning', accent: item.tone?.() === 'accent' }"
          :title="item.title?.()"
          :data-testid="item.testId"
        >
          <WorkbenchIcon v-if="item.icon" :name="item.icon" :size="12" />
          <span>{{ item.text() }}</span>
        </span>
      </template>
    </div>

    <div class="vsc-statusbar-right">
      <template v-if="workbenchRegistry">
        <template v-for="item in workbenchRegistry.rightStatusBarItems.value" :key="item.id">
          <button
            v-if="item.onClick"
            type="button"
            class="vsc-status-item"
            :class="{ warning: item.tone?.() === 'warning', accent: item.tone?.() === 'accent' }"
            :title="item.title?.()"
            :data-testid="item.testId"
            @click="item.onClick()"
          >
            <WorkbenchIcon v-if="item.icon" :name="item.icon" :size="12" />
            <span>{{ item.text() }}</span>
          </button>
          <span
            v-else
            class="vsc-status-item"
            :class="{ warning: item.tone?.() === 'warning', accent: item.tone?.() === 'accent' }"
            :title="item.title?.()"
            :data-testid="item.testId"
          >
            <WorkbenchIcon v-if="item.icon" :name="item.icon" :size="12" />
            <span>{{ item.text() }}</span>
          </span>
        </template>
      </template>

      <button
        type="button"
        class="vsc-status-item vsc-status-bell"
        :class="{ active: notificationStore.centerOpen.value }"
        :aria-expanded="notificationStore.centerOpen.value"
        :title="
          notificationStore.doNotDisturb.value
            ? `通知中心（勿扰已开启 · ${notificationStore.unreadCount.value} 条未读）`
            : `通知中心（${notificationStore.unreadCount.value} 条未读）`
        "
        aria-label="通知中心"
        data-testid="statusbar-notifications-toggle"
        @click="notificationStore.toggleCenter()"
      >
        <WorkbenchIcon :name="notificationStore.doNotDisturb.value ? 'bell-off' : 'bell'" :size="12" />
        <b v-if="notificationStore.unreadCount.value" class="vsc-status-unread">
          {{ notificationStore.unreadCount.value }}
        </b>
      </button>
    </div>
  </footer>
</template>
