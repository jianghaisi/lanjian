import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import type {
  LanjianToolDefinition,
  LanjianToolPendingConfirmation,
  LanjianToolResult,
  WorkbenchUiToolAction,
  WorkbenchUiToolRequestEnvelope
} from '../../../contracts/mcp/tool-bus-contracts'
import { themePalettes, type ThemePalette, type ThemePaletteId } from './theme-palettes'
import { normalizeSettingsSectionId } from '../services/settings-navigation'
import { notificationStore } from '../../ui/feedback/notification-store'

declare global {
  interface Window {
    lanjianTools?: {
      list: () => Promise<LanjianToolDefinition[]>
      invoke: (name: string, args?: Record<string, unknown>, confirmToken?: string) => Promise<LanjianToolResult>
      confirm: (confirmToken: string) => Promise<LanjianToolResult>
      cancel: (confirmToken: string) => Promise<boolean>
      pendingConfirmations: () => Promise<LanjianToolPendingConfirmation[]>
    }
  }
}

export function useWorkbenchToolBridge(workspace: Record<string, any>) {
  const pendingToolConfirmations = ref<LanjianToolPendingConfirmation[]>([])
  const mcpPortLabel = ref('MCP 就绪')
  const cleanups: Array<() => void> = []

  async function refreshMcpStatusBadge() {
    const desktop = workspace.desktop?.value ?? workspace.desktop
    if (!desktop?.mcp?.status) return
    try {
      const status = await desktop.mcp.status()
      mcpPortLabel.value = status.running ? `MCP :${status.port}` : 'MCP 已停用'
    } catch {
      mcpPortLabel.value = 'MCP 离线'
    }
  }

  let reloadInflight = false
  let reloadQueued = false

  async function reloadWorkspaceAfterExternalMutation() {
    if (reloadInflight) {
      reloadQueued = true
      return
    }
    reloadInflight = true
    const desktop = workspace.desktop?.value ?? workspace.desktop
    if (!desktop) {
      reloadInflight = false
      return
    }
    try {
      if (typeof workspace.retryLibrary === 'function' && !workspace.current?.value) {
        await workspace.retryLibrary()
      }
      if (!workspace.current?.value) return
      // Re-sync outlines, chapters, profile, and unified markdown docs gently without creating phantom dirty states
      const wasTotalClean =
        !workspace.lastSavedTotalOutline || workspace.totalOutline?.value === workspace.lastSavedTotalOutline.value
      const wasVolumeClean =
        !workspace.lastSavedVolumeOutline || workspace.volumeOutline?.value === workspace.lastSavedVolumeOutline.value
      const wasProfileClean =
        !workspace.profileSavedSnapshot?.value ||
        JSON.stringify(workspace.bookProfile?.value) === workspace.profileSavedSnapshot.value

      const [
        bookProfile,
        foundation,
        realmsRes,
        powerSystem,
        cheatSystem,
        systemTemplateRes,
        sourcesRes,
        ideasRes,
        outlines,
        outlinePlanning,
        chapters
      ] = await Promise.all([
        desktop.workspace.getBookProfile().catch(() => null),
        desktop.workspace.getFoundation().catch(() => null),
        desktop.workspace.getRealms?.().catch(() => null),
        desktop.workspace.getPowerSystem?.().catch(() => null),
        desktop.workspace.getCheatSystem?.().catch(() => null),
        desktop.workspace.getSystemTemplate?.().catch(() => null),
        desktop.research?.listSources?.().catch(() => null),
        desktop.workspace.listIdeas?.().catch(() => null),
        desktop.outlines.list().catch(() => null),
        desktop.planning?.status?.().catch(() => null),
        desktop.chapters.list().catch(() => null)
      ])
      if (bookProfile && workspace.bookProfile && wasProfileClean) {
        Object.assign(workspace.bookProfile.value, bookProfile)
        if (workspace.profileSavedSnapshot) {
          workspace.profileSavedSnapshot.value = JSON.stringify(workspace.bookProfile.value)
        }
      }
      if (foundation && workspace.foundation) workspace.foundation.value = foundation
      if (realmsRes?.levels && workspace.realms) workspace.realms.value = realmsRes.levels
      if (powerSystem && workspace.powerSystem) workspace.powerSystem.value = powerSystem
      if (cheatSystem && workspace.cheatSystem) workspace.cheatSystem.value = cheatSystem
      if (systemTemplateRes && typeof systemTemplateRes.template === 'string' && workspace.systemTemplate) {
        workspace.systemTemplate.value = systemTemplateRes.template
      }
      if (sourcesRes?.sources && workspace.sourceCards) {
        workspace.sourceCards.value = sourcesRes.sources
      }
      if (Array.isArray(ideasRes) && workspace.ideas) {
        workspace.ideas.value = ideasRes
      }
      if (outlinePlanning && workspace.outlinePlanning) workspace.outlinePlanning.value = outlinePlanning
      if (outlines && workspace.totalOutline && outlines.total && wasTotalClean) {
        workspace.totalOutline.value = outlines.total.content
        if (workspace.lastSavedTotalOutline) {
          workspace.lastSavedTotalOutline.value = outlines.total.content
        }
      }
      if (outlines && workspace.volumeOutline && workspace.selectedVolume?.value && wasVolumeClean) {
        const volDoc = outlines.volumes?.find((v: any) => v.volume === workspace.selectedVolume.value)
        if (volDoc) {
          workspace.volumeOutline.value = volDoc.content
          if (workspace.lastSavedVolumeOutline) {
            workspace.lastSavedVolumeOutline.value = volDoc.content
          }
        }
      }
      if (chapters && workspace.chapters) {
        workspace.chapters.value = chapters
        if (workspace.selectedId?.value && !workspace.dirty?.value) {
          const activeCh = chapters.find((c: any) => c.id === workspace.selectedId.value)
          if (activeCh && typeof workspace.selectChapter === 'function') {
            await workspace.selectChapter(activeCh)
          }
        }
      }
      if (typeof workspace.rehydrateUnifiedMarkdown === 'function') {
        workspace.rehydrateUnifiedMarkdown()
      } else if (typeof workspace.reloadAllUnifiedMarkdownDocs === 'function') {
        await workspace.reloadAllUnifiedMarkdownDocs()
      }
      if (typeof workspace.refreshStandaloneOutlineCatalog === 'function') {
        await workspace.refreshStandaloneOutlineCatalog()
      }
      if (typeof workspace.refreshWorkflow === 'function') {
        await workspace.refreshWorkflow()
      }
    } catch {
      // Non-fatal background sync
    } finally {
      reloadInflight = false
      if (reloadQueued) {
        reloadQueued = false
        void reloadWorkspaceAfterExternalMutation()
      }
    }
  }

  async function executeUiAction(payload: WorkbenchUiToolAction): Promise<Record<string, unknown>> {
    if (payload.action === 'get-state') {
      return {
        hasBook: Boolean(workspace.current?.value),
        bookTitle: workspace.current?.value?.title ?? '',
        activeTabKind: workspace.activeTab?.value?.kind ?? '',
        activeRelativePath: workspace.activeTab?.value?.relativePath ?? '',
        splitActive: Boolean(workspace.splitTab?.value),
        leftSidebarOpen: Boolean(workspace.leftSidebarOpen?.value),
        bottomPanelOpen: Boolean(workspace.bottomPanelOpen?.value),
        assistantOpen: Boolean(workspace.assistantPresented?.value),
        theme: workspace.themeChoice?.value ?? 'astryx-light',
        summary: workspace.current?.value
          ? `当前打开《${workspace.current.value.title}》 · ${workspace.activeTab?.value?.relativePath || '工作台'}`
          : '当前位于书架视图'
      }
    }

    if (payload.action === 'set-theme') {
      const raw = payload.theme.trim().toLowerCase()
      let resolved: ThemePaletteId = 'astryx-dark'
      if (raw === 'dark' || raw === '暗色' || raw === '深色') resolved = 'astryx-dark'
      else if (raw === 'light' || raw === '浅色' || raw === '亮色') resolved = 'astryx-light'
      else if (raw === 'ink-night' || raw === '墨夜') resolved = 'moye'
      else if (raw === 'xuan-paper' || raw === '宣纸') resolved = 'xuanzhi'
      else {
        const match = themePalettes.find(
          (t: ThemePalette) => t.id.toLowerCase() === raw || t.label.toLowerCase().includes(raw)
        )
        if (match) resolved = match.id
      }
      if (typeof workspace.selectTheme === 'function') {
        await workspace.selectTheme(resolved)
      }
      return { theme: resolved, summary: `已切换工作台主题为 ${resolved}。` }
    }

    if (payload.action === 'notify') {
      notificationStore.notify({
        tone: payload.tone,
        title: payload.title,
        ...(payload.detail ? { detail: payload.detail } : {})
      })
      return { notified: true, summary: `已发送通知：${payload.title}` }
    }

    if (payload.action === 'layout-control') {
      const t = payload.target
      if (t === 'library') {
        await workspace.showWorkspaceLibrary?.()
        void nextTick(() => workspace.aimSkydivePointer?.('[data-testid="project-library"]', '返回作品书架'))
        return { target: t, summary: '已返回作品书架。' }
      }
      if (t === 'plugins-market') {
        if (workspace.pluginMarketOpen && !workspace.pluginMarketOpen.value) {
          await workspace.togglePluginMarket?.()
        }
        void nextTick(() => workspace.aimSkydivePointer?.('[data-testid="floating-plugins-window"]', '打开插件市场'))
        return { target: t, summary: '已打开插件市场。' }
      }
      if (t === 'settings') {
        const normalizedSection = payload.section ? normalizeSettingsSectionId(payload.section) : ''
        if (typeof workspace.openSettingsWindow === 'function') {
          workspace.openSettingsWindow(normalizedSection || undefined)
        } else {
          if (normalizedSection && workspace.settingsSection) {
            workspace.settingsSection.value = normalizedSection
          }
          if (workspace.current?.value) {
            await workspace.selectWorkspaceParent?.('settings')
          } else {
            workspace.openAppearanceSettings?.()
          }
        }
        void nextTick(() => workspace.aimSkydivePointer?.('[data-testid="floating-settings-window"]', '打开设置中心'))
        return { target: t, section: normalizedSection || null, summary: '已打开独立设置窗口。' }
      }
      if (t === 'ai-tab') {
        workspace.popoutAiWindow?.()
        void nextTick(() => workspace.aimSkydivePointer?.('[data-testid="floating-ai-window"]', '弹出 AI 助手'))
        return { target: t, summary: '已打开独立 AI 助手窗口。' }
      }
      if (t === 'left-sidebar') {
        const next = payload.visible ?? !workspace.leftSidebarOpen?.value
        if (Boolean(workspace.leftSidebarOpen?.value) !== next) workspace.toggleLeftSidebar?.()
        void nextTick(() => workspace.aimSkydivePointer?.('.vsc-sidebar, .vsc-activity-bar', next ? '展开侧边栏' : '收起侧边栏'))
        return { target: t, visible: next, summary: `${next ? '已展开' : '已收起'}左侧资源管理器。` }
      }
      if (t === 'bottom-panel') {
        const next = payload.visible ?? !workspace.bottomPanelOpen?.value
        if (Boolean(workspace.bottomPanelOpen?.value) !== next) workspace.toggleBottomPanel?.()
        void nextTick(() => workspace.aimSkydivePointer?.('[data-testid="vsc-bottom-panel"], .vsc-statusbar', next ? '展开底部审校面板' : '收起底部面板'))
        return { target: t, visible: next, summary: `${next ? '已展开' : '已收起'}底部审校与任务面板。` }
      }
      if (t === 'right-assistant') {
        const next = payload.visible ?? !workspace.assistantPresented?.value
        if (workspace.assistantPresented) workspace.assistantPresented.value = next
        void nextTick(() => workspace.aimSkydivePointer?.('#hosted-assistant-panel, .vsc-editor-area', next ? '展开 AI 副边栏' : '收起 AI 副边栏'))
        return { target: t, visible: next, summary: `${next ? '已展开' : '已收起'}右侧 AI 创作副边栏。` }
      }
      if (t === 'split-right') {
        const wantSplit = payload.visible ?? !workspace.splitTab?.value
        if (wantSplit) {
          if (workspace.activeTab?.value) workspace.splitEditorRight?.(workspace.activeTab.value)
        } else {
          workspace.closeSplitEditor?.()
        }
        void nextTick(() => workspace.aimSkydivePointer?.('.vsc-editor-split-pane, .vsc-editor-area', wantSplit ? '向右分屏对照' : '关闭分屏'))
        return { target: t, visible: wantSplit, summary: `${wantSplit ? '已开启向右分屏对照' : '已关闭右侧分屏'}。` }
      }
      if (t === 'focus-mode') {
        const next = payload.visible ?? !workspace.editorFocusMode?.value
        if (workspace.editorFocusMode) workspace.editorFocusMode.value = next
        return { target: t, visible: next, summary: `${next ? '已进入专注写作模式' : '已退出专注写作模式'}。` }
      }
    }

    if (payload.action === 'open-document') {
      const target = payload.target.trim()
      const lower = target.toLowerCase()
      const inSplit = Boolean(payload.inSplit)

      if (lower === 'plugins' || lower === 'plugin-market') {
        if (workspace.pluginMarketOpen && !workspace.pluginMarketOpen.value) {
          await workspace.togglePluginMarket?.()
        }
        return { opened: 'plugins', summary: '已打开插件市场标签页。' }
      }
      if (lower === 'ai-chat') {
        workspace.openAiChatTab?.()
        return { opened: 'ai-chat', summary: '已打开 AI 创作对话标签页。' }
      }
      if (lower === 'settings') {
        if (typeof workspace.openSettingsWindow === 'function') {
          workspace.openSettingsWindow()
        } else {
          await workspace.selectWorkspaceParent?.('settings')
        }
        void nextTick(() => workspace.aimSkydivePointer?.('[data-testid="floating-settings-window"]', '打开设置'))
        return { opened: 'settings', summary: '已打开设置窗口。' }
      }
      if (lower === 'chronicle' || lower.includes('纪事')) {
        if (workspace.pluginMarketOpen?.value) workspace.pluginMarketOpen.value = false
        await workspace.selectWorkspaceLeaf?.('event-timeline')
        void nextTick(() => workspace.aimSkydivePointer?.('.vsc-tabstrip, .vsc-editor-area', '打开纪事与沙盘'))
        return { opened: 'chronicle', summary: '已打开纪事与地图标签页。' }
      }
      if (lower === 'profile' || target.includes('作品定义')) {
        await workspace.openExplorerSettingMarkdown?.('profile', inSplit)
        void nextTick(() => workspace.aimSkydivePointer?.(inSplit ? '.vsc-editor-split-pane' : '.vsc-tabstrip, .vsc-editor-area', '打开作品定义'))
        return { opened: '设定/作品定义', inSplit, summary: '已打开《设定/作品定义》。' }
      }
      if (target.includes('总纲')) {
        await workspace.openExplorerTotalOutline?.(inSplit)
        void nextTick(() => workspace.aimSkydivePointer?.(inSplit ? '.vsc-editor-split-pane' : '.vsc-tabstrip, .vsc-editor-area', inSplit ? '分屏对照总纲' : '打开总纲.md'))
        return { opened: '总纲.md', inSplit, summary: `已在${inSplit ? '右侧分栏' : '主编辑区'}打开《总纲.md》。` }
      }
      if (target.includes('世界观')) {
        await workspace.openExplorerSettingMarkdown?.('world', inSplit)
        return { opened: '设定/世界观.md', inSplit, summary: '已打开《设定/世界观.md》。' }
      }
      if (target.includes('人物设定')) {
        await workspace.openExplorerSettingMarkdown?.('characters-foundation', inSplit)
        return { opened: '设定/人物设定.md', inSplit, summary: '已打开《设定/人物设定.md》。' }
      }
      if (target.includes('境界')) {
        await workspace.openExplorerSettingMarkdown?.('realms', inSplit)
        return { opened: '设定/境界与力量.md', inSplit, summary: '已打开《设定/境界与力量.md》。' }
      }
      if (target.includes('金手指') || target.includes('系统模板')) {
        await workspace.openExplorerSettingMarkdown?.('system-template', inSplit)
        return { opened: '设定/金手指与系统模板.md', inSplit, summary: '已打开《设定/金手指与系统模板.md》。' }
      }
      if (target.includes('灵感便签')) {
        await workspace.openExplorerMaterialMarkdown?.('ideas', inSplit)
        return { opened: '素材/灵感便签.md', inSplit, summary: '已打开《素材/灵感便签.md》。' }
      }
      if (target.includes('自备资料')) {
        await workspace.openExplorerMaterialMarkdown?.('manual-sources', inSplit)
        return { opened: '素材/自备资料.md', inSplit, summary: '已打开《素材/自备资料.md》。' }
      }
      if (target.includes('联网采风')) {
        await workspace.openExplorerMaterialMarkdown?.('web-research', inSplit)
        return { opened: '素材/联网采风.md', inSplit, summary: '已打开《素材/联网采风.md》。' }
      }

      const volMatch = /^卷纲\s*[:：]\s*(\d+)$/.exec(target) || /第\s*(\d+)\s*卷/.exec(target)
      if (volMatch && (target.startsWith('卷纲') || !target.includes('章'))) {
        const volNo = Number(volMatch[1])
        const volMeta = (workspace.outlinePlanning?.value?.volumes ?? []).find((v: any) => Number(v.volume) === volNo)
        await workspace.openExplorerVolumeOutline?.(volNo, volMeta?.title ?? '', inSplit)
        return { opened: `卷纲:${volNo}`, inSplit, summary: `已打开第 ${volNo} 卷卷纲。` }
      }

      const chMatch = /^(章纲|正文)\s*[:：]\s*(\d+)$/.exec(target)
      if (chMatch) {
        const kind = chMatch[1]
        const num = Number(chMatch[2])
        if (kind === '章纲') {
          const cat = (workspace.outlineFullCatalog?.value ?? []).find(
            (item: any) => Number(item.position ?? item.id) === num || Number(item.id) === num
          ) ?? (workspace.outlineFullCatalog?.value ?? [])[num - 1]
          if (cat) {
            await workspace.openExplorerChapterOutline?.(cat, inSplit)
            return { opened: target, inSplit, summary: `已打开第 ${cat.position ?? cat.id} 章章纲。` }
          }
        } else {
          const ch = (workspace.quickChapterItems?.value ?? []).find(
            (item: any) => Number(item.position) === num || Number(item.id) === num
          ) ?? (workspace.quickChapterItems?.value ?? [])[num - 1]
          if (ch) {
            await workspace.openExplorerProseChapter?.(ch, inSplit)
            return { opened: target, inSplit, summary: `已打开第 ${ch.position} 章正文。` }
          }
        }
      }
    }

    return { summary: '工作台已接收指令。' }
  }

  onMounted(() => {
    const desktop = workspace.desktop?.value ?? workspace.desktop
    if (!desktop) return

    void refreshMcpStatusBadge()
    if (desktop.toolBus?.pendingConfirmations) {
      void desktop.toolBus.pendingConfirmations().then((items: LanjianToolPendingConfirmation[]) => {
        pendingToolConfirmations.value = items
      }).catch(() => {})
    }

    if (desktop.toolBus) {
      window.lanjianTools = {
        list: () => desktop.toolBus.list(),
        invoke: (name, args = {}, confirmToken) =>
          desktop.toolBus.invoke({
            name,
            arguments: args,
            caller: 'sdk',
            ...(confirmToken ? { confirmToken } : {})
          }),
        confirm: token => desktop.toolBus.confirm(token),
        cancel: token => desktop.toolBus.cancelConfirmation(token),
        pendingConfirmations: () => desktop.toolBus.pendingConfirmations()
      }
    }

    const events = desktop.app?.toolBusEvents
    if (events) {
      cleanups.push(
        events.onUiRequest(async (envelope: WorkbenchUiToolRequestEnvelope) => {
          try {
            const data = await executeUiAction(envelope.payload)
            await nextTick()
            events.respondUiRequest({
              requestId: envelope.requestId,
              ok: true,
              data
            })
          } catch (err) {
            events.respondUiRequest({
              requestId: envelope.requestId,
              ok: false,
              error: err instanceof Error ? err.message : '前端执行失败'
            })
          }
        })
      )
      cleanups.push(
        events.onWorkspaceMutated(() => {
          void reloadWorkspaceAfterExternalMutation()
        })
      )
      cleanups.push(
        events.onConfirmationsChanged((items: LanjianToolPendingConfirmation[]) => {
          pendingToolConfirmations.value = items
          const latest = items[items.length - 1]
          if (latest && latest.caller === 'mcp') {
            notificationStore.snackbar(
              `外部 MCP 请求确认：${latest.summary}`,
              {
                label: '确认执行',
                onClick: () => {
                  void desktop.toolBus.confirm(latest.confirmToken).then((res: LanjianToolResult) => {
                    notificationStore.success(res.summary)
                  }).catch((err: unknown) => {
                    notificationStore.error(err instanceof Error ? err.message : '确认失败')
                  })
                }
              },
              { id: `mcp-confirm-${latest.confirmToken}`, tone: 'warning', durationMs: 15_000 }
            )
          }
        })
      )
    }

    const registry = workspace.workbenchRegistry
    if (registry) {
      cleanups.push(
        registry.registerStatusBarItem({
          id: 'lanjian.mcp.status',
          align: 'right',
          priority: 45,
          icon: 'cpu',
          text: () => mcpPortLabel.value,
          title: () => '全项目功能 MCP 协议服务（点击查看配置或复制客户端接入代码）',
          testId: 'statusbar-mcp-pill',
          onClick: () => {
            void executeUiAction({ action: 'layout-control', target: 'settings', section: 'advanced' })
          }
        })
      )
      cleanups.push(
        registry.registerStatusBarItem({
          id: 'lanjian.voice.skydive',
          align: 'right',
          priority: 46,
          icon: 'mic',
          tone: () => (workspace.voiceListening?.value ? 'accent' : 'default'),
          text: () => (workspace.voiceListening?.value ? 'Skydive 聆听中…' : '语音操控'),
          title: () => '唤醒 Skydive 实时语音项目操控 (Ctrl+Shift+V)',
          testId: 'statusbar-voice-pill',
          onClick: () => {
            workspace.toggleVoiceHud?.()
          }
        })
      )
      cleanups.push(
        registry.registerCommand({
          id: 'voice.toggleSkydiveHud',
          category: '语音与智能体',
          title: '唤醒 / 切换 Skydive 实时语音项目操控台',
          shortcut: 'Ctrl+Shift+V',
          order: 15,
          keywords: ['voice', 'skydive', '语音', '麦克风', '控制', '操作'],
          handler: () => workspace.toggleVoiceHud?.()
        })
      )
      cleanups.push(
        registry.registerCommand({
          id: 'mcp.openSettings',
          category: 'MCP 与扩展',
          title: '查看 MCP 协议端点并复制客户端接入配置 (stdio / HTTP)',
          order: 16,
          keywords: ['mcp', 'tool', 'Claude', 'Cursor', 'Antigravity', 'Codex', '协议', '工具'],
          handler: () => executeUiAction({ action: 'layout-control', target: 'settings', section: 'advanced' })
        })
      )
      cleanups.push(
        registry.registerCommand({
          id: 'models.openLocalFeedStore',
          category: '模型',
          title: '打开本地模型超市与远程链接自动更新通道',
          order: 17,
          keywords: ['local', 'model', 'gguf', 'feed', 'hf-mirror', '镜像', '模型超市', '自动更新'],
          handler: () => executeUiAction({ action: 'layout-control', target: 'settings', section: 'local-models' })
        })
      )
    }
  })

  onBeforeUnmount(() => {
    for (const dispose of cleanups.splice(0)) dispose()
    if (window.lanjianTools) delete window.lanjianTools
  })

  return {
    pendingToolConfirmations,
    mcpPortLabel,
    refreshMcpStatusBadge,
    executeUiAction
  }
}
