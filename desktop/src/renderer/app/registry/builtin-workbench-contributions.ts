import { measureManuscript } from '../../../contracts/manuscript/manuscript-metrics'
import { notificationStore } from '../../ui/feedback/notification-store'
import type { WorkbenchRegistry } from './workbench-registry'

/**
 * Registers all built-in V3 workbench views, bottom panel tabs, status bar items,
 * workspace banners, and Command Center (`>` / Ctrl+Shift+P) commands onto a WorkbenchRegistry.
 */
export function registerBuiltinWorkbenchContributions(
  registry: WorkbenchRegistry,
  workspace: Record<string, any>
): () => void {
  const disposers: Array<() => void> = []

  const activateExplorer = async () => {
    workspace.selectSidebarActivity?.('explorer')
    if (workspace.inspirationOpen?.value) await workspace.toggleInspiration?.()
    if (workspace.pluginMarketOpen?.value) await workspace.togglePluginMarket?.()
  }

  const activateSearch = async () => {
    workspace.selectSidebarActivity?.('search')
    if (workspace.inspirationOpen?.value) await workspace.toggleInspiration?.()
    if (workspace.pluginMarketOpen?.value) await workspace.togglePluginMarket?.()
  }

  // 1. Left 48px Activity Bar Contributions (Lean Pure .md VS Code Model)
  disposers.push(
    registry.registerActivityItem({
      id: 'builtin.explorer',
      group: 'primary',
      order: 10,
      icon: 'files',
      label: '资源管理器',
      title: '作品资源管理器（设定 / 素材 / 总纲.md / 卷纲 / 章纲 / 正文）',
      testId: 'activity-explorer',
      dataActivity: 'desk',
      isActive: () =>
        Boolean(
          workspace.leftSidebarOpen?.value &&
            workspace.sidebarActivity?.value !== 'search'
        ),
      onSelect: activateExplorer
    }),
    registry.registerActivityItem({
      id: 'builtin.search',
      group: 'primary',
      order: 15,
      icon: 'search',
      label: '全书搜索',
      title: '跨文件夹全文搜索总纲、卷纲、章纲、正文、设定与素材',
      testId: 'activity-search',
      isActive: () =>
        Boolean(
          workspace.leftSidebarOpen?.value &&
            workspace.sidebarActivity?.value === 'search'
        ),
      onSelect: activateSearch
    }),
    registry.registerActivityItem({
      id: 'builtin.plugins',
      group: 'primary',
      order: 30,
      icon: 'plugins',
      label: '插件扩展',
      title: '写作插件市场、本书插件编排与个人插件编写（独立窗口）',
      testId: 'activity-plugins',
      when: () => workspace.desktop?.app?.platform !== 'browser',
      isActive: () => Boolean(workspace.pluginMarketOpen?.value),
      onSelect: () => workspace.togglePluginMarket?.()
    }),
    registry.registerActivityItem({
      id: 'builtin.inspiration',
      group: 'utility',
      order: 10,
      icon: 'library',
      label: '灵感知识库',
      title: '灵感知识库（独立窗口）',
      testId: 'activity-inspiration',
      isActive: () => Boolean(workspace.inspirationOpen?.value),
      onSelect: () => workspace.toggleInspiration?.()
    }),
    registry.registerActivityItem({
      id: 'builtin.settings',
      group: 'utility',
      order: 20,
      icon: 'settings',
      label: '设置',
      title: '打开设置窗口 (Ctrl+,)',
      testId: 'activity-settings',
      dataActivity: 'settings',
      dataNavParent: 'settings',
      isActive: () => Boolean(workspace.settingsWindowOpen?.value),
      onSelect: () => workspace.openSettingsWindow?.()
    })
  )

  // 2. Bottom Panel 3-Tab Contributions
  disposers.push(
    registry.registerBottomPanelTab({
      id: 'review',
      order: 10,
      icon: 'review',
      label: '正文审校意见',
      testId: 'bottom-tab-review',
      badge: () => (workspace.reviewFindingCount?.value ? workspace.reviewFindingCount.value : null)
    }),
    registry.registerBottomPanelTab({
      id: 'facts',
      order: 20,
      icon: 'layers',
      label: '上下文事实包账本',
      testId: 'bottom-tab-facts'
    }),
    registry.registerBottomPanelTab({
      id: 'tasks',
      order: 30,
      icon: 'zap',
      label: 'AI 后台任务',
      testId: 'bottom-tab-tasks',
      badge: () => (workspace.taskCenterItems?.value?.length ? workspace.taskCenterItems.value.length : null)
    })
  )

  // 3. 24px Status Bar Contributions
  disposers.push(
    registry.registerStatusBarItem({
      id: 'builtin.status.storage',
      align: 'left',
      priority: 100,
      icon: 'database',
      when: () => Boolean(workspace.current?.value),
      title: () => '查看 SQLite 与可读镜像存储状态',
      text: () => {
        const mode = workspace.sqliteStorageStatus?.value?.storageMode
        if (mode === 'sqlite') return 'SQLite 正式权威 · 分卷 .md 镜像同步'
        if (mode === 'shadow') return 'SQLite 影子校验中'
        return '本地文件存储'
      },
      onClick: () => {
        workspace.openSettingsWindow?.('project')
      }
    }),
    registry.registerStatusBarItem({
      id: 'builtin.status.shelf',
      align: 'left',
      priority: 100,
      icon: 'shelf',
      when: () => !workspace.current?.value,
      text: () => '岚笺 V3 · 纯单窗创作工作台'
    }),
    registry.registerStatusBarItem({
      id: 'builtin.status.mirror-migration',
      align: 'left',
      priority: 90,
      icon: 'alert',
      tone: () => 'warning',
      testId: 'statusbar-mirror-migration-trigger',
      when: () => Boolean(workspace.current?.value && workspace.mirrorLayoutPreview?.value?.required),
      title: () => '检测到旧版平铺 .md 镜像，点击预览并一键备份升级为分卷 .md 目录',
      text: () => `待升级分卷 .md 目录 (${workspace.mirrorLayoutPreview?.value?.items?.length ?? 0})`,
      onClick: () => workspace.openMirrorLayoutMigrationDialog?.()
    }),
    registry.registerStatusBarItem({
      id: 'builtin.status.review',
      align: 'left',
      priority: 80,
      icon: 'review',
      when: () => Boolean(workspace.current?.value),
      title: () => '打开底部审校与事实包面板 (Ctrl+J)',
      text: () => `审校 ${workspace.reviewFindingCount?.value ?? 0}`,
      onClick: () => workspace.openBottomPanelTab?.('review')
    }),
    registry.registerStatusBarItem({
      id: 'builtin.status.spec',
      align: 'right',
      priority: 90,
      when: () => Boolean(workspace.current?.value),
      text: () =>
        `规格：${workspace.outlinePlanning?.value?.volumes?.length || workspace.bookProfile?.value?.plannedVolumes || 1} 卷 × 每卷 ${workspace.bookProfile?.value?.chaptersPerVolume || 30} 章`
    }),
    registry.registerStatusBarItem({
      id: 'builtin.status.realms',
      align: 'right',
      priority: 80,
      when: () => Boolean(workspace.current?.value && workspace.realms?.value?.length),
      text: () => `境界阶梯 ${workspace.realms?.value?.length ?? 0} 阶`
    }),
    registry.registerStatusBarItem({
      id: 'builtin.status.save',
      align: 'right',
      priority: 70,
      when: () => Boolean(workspace.current?.value),
      text: () => {
        if (!workspace.selectedId?.value) return '就绪'
        const s = workspace.saveState?.value
        if (s === 'saving') return '正在保存…'
        if (s === 'dirty') return '未保存更改'
        if (s === 'error') return '保存异常'
        return '已保存'
      }
    }),
    registry.registerStatusBarItem({
      id: 'builtin.status.chapter-words',
      align: 'right',
      priority: 60,
      when: () => Boolean(workspace.current?.value && workspace.selectedId?.value),
      text: () => {
        const liveText = workspace.chapterContent?.value
        const count =
          typeof liveText === 'string' && liveText.length > 0
            ? measureManuscript(liveText).wordCount
            : Number(workspace.selectedChapterRecord?.value?.word_count || 0)
        return `本章 ${count.toLocaleString()} 字`
      }
    }),
    registry.registerStatusBarItem({
      id: 'builtin.status.book-words',
      align: 'right',
      priority: 50,
      when: () => Boolean(workspace.current?.value),
      text: () =>
        `全书 ${workspace.chapters?.value?.length ?? 0} 章 · ${(workspace.liveProjectWordCount?.value || 0).toLocaleString()} 字`
    })
  )

  // 4. Global Top Workbench Notification Banners
  disposers.push(
    registry.registerBanner({
      id: 'builtin.banner.draft-conflict',
      order: 10,
      tone: () => 'warning',
      title: () => '草稿版本冲突',
      when: () => Boolean(workspace.current?.value && workspace.bookDraftConflicts?.value?.length),
      message: () => {
        const c = workspace.bookDraftConflicts.value[0]
        return `《${workspace.current.value.title}》的${c.label}已更新。此标签还有未保存的输入，请选择保留哪一份。`
      },
      testId: 'banner-book-draft-conflict',
      actions: () => {
        const c = workspace.bookDraftConflicts.value?.[0]
        if (!c) return []
        const disabled = Boolean(workspace.workspaceOpening?.value || workspace.busy?.value)
        return [
          {
            label: '恢复标签输入',
            primary: true,
            disabled,
            onClick: () => workspace.resolveBookDraftConflict?.(c.key, true)
          },
          {
            label: '使用最新资料',
            disabled,
            onClick: () => workspace.resolveBookDraftConflict?.(c.key, false)
          }
        ]
      }
    }),
    registry.registerBanner({
      id: 'builtin.banner.mirror-migration',
      order: 20,
      tone: () => 'info',
      title: () => '分卷 .md 目录升级',
      when: () => Boolean(workspace.current?.value && workspace.mirrorLayoutPreview?.value?.required),
      message: () =>
        `检测到 ${workspace.mirrorLayoutPreview.value.items?.length ?? 0} 份旧版平铺 .md 镜像，可先完整备份再原子升级为分卷目录规范。`,
      testId: 'banner-mirror-migration',
      dismissible: true,
      actions: () => [
        {
          label: '预览并迁移',
          primary: true,
          onClick: () => workspace.openMirrorLayoutMigrationDialog?.()
        }
      ]
    }),
    registry.registerBanner({
      id: 'builtin.banner.ledger-locked',
      order: 30,
      tone: () => 'locked',
      title: () => '只读安全保护',
      when: () => Boolean(workspace.current?.value && workspace.chapterOrderIssue?.value),
      message: () => '章节顺序账本待核对，已暂停自动覆盖与 AI 改写；本地原文件安全保留。',
      testId: 'banner-chapter-order-locked',
      dismissible: true,
      actions: () => [
        {
          label: '查看底部诊断',
          onClick: () => workspace.openBottomPanelTab?.('review')
        }
      ]
    })
  )

  // 5. Global Command Center Commands (`>` / Ctrl+Shift+P)
  disposers.push(
    registry.registerCommand({
      id: 'view.toggleLeftSidebar',
      category: '视图与布局',
      title: '切换左侧资源管理器边栏',
      shortcut: 'Ctrl+B',
      order: 10,
      keywords: ['sidebar', 'explorer', '左边栏', '目录'],
      when: () => Boolean(workspace.current?.value),
      handler: () => workspace.toggleLeftSidebar?.()
    }),
    registry.registerCommand({
      id: 'view.toggleBottomPanel',
      category: '视图与布局',
      title: '切换底部审校与事实包面板',
      shortcut: 'Ctrl+J',
      order: 12,
      keywords: ['bottom', 'panel', '审校', '底栏'],
      when: () => Boolean(workspace.current?.value),
      handler: () => workspace.toggleBottomPanel?.()
    }),
    registry.registerCommand({
      id: 'view.toggleRightAgentSidebar',
      category: '视图与布局',
      title: '切换右侧 AI 创作对话副边栏',
      order: 14,
      keywords: ['ai', 'assistant', '右边栏', '助笔'],
      when: () => Boolean(workspace.current?.value && workspace.assistantAvailable?.value),
      handler: () => workspace.toggleRightAgentSidebar?.()
    }),
    registry.registerCommand({
      id: 'ai.openFloatingWindow',
      category: 'AI 创作',
      title: '弹出 / 切换独立浮动 AI 助手窗口',
      order: 20,
      keywords: ['ai', 'chat', '对话', 'agent', '独立窗口', '浮动'],
      when: () => Boolean(workspace.current?.value),
      handler: () => workspace.popoutAiWindow?.()
    }),
    registry.registerCommand({
      id: 'editor.splitRight',
      category: '编辑器',
      title: '向右分栏对照当前文档 (Split Editor Right)',
      order: 25,
      keywords: ['split', '分栏', '对照'],
      when: () => Boolean(workspace.current?.value && workspace.activeTab?.value && workspace.activeTab.value.kind !== 'ai-chat'),
      handler: () => workspace.splitEditorRight?.(workspace.activeTab?.value)
    }),
    registry.registerCommand({
      id: 'writing.newChapter',
      category: '创作与谋篇',
      title: '新建正文章节 .md',
      order: 30,
      keywords: ['new', 'chapter', '新建', '章节'],
      when: () => Boolean(workspace.current?.value && !workspace.chapterOrderIssue?.value),
      handler: async () => {
        await workspace.newChapter?.()
        const ch = (workspace.chapters?.value ?? []).find((c: any) => c.id === workspace.selectedId?.value)
        if (ch) await workspace.openExplorerProseChapter?.(ch, false)
      }
    }),
    registry.registerCommand({
      id: 'planning.openTotalOutline',
      category: '创作与谋篇',
      title: '打开全书 总纲.md',
      order: 32,
      keywords: ['outline', '总纲', '大纲'],
      when: () => Boolean(workspace.current?.value),
      handler: () => workspace.openExplorerTotalOutline?.(false)
    }),
    registry.registerCommand({
      id: 'planning.openForeshadowRelations',
      category: '创作与谋篇',
      title: '打开 设定/伏笔与关系.md',
      order: 33,
      keywords: ['foreshadow', 'relations', '伏笔', '关系', '设定'],
      when: () => Boolean(workspace.current?.value),
      handler: () => workspace.openExplorerSettingMarkdown?.('foreshadow-relations', false)
    }),
    registry.registerCommand({
      id: 'review.checkCurrentProse',
      category: '创作与谋篇',
      title: '按需检查当前章节正文（附原句依据）',
      order: 35,
      keywords: ['review', 'check', '审校', '检查正文'],
      when: () => Boolean(workspace.current?.value && workspace.selectedId?.value),
      handler: async () => {
        workspace.openBottomPanelTab?.('review')
        if (!workspace.busy?.value) await workspace.recheckSavedManuscript?.()
      }
    }),
    registry.registerCommand({
      id: 'notifications.toggleCenter',
      category: '通知与专注',
      title: '打开 / 收起历史通知中心',
      order: 40,
      keywords: ['notification', 'toast', '通知', '历史'],
      handler: () => notificationStore.toggleCenter()
    }),
    registry.registerCommand({
      id: 'notifications.toggleDnd',
      category: '通知与专注',
      title: '切换勿扰模式（专注码字静默收拢通知）',
      order: 42,
      keywords: ['dnd', 'focus', '勿扰', '静默'],
      handler: () => {
        const next = !notificationStore.doNotDisturb.value
        notificationStore.setDoNotDisturb(next)
        if (!next) notificationStore.info('已关闭勿扰模式，恢复实时浮动通知')
      }
    }),
    registry.registerCommand({
      id: 'theme.astryxLight',
      category: '外观与主题',
      title: '切换主题：Astryx 浅色',
      order: 50,
      keywords: ['theme', 'light', 'astryx', '浅色', '主题'],
      handler: () => {
        workspace.selectTheme?.('astryx-light')
        notificationStore.success('已切换为 Astryx 浅色主题')
      }
    }),
    registry.registerCommand({
      id: 'theme.astryxDark',
      category: '外观与主题',
      title: '切换主题：Astryx 深色',
      order: 51,
      keywords: ['theme', 'dark', 'astryx', '深色', '暗色', '主题'],
      handler: () => {
        workspace.selectTheme?.('astryx-dark')
        notificationStore.success('已切换为 Astryx 深色主题')
      }
    }),
    registry.registerCommand({
      id: 'workbench.openSettings',
      category: '工作台',
      title: '打开设置窗口',
      shortcut: 'Ctrl+,',
      order: 60,
      keywords: ['settings', '设置', '模型', '壁纸'],
      handler: () => workspace.openSettingsWindow?.()
    }),
    registry.registerCommand({
      id: 'workbench.openPlugins',
      category: '工作台',
      title: '打开写作插件市场与本书编排',
      order: 62,
      keywords: ['plugin', '插件', '市场'],
      when: () => Boolean(workspace.current?.value && workspace.desktop?.app?.platform !== 'browser'),
      handler: () => workspace.togglePluginMarket?.()
    }),
    registry.registerCommand({
      id: 'workbench.openInspiration',
      category: '工作台',
      title: '打开灵感知识库',
      order: 64,
      keywords: ['inspiration', '知识库', '灵感'],
      handler: () => workspace.toggleInspiration?.()
    }),
    registry.registerCommand({
      id: 'workbench.mirrorLayoutDialog',
      category: '工作台',
      title: '查看或执行分卷 .md 镜像目录对账迁移',
      order: 66,
      keywords: ['mirror', 'migration', '迁移', '目录'],
      when: () => Boolean(workspace.current?.value),
      handler: () => workspace.openMirrorLayoutMigrationDialog?.()
    }),
    registry.registerCommand({
      id: 'workbench.returnToShelf',
      category: '工作台',
      title: '返回我的作品书架',
      order: 70,
      keywords: ['library', 'bookshelf', '书架', '我的作品'],
      when: () => Boolean(workspace.current?.value),
      handler: () => workspace.inspirationShowWorks?.()
    })
  )

  return () => {
    while (disposers.length) {
      disposers.pop()?.()
    }
  }
}
