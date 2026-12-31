import { computed, reactive, shallowReactive, type Component } from 'vue'
import type { AlertTone, BannerAction, BannerItem } from '../../ui/feedback/feedback-types'

export type DisposeFn = () => void

export interface ActivityBarContribution {
  id: string
  group: 'primary' | 'utility'
  order: number
  icon: string
  label: string
  title: string
  testId?: string
  dataActivity?: string
  dataNavParent?: string
  when?: () => boolean
  isActive: () => boolean
  badge?: () => number | string | null
  onSelect: () => void | Promise<void>
}

export interface BottomPanelTabContribution {
  id: string
  order: number
  icon: string
  label: string
  testId?: string
  when?: () => boolean
  badge?: () => number | null
  component?: Component
}

export interface StatusBarContribution {
  id: string
  align: 'left' | 'right'
  /** Higher priority renders closer to the outer edge (matches VS Code StatusBar priority). */
  priority: number
  icon?: string
  tone?: () => 'default' | 'warning' | 'accent'
  testId?: string
  title?: () => string
  text: () => string
  when?: () => boolean
  onClick?: () => void | Promise<void>
}

export interface WorkbenchCommandContribution {
  id: string
  title: string
  category: string
  order?: number
  keywords?: string[]
  shortcut?: string
  icon?: string
  when?: () => boolean
  handler: () => void | Promise<void>
}

export interface BannerContribution {
  id: string
  order: number
  tone: () => AlertTone
  title?: () => string
  message: () => string
  testId?: string
  dismissible?: boolean
  when: () => boolean
  actions?: () => BannerAction[]
  onDismiss?: () => void
}

export interface EditorLoaderContribution {
  kind: string
  badgeLabel: string
  icon: string
  component?: Component
}

export function createWorkbenchRegistry() {
  const activityItems = shallowReactive(new Map<string, ActivityBarContribution>())
  const bottomTabs = shallowReactive(new Map<string, BottomPanelTabContribution>())
  const statusItems = shallowReactive(new Map<string, StatusBarContribution>())
  const commands = shallowReactive(new Map<string, WorkbenchCommandContribution>())
  const banners = shallowReactive(new Map<string, BannerContribution>())
  const editorLoaders = shallowReactive(new Map<string, EditorLoaderContribution>())
  const dismissedBanners = reactive(new Set<string>())

  function register<T extends { id: string }>(map: Map<string, T>, item: T): DisposeFn {
    map.set(item.id, item)
    return () => {
      if (map.get(item.id) === item) {
        map.delete(item.id)
      }
    }
  }

  function registerActivityItem(item: ActivityBarContribution): DisposeFn {
    return register(activityItems, item)
  }

  function registerBottomPanelTab(tab: BottomPanelTabContribution): DisposeFn {
    return register(bottomTabs, tab)
  }

  function registerStatusBarItem(item: StatusBarContribution): DisposeFn {
    return register(statusItems, item)
  }

  function registerCommand(command: WorkbenchCommandContribution): DisposeFn {
    return register(commands, command)
  }

  function registerBanner(banner: BannerContribution): DisposeFn {
    dismissedBanners.delete(banner.id)
    return register(banners, banner)
  }

  function registerEditorLoader(loader: EditorLoaderContribution): DisposeFn {
    editorLoaders.set(loader.kind, loader)
    return () => {
      if (editorLoaders.get(loader.kind) === loader) {
        editorLoaders.delete(loader.kind)
      }
    }
  }

  function dismissBanner(id: string) {
    dismissedBanners.add(id)
  }

  function resetDismissedBanners() {
    dismissedBanners.clear()
  }

  const primaryActivityItems = computed(() =>
    Array.from(activityItems.values())
      .filter(item => item.group === 'primary' && (!item.when || item.when()))
      .sort((a, b) => a.order - b.order)
  )

  const utilityActivityItems = computed(() =>
    Array.from(activityItems.values())
      .filter(item => item.group === 'utility' && (!item.when || item.when()))
      .sort((a, b) => a.order - b.order)
  )

  const bottomPanelTabs = computed(() =>
    Array.from(bottomTabs.values())
      .filter(tab => !tab.when || tab.when())
      .sort((a, b) => a.order - b.order)
  )

  const leftStatusBarItems = computed(() =>
    Array.from(statusItems.values())
      .filter(item => item.align === 'left' && (!item.when || item.when()))
      .sort((a, b) => b.priority - a.priority)
  )

  const rightStatusBarItems = computed(() =>
    Array.from(statusItems.values())
      .filter(item => item.align === 'right' && (!item.when || item.when()))
      .sort((a, b) => b.priority - a.priority)
  )

  const activeBanners = computed<BannerItem[]>(() =>
    Array.from(banners.values())
      .filter(b => !dismissedBanners.has(b.id) && b.when())
      .sort((a, b) => a.order - b.order)
      .map(b => ({
        id: b.id,
        tone: b.tone(),
        title: b.title?.(),
        message: b.message(),
        testId: b.testId,
        dismissible: b.dismissible,
        actions: b.actions?.() ?? [],
        onDismiss: b.onDismiss
      }))
  )

  const availableCommands = computed(() =>
    Array.from(commands.values())
      .filter(cmd => !cmd.when || cmd.when())
      .sort((a, b) => (a.order ?? 100) - (b.order ?? 100) || a.category.localeCompare(b.category, 'zh-CN'))
  )

  function searchCommands(rawQuery: string): WorkbenchCommandContribution[] {
    const q = rawQuery.replace(/^>\s*/, '').trim().toLocaleLowerCase('zh-CN')
    if (!q) return availableCommands.value
    return availableCommands.value.filter(cmd => {
      const hay = `${cmd.category} ${cmd.title} ${(cmd.keywords ?? []).join(' ')} ${cmd.id}`.toLocaleLowerCase('zh-CN')
      return hay.includes(q)
    })
  }

  async function executeCommand(id: string): Promise<boolean> {
    const cmd = commands.get(id)
    if (!cmd || (cmd.when && !cmd.when())) return false
    await cmd.handler()
    return true
  }

  return {
    activityItems,
    bottomTabs,
    statusItems,
    commands,
    banners,
    editorLoaders,
    primaryActivityItems,
    utilityActivityItems,
    bottomPanelTabs,
    leftStatusBarItems,
    rightStatusBarItems,
    activeBanners,
    availableCommands,
    registerActivityItem,
    registerBottomPanelTab,
    registerStatusBarItem,
    registerCommand,
    registerBanner,
    registerEditorLoader,
    dismissBanner,
    resetDismissedBanners,
    searchCommands,
    executeCommand
  }
}

export type WorkbenchRegistry = ReturnType<typeof createWorkbenchRegistry>
