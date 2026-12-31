import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { ref } from 'vue'
import { createNotificationStore } from '../../../src/renderer/ui/feedback/notification-store'
import { createWorkbenchRegistry } from '../../../src/renderer/app/registry/workbench-registry'

const rendererRoot = new URL('../../../src/renderer/', import.meta.url)
const readRenderer = (rel: string) => readFile(new URL(rel, rendererRoot), 'utf8')

test('notificationStore queues overflow beyond 4 visible toasts, transitions loading in-place, and runs Snackbar actions', async () => {
  const store = createNotificationStore()

  // Push 5 persistent toasts -> 4 visible, 1 queued
  const ids = [1, 2, 3, 4, 5].map(i => store.notify({ title: `通知 ${i}`, durationMs: 0 }))
  assert.equal(store.visibleToasts.length, 4)
  assert.equal(store.queuedToasts.length, 1)
  assert.equal(store.history.length, 5)
  assert.equal(store.unreadCount.value, 5)

  // Dismissing 1 visible toast automatically drains queued toast #5 into visibleToasts
  store.dismiss(ids[0]!)
  assert.equal(store.visibleToasts.length, 4)
  assert.equal(store.queuedToasts.length, 0)
  assert.equal(store.visibleToasts[3]?.title, '通知 5')

  // In-place loading -> success transition preserves ID without duplicating history
  store.loading('正在同步分卷镜像…', { id: 'job-sync', progress: { completed: 2, total: 5 } })
  store.notify({ id: 'job-sync', tone: 'success', title: '分卷镜像同步完成', durationMs: 0 })
  assert.equal(store.history.filter(item => item.id === 'job-sync').length, 1)
  assert.equal(store.history.find(item => item.id === 'job-sync')?.tone, 'success')

  // Snackbar primary action executes callback and dismisses toast
  let undone = false
  store.dismissAllToasts()
  const snackId = store.snackbar(
    '已移入回收站',
    {
      label: '撤销',
      onClick: () => {
        undone = true
      }
    },
    { durationMs: 0 }
  )
  const snackItem = store.visibleToasts.find(item => item.id === snackId)
  assert.ok(snackItem, 'Snackbar must appear in visibleToasts')
  await store.triggerAction(snackItem!)
  assert.equal(undone, true, 'Snackbar action callback must fire')
  assert.equal(store.visibleToasts.some(item => item.id === snackId), false, 'Snackbar closes after action')
})

test('notificationStore Do Not Disturb suppresses non-error floating toasts while recording history, and opening center marks read', () => {
  const store = createNotificationStore()
  store.setDoNotDisturb(true)

  store.info('自动保存已完成', { durationMs: 0 })
  store.success('章纲已更新', { durationMs: 0 })
  assert.equal(store.visibleToasts.length, 0, 'DND suppresses info/success floating toasts')
  assert.equal(store.history.length, 2, 'DND still archives notifications to Notification Center history')
  assert.equal(store.unreadCount.value, 2)

  // Critical errors still break through DND so data-safety warnings are never missed
  store.error('磁盘空间不足，保存失败', { durationMs: 0 })
  assert.equal(store.visibleToasts.length, 1)

  // Opening Notification Center marks all unread items as read
  store.toggleCenter(true)
  assert.equal(store.unreadCount.value, 0)
  store.clearHistory()
  assert.equal(store.history.length, 0)
  assert.equal(store.visibleToasts.length, 0)
})

test('WorkbenchContributionRegistry dynamically mounts, orders, filters, searches, and disposes extensions', async () => {
  const registry = createWorkbenchRegistry()
  const pluginEnabled = ref(true)
  const bannerVisible = ref(true)
  let commandRan = 0

  const disposeActivity = registry.registerActivityItem({
    id: 'plugin.rhythm-analyzer',
    group: 'primary',
    order: 45,
    icon: 'zap',
    label: '节奏仪',
    title: '爽点与节奏密度分析插件',
    when: () => pluginEnabled.value,
    isActive: () => false,
    onSelect: () => {}
  })

  const disposeEarlyActivity = registry.registerActivityItem({
    id: 'builtin.explorer',
    group: 'primary',
    order: 10,
    icon: 'files',
    label: '资源管理器',
    title: '资源管理器',
    isActive: () => true,
    onSelect: () => {}
  })

  assert.deepEqual(
    registry.primaryActivityItems.value.map(i => i.id),
    ['builtin.explorer', 'plugin.rhythm-analyzer'],
    'Activity items sort deterministically by ascending order'
  )

  pluginEnabled.value = false
  assert.deepEqual(
    registry.primaryActivityItems.value.map(i => i.id),
    ['builtin.explorer'],
    'Reactive when() predicate hides disabled plugin contribution automatically'
  )
  pluginEnabled.value = true

  const disposeBanner = registry.registerBanner({
    id: 'plugin.notice',
    order: 5,
    tone: () => 'info',
    title: () => '插件提示',
    message: () => '已加载网文节奏检查器',
    dismissible: true,
    when: () => bannerVisible.value
  })
  assert.equal(registry.activeBanners.value.length, 1)
  registry.dismissBanner('plugin.notice')
  assert.equal(registry.activeBanners.value.length, 0, 'Dismissed banner stays hidden until reset')
  registry.resetDismissedBanners()
  assert.equal(registry.activeBanners.value.length, 1)

  const disposeCmd = registry.registerCommand({
    id: 'plugin.runRhythmCheck',
    category: '写作插件',
    title: '运行本章爽点节奏检查',
    keywords: ['rhythm', '节奏'],
    shortcut: 'Alt+R',
    handler: () => {
      commandRan += 1
    }
  })

  assert.equal(registry.searchCommands('> rhythm').length, 1)
  assert.equal(await registry.executeCommand('plugin.runRhythmCheck'), true)
  assert.equal(commandRan, 1)

  // Disposing contributions cleanly removes them from reactive views
  disposeActivity()
  disposeEarlyActivity()
  disposeBanner()
  disposeCmd()
  assert.equal(registry.primaryActivityItems.value.length, 0)
  assert.equal(registry.activeBanners.value.length, 0)
  assert.equal(registry.availableCommands.value.length, 0)
})

test('CSS @layer entry and 4-tier feedback components maintain clean zero-Emoji vector icons', async () => {
  const layersCss = await readRenderer('assets/css-layers.css')
  assert.match(layersCss, /@layer\s+tokens,\s*base,\s*components,\s*features,\s*feedback;/)
  assert.match(layersCss, /@import\s+'\.\/ui-feedback\.css'\s+layer\(feedback\);/)

  const files = [
    'ui/feedback/UiAlert.vue',
    'ui/feedback/UiBanner.vue',
    'ui/feedback/UiBannerStack.vue',
    'ui/feedback/UiToastRegion.vue',
    'ui/feedback/UiNotificationCenter.vue',
    'app/components/WorkbenchBannerHost.vue',
    'features/manuscript/components/QuickChapterOpen.vue'
  ]
  const emojiRegex = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/u
  for (const rel of files) {
    const content = await readRenderer(rel)
    assert.ok(!emojiRegex.test(content), `${rel} must use linear SVG icons with zero Emoji glyphs`)
  }
})

test('BookDefinitionForm responsive container queries and ProjectLibrary 2-band showcase prevent orphan module wrapping', async () => {
  const [profileCss, foundationCss, libraryVue] = await Promise.all([
    readRenderer('assets/profile-definition-cards.css'),
    readRenderer('assets/foundation-field-layout.css'),
    readRenderer('features/library/components/ProjectLibrary.vue')
  ])

  // BookDefinitionForm & Foundation pages bind to .vsc-workbench-shell and declare inline-size containers
  assert.match(profileCss, /:is\(\.vsc-workbench-shell,\s*\.narrative-terminal\.redesigned-studio\.archive-workspace\)\s+\.profile-editor/)
  assert.match(profileCss, /container:\s*profile-cards\s*\/\s*inline-size/)
  assert.match(profileCss, /@container\s+profile-cards\s*\(max-width:\s*620px\)/)
  assert.match(profileCss, /@container\s+profile-cards\s*\(max-width:\s*420px\)/)
  assert.match(foundationCss, /:is\(\.vsc-workbench-shell,\s*\.narrative-terminal\.redesigned-studio\.archive-workspace\)/)

  // ProjectLibrary adopts the 2-band showcase (接着上次的灵感 + 3 stacked quick actions + 全部作品 grid/list book-spine cards)
  assert.match(libraryVue, /接着上次的灵感/)
  assert.match(libraryVue, /全部作品/)
  assert.match(libraryVue, /class="vsc-book-cover"/)
  assert.match(libraryVue, /displayMode\s*=\s*ref<DisplayMode>\('grid'\)/)
  assert.match(libraryVue, /container:\s*library-showcase\s*\/\s*inline-size/)
})
