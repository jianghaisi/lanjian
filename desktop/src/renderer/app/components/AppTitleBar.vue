<script setup lang="ts">
import { defineAsyncComponent } from 'vue'
import BookTabs from '../../features/library/components/BookTabs.vue'
import BrandMark from '../../ui/BrandMark.vue'
import WorkbenchIcon from '../../ui/WorkbenchIcon.vue'
import { useWorkspace } from '../workspace-context'

/** VS Code 36px 三段式 Command Center 顶栏：左侧作品切换、正中 Ctrl+P 搜索栏、右侧扁平面板开关与窗口控制。 */
const workspace = useWorkspace()
const {
  desktop,
  openBookTabs,
  current,
  taskNotice,
  busy,
  readAllTasks,
  openAiBackgroundTask,
  inspirationSelectBook,
  closeBookTab,
  inspirationShowWorks,
  toggleGuidance,
  active,
  inspirationOpen,
  toggleSettings,
  toggleInspiration,
  pluginMarketOpen,
  togglePluginMarket,
  assistantAvailable,
  assistantPresented,
  toggleRightAgentSidebar,
  agentInEditorTab,
  leftSidebarOpen,
  toggleLeftSidebar,
  bottomPanelOpen,
  toggleBottomPanel,
  settingsWindowOpen,
  openQuickChapterSearch,
  openCommandPalette,
  voiceHudOpen,
  voiceListening,
  toggleVoiceHud,
  bookTabs
} = workspace
const HostedAccount = defineAsyncComponent(() => import('./HostedAccount.vue'))
</script>

<template>
  <header v-if="desktop" class="vsc-titlebar-wrap">
    <BookTabs
      ref="bookTabs"
      :hide-window-controls="false"
      :books="openBookTabs"
      :current-path="current?.path"
      :compact-tools="true"
      :task-notice="taskNotice"
      :disabled="Boolean(busy)"
      :read-tasks="readAllTasks"
      @task="openAiBackgroundTask"
      @select="inspirationSelectBook"
      @close="closeBookTab"
      @library="inspirationShowWorks"
    >
      <template #leading>
        <div class="vsc-titlebar-brand" aria-label="岚笺">
          <BrandMark class="vsc-titlebar-logo" />
          <span class="vsc-titlebar-appname">岚笺</span>
        </div>
      </template>

      <template #center>
        <div class="vsc-command-center-group">
          <button
            v-if="current"
            class="vsc-command-search"
            type="button"
            data-testid="open-quick-chapter"
            title="快速打开文档与章节 (Ctrl+P) · 输入 > 执行全局命令"
            aria-label="快速打开章节"
            aria-keyshortcuts="Control+p Meta+p"
            @click="openQuickChapterSearch"
          >
            <WorkbenchIcon name="search" :size="13" />
            <span class="vsc-command-search-text">{{ current.title }} — 搜索 .md 文档或输入 &gt; 命令</span>
            <kbd>Ctrl+P</kbd>
          </button>
          <button
            v-else
            class="vsc-command-search"
            type="button"
            title="打开工作台全局命令面板 (Ctrl+Shift+P)"
            aria-label="打开工作台命令面板"
            data-testid="open-shelf-command-palette"
            @click="openCommandPalette"
          >
            <WorkbenchIcon name="command" :size="13" />
            <span class="vsc-command-search-text">岚笺 — 搜索工作台命令与主题设置</span>
            <kbd>Ctrl+Shift+P</kbd>
          </button>
          <button
            v-if="current"
            type="button"
            class="vsc-command-mode-btn"
            title="打开全局命令面板 (Ctrl+Shift+P / >)"
            aria-label="打开全局命令面板"
            data-testid="open-command-palette"
            @click="openCommandPalette"
          >
            <WorkbenchIcon name="command" :size="13" />
          </button>
        </div>
      </template>

      <template #actions>
        <div v-if="current" class="vsc-layout-toggles" role="group" aria-label="工作台面板显隐">
          <button
            type="button"
            class="vsc-icon-btn"
            :class="{ active: leftSidebarOpen }"
            :aria-pressed="leftSidebarOpen"
            aria-label="切换左侧资源管理器边栏"
            title="切换左侧主边栏 (Ctrl+B)"
            data-testid="toggle-left-sidebar"
            @click="toggleLeftSidebar()"
          >
            <WorkbenchIcon name="panel-left" :size="15" />
          </button>
          <button
            type="button"
            class="vsc-icon-btn"
            :class="{ active: bottomPanelOpen }"
            :aria-pressed="bottomPanelOpen"
            aria-label="切换底部审校与账本面板"
            title="切换底部三标签面板 (Ctrl+J)"
            data-testid="toggle-bottom-panel"
            @click="toggleBottomPanel()"
          >
            <WorkbenchIcon name="panel-bottom" :size="15" />
          </button>
          <button
            v-if="assistantAvailable"
            type="button"
            class="vsc-icon-btn assistant-toggle"
            :class="{ active: assistantPresented }"
            :aria-pressed="assistantPresented"
            :aria-label="assistantPresented ? '收起 AI 助手窗口' : '打开 AI 助手窗口'"
            title="切换独立 AI 助手窗口"
            aria-controls="assistant-drawer"
            :aria-expanded="assistantPresented"
            data-testid="toggle-right-sidebar"
            @click="toggleRightAgentSidebar()"
          >
            <WorkbenchIcon name="panel-right" :size="15" />
          </button>
        </div>

        <span v-if="current" class="vsc-titlebar-sep" aria-hidden="true" />

        <button
          class="vsc-icon-btn"
          type="button"
          data-testid="titlebar-voice-toggle"
          aria-label="Skydive 语音操控"
          title="Skydive 实时语音操控项目 (Ctrl+Shift+V)"
          :class="{ active: voiceHudOpen || voiceListening }"
          :aria-pressed="Boolean(voiceHudOpen || voiceListening)"
          @click="toggleVoiceHud()"
        >
          <WorkbenchIcon :name="voiceListening ? 'radio' : 'mic'" :size="15" />
        </button>

        <template v-if="!current">
          <button
            class="vsc-icon-btn"
            type="button"
            data-testid="open-inspiration-library"
            aria-label="知识库"
            title="灵感知识库"
            :class="{ active: inspirationOpen }"
            :aria-pressed="inspirationOpen"
            @click="toggleInspiration"
          >
            <WorkbenchIcon name="library" :size="15" />
          </button>

          <button
            v-if="desktop.app.platform !== 'browser'"
            class="vsc-icon-btn"
            type="button"
            data-testid="open-plugin-market"
            aria-label="插件市场"
            title="写作插件扩展"
            :class="{ active: pluginMarketOpen }"
            :aria-pressed="pluginMarketOpen"
            @click="togglePluginMarket"
          >
            <WorkbenchIcon name="plugins" :size="15" />
          </button>

          <button
            class="vsc-icon-btn"
            type="button"
            data-activity="settings"
            data-testid="titlebar-open-settings"
            aria-label="设置"
            title="设置 (Ctrl+,)"
            :class="{ active: settingsWindowOpen }"
            :aria-pressed="settingsWindowOpen"
            @click="toggleSettings"
          >
            <WorkbenchIcon name="settings" :size="15" />
          </button>
        </template>

        <HostedAccount v-if="desktop.app.hosted" :api="desktop.app.hosted" :library="!current" />
      </template>
    </BookTabs>
  </header>
</template>
