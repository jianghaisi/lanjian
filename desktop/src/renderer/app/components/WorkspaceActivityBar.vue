<script setup lang="ts">
import WorkbenchIcon from '../../ui/WorkbenchIcon.vue'
import { useWorkspace } from '../workspace-context'

/** VS Code 48px 左侧纯线性 SVG 活动栏：基于 WorkbenchContributionRegistry 声明式渲染，支持模块与插件动态注册。 */
const workspace = useWorkspace()
const { current, workbenchRegistry } = workspace
</script>

<template>
  <nav v-if="current && workbenchRegistry" class="vsc-activitybar" aria-label="工作台活动栏" data-testid="vsc-activitybar">
    <div class="vsc-activitybar-group">
      <button
        v-for="item in workbenchRegistry.primaryActivityItems.value"
        :key="item.id"
        type="button"
        class="vsc-activity-btn creation-activity"
        :class="{ selected: item.isActive() }"
        :title="item.title"
        :aria-label="item.label"
        :data-activity="item.dataActivity"
        :data-nav-parent="item.dataNavParent"
        :data-testid="item.testId"
        @click="item.onSelect()"
      >
        <WorkbenchIcon :name="item.icon" :size="20" />
        <span v-if="item.badge?.()" class="vsc-activity-badge">{{ item.badge() }}</span>
      </button>
    </div>

    <div class="vsc-activitybar-group">
      <button
        v-for="item in workbenchRegistry.utilityActivityItems.value"
        :key="item.id"
        type="button"
        class="vsc-activity-btn utility-activity"
        :class="{ selected: item.isActive() }"
        :title="item.title"
        :aria-label="item.label"
        :data-activity="item.dataActivity"
        :data-nav-parent="item.dataNavParent"
        :data-testid="item.testId"
        @click="item.onSelect()"
      >
        <WorkbenchIcon :name="item.icon" :size="20" />
        <span v-if="item.badge?.()" class="vsc-activity-badge">{{ item.badge() }}</span>
      </button>
    </div>
  </nav>
</template>
