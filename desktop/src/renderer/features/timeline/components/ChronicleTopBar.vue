<script setup lang="ts">
import WorkbenchIcon from '../../../ui/WorkbenchIcon.vue'
import { useWorkspace } from '../../../app/workspace-context'

defineProps<{
  mode: 'events' | 'archive' | 'panel' | 'foreshadows' | 'map'
}>()

const workspace = useWorkspace()

const tabs = [
  { mode: 'events', leafId: 'event-timeline', label: '纪事时间线', icon: 'chronicle', testId: 'chronicle-top-tab-events' },
  { mode: 'archive', leafId: 'characters', label: '设定与关系档案', icon: 'users', testId: 'chronicle-top-tab-archive' },
  { mode: 'panel', leafId: 'chapter-panel', label: '全书档案总览', icon: 'layers', testId: 'chronicle-top-tab-panel' },
  { mode: 'foreshadows', leafId: 'foreshadows', label: '伏笔账本', icon: 'lightbulb', testId: 'chronicle-top-tab-foreshadows' },
  { mode: 'map', leafId: 'world-map', label: '二维沙盘地图', icon: 'map', testId: 'chronicle-top-tab-map' }
] as const

function switchTab(leafId: string) {
  void workspace.selectWorkspaceLeaf?.(leafId)
}
</script>

<template>
  <header class="vsc-chronicle-topbar" data-testid="chronicle-top-bar">
    <nav class="vsc-chronicle-tabs" role="tablist" aria-label="纪事与沙盘视图切换">
      <button
        v-for="tab in tabs"
        :key="tab.mode"
        type="button"
        role="tab"
        class="vsc-chronicle-tab"
        :class="{ active: mode === tab.mode }"
        :aria-selected="mode === tab.mode"
        :data-testid="tab.testId"
        @click="switchTab(tab.leafId)"
      >
        <WorkbenchIcon :name="tab.icon" :size="14" />
        <span>{{ tab.label }}</span>
      </button>
    </nav>
    <div class="vsc-chronicle-actions">
      <slot name="actions" />
    </div>
  </header>
</template>

<style scoped>
.vsc-chronicle-topbar {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 40px;
  padding: 4px 14px;
  border-bottom: 1px solid var(--vsc-border, var(--line));
  background: var(--vsc-bg-sidebar, var(--surface-raised));
  flex-wrap: wrap;
}

.vsc-chronicle-tabs {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
}

.vsc-chronicle-tab {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 28px;
  padding: 0 10px;
  border: 1px solid transparent;
  border-radius: 5px;
  background: transparent;
  color: var(--vsc-fg-muted, var(--muted));
  font: 500 12.5px/1 var(--sans);
  cursor: pointer;
  white-space: nowrap;
  transition: background 120ms ease, color 120ms ease, border-color 120ms ease;
}

.vsc-chronicle-tab:hover {
  color: var(--vsc-fg, var(--ink));
  background: var(--vsc-bg-hover, color-mix(in srgb, var(--ink) 5%, transparent));
}

.vsc-chronicle-tab.active {
  color: var(--vsc-fg, var(--ink));
  font-weight: 600;
  background: var(--vsc-bg-editor, var(--surface));
  border-color: var(--vsc-border, var(--line));
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.04);
}

.vsc-chronicle-actions {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
</style>
