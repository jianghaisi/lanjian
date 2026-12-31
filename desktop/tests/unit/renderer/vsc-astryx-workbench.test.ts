import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { themePalettes } from '../../../src/renderer/app/composables/theme-palettes'
import {
  formatChapterOutlineRelativePath,
  formatChapterProseRelativePath,
  formatVolumeOutlineRelativePath,
  resolveFolderMarkdownLoader
} from '../../../src/renderer/app/services/folder-markdown-routing'
import { readAppShellSource } from '../../helpers/app-shell-source'

const rendererRoot = new URL('../../../src/renderer/', import.meta.url)
const readRenderer = (path: string) => readFile(new URL(path, rendererRoot), 'utf8')

test('Astryx light/dark palettes coexist with all 15 historical skins and custom wallpaper CSS bridge', async () => {
  const ids = themePalettes.map(p => p.id)
  assert.ok(ids.includes('astryx-light'), 'astryx-light palette exists')
  assert.ok(ids.includes('astryx-dark'), 'astryx-dark palette exists')
  assert.equal(themePalettes.length, 17, '2 Astryx palettes + 15 historical palettes are all preserved')

  const css = await readRenderer('assets/astryx-vscode-workbench.css')
  assert.match(css, /:root\[data-backdrop="image"\]\s+\.vsc-wallpaper-backdrop/)
  assert.match(css, /var\(--backdrop-image\)/)
  assert.match(css, /var\(--backdrop-opacity/)
  assert.match(css, /var\(--backdrop-blur/)
})

test('folder-aware .md routing classifies every V3 volume-grouped path into its dedicated loader', () => {
  assert.equal(formatVolumeOutlineRelativePath(1, '城门旧雨'), '卷纲/第01卷-城门旧雨.md')
  assert.equal(
    formatChapterOutlineRelativePath(1, '第1卷 城门旧雨', 1, '第一章 雨夜追迹'),
    '章纲/第01卷-城门旧雨/第01章-雨夜追迹.md'
  )
  assert.equal(
    formatChapterProseRelativePath(1, '城门旧雨', 2, '临江酒馆'),
    '正文/第01卷-城门旧雨/第02章-临江酒馆.md'
  )
  assert.equal(
    formatChapterProseRelativePath(1, '城门旧雨', 1, ''),
    '正文/第01卷-城门旧雨/第01章.md',
    'Untitled chapter never appends -未命名 placeholder suffix'
  )

  assert.equal(resolveFolderMarkdownLoader('总纲.md')?.kind, 'total-outline-md')
  assert.equal(resolveFolderMarkdownLoader('卷纲/第01卷-城门旧雨.md')?.kind, 'volume-outline-md')
  assert.equal(resolveFolderMarkdownLoader('章纲/第01卷-城门旧雨/第01章-雨夜追迹.md')?.kind, 'chapter-outline-md')
  assert.equal(resolveFolderMarkdownLoader('正文/第01卷-城门旧雨/第01章-雨夜追迹.md')?.kind, 'manuscript-prose-md')
  assert.equal(resolveFolderMarkdownLoader('设定/作品定义.md')?.kind, 'setting-md')
  assert.equal(resolveFolderMarkdownLoader('素材/联网采风.md')?.kind, 'material-md')
  assert.equal(resolveFolderMarkdownLoader('README.txt'), null)
})

test('single-window workbench retires splash/floating/group-chat UIs and wires dual-position AI chat + new-book direct entry', async () => {
  const [appShell, controller, shellSource] = await Promise.all([
    readRenderer('app/AppShell.vue'),
    readRenderer('app/use-workspace-controller.js'),
    readAppShellSource()
  ])

  for (const retired of ['AppBootScreen', 'WorkspaceLoadingScreen', 'WindowChrome', 'StudioScenery', 'WorkspaceWindowTabs', 'BookHome', 'GroupChatWorkspace']) {
    assert.ok(!appShell.includes(retired), `AppShell.vue must not mount retired ${retired}`)
  }

  assert.match(appShell, /class="vsc-wallpaper-backdrop"/)
  assert.match(shellSource, /id="vsc-ai-floating-window-slot"/)
  assert.match(shellSource, /id="hosted-assistant-panel"/)
  assert.match(shellSource, /test-id="floating-settings-window"/)
  assert.match(shellSource, /test-id="floating-plugins-window"/)
  assert.match(shellSource, /test-id="floating-inspiration-window"/)
  assert.match(shellSource, /test-id="floating-ai-window"/)
  assert.match(shellSource, /data-testid="split-editor-right"/)
  assert.match(shellSource, /data-testid="chapter-chronicle-pill"/)
  assert.match(shellSource, /UnifiedMarkdownDocEditor/)
  assert.match(controller, /afterCreate:\s*\(\)\s*=>\s*\{\s*active\.value\s*=\s*'profile'\s*assistantOpen\.value\s*=\s*true\s*\}/)
})

test('all new VS Code workbench shell components use linear SVG icons with zero Emoji characters', async () => {
  const files = [
    'ui/WorkbenchIcon.vue',
    'ui/WorkbenchFloatingWindow.vue',
    'app/components/AppTitleBar.vue',
    'app/components/WorkspaceActivityBar.vue',
    'app/components/ExplorerContextMenu.vue',
    'app/components/NovelFolderExplorer.vue',
    'app/components/ExplorerContextMenu.vue',
    'app/components/ChapterTrashWorkbench.vue',
    'app/components/SettingsWorkbench.vue',
    'app/components/WorkbenchEditorArea.vue',
    'app/components/WorkbenchReferenceSplitPane.vue',
    'app/components/WorkbenchBottomPanel.vue',
    'app/components/WorkbenchStatusBar.vue',
    'features/library/components/ProjectLibrary.vue',
    'features/timeline/components/ChronicleTopBar.vue',
    'features/timeline/components/TimelineWorkbench.vue',
    'features/timeline/components/ChronicleEvents.vue',
    'features/characters/components/ChronicleArchiveWorkbench.vue',
    'features/characters/components/ChronicleChapterPanel.vue'
  ]
  const emojiRegex = /\p{Extended_Pictographic}/u
  for (const file of files) {
    const content = await readRenderer(file)
    assert.equal(emojiRegex.test(content), false, `${file} must not contain any Emoji glyph`)
  }
})

test('pet/companion subsystem and heavy unused runtime dependencies are completely stripped', async () => {
  const pkgJson = JSON.parse(await readFile(new URL('../../../package.json', import.meta.url), 'utf8'))
  const allDeps = { ...pkgJson.dependencies, ...pkgJson.devDependencies }
  for (const banned of ['@copilotkit/vue', 'three', '@types/three', '@pixiv/three-vrm', '@pixiv/three-vrm-animation', 'pixi.js', 'pixi-live2d-display']) {
    assert.equal(banned in allDeps, false, `${banned} must be removed from package.json`)
  }

  const viteConfig = await readFile(new URL('../../../electron.vite.config.ts', import.meta.url), 'utf8')
  assert.doesNotMatch(viteConfig, /pet\.html|desktop-pet|companion-voice/)
  assert.match(viteConfig, /manualChunks\(id\)/)

  const settingsNav = await readRenderer('app/services/settings-navigation.ts')
  assert.doesNotMatch(settingsNav, /id:\s*'companion'/)

  const chatSurface = await readRenderer('features/assistant/components/AssistantChatSurface.vue')
  assert.doesNotMatch(chatSurface, /@copilotkit\/vue/)
  assert.match(chatSurface, /data-testid="copilot-chat-view-scroll"/)
  assert.match(chatSurface, /data-testid="assistant-latest"/)

  const bookTabs = await readRenderer('features/library/components/BookTabs.vue')
  assert.match(bookTabs, /tasks\.value\.some\(active\)\s*\|\|\s*tasksOpen\.value/)
})

test('Explorer enforces single-line 22px rows, VS Code right-click context menu, F2 inline rename, and editable volume outline title', async () => {
  const [explorer, editorArea, outlineWorkspace, tabsComposable] = await Promise.all([
    readRenderer('app/components/NovelFolderExplorer.vue'),
    readRenderer('app/components/WorkbenchEditorArea.vue'),
    readRenderer('features/planning/components/OutlineWorkspace.vue'),
    readRenderer('app/composables/use-workbench-tabs.ts')
  ])

  assert.match(explorer, /test-id="explorer-context-menu"/)
  assert.match(explorer, /data-testid="explorer-inline-rename-input"/)
  assert.match(explorer, /data-testid="explorer-collapse-all"/)
  assert.match(explorer, /max-height:\s*22px/)
  assert.match(editorArea, /test-id="tabstrip-context-menu"/)
  assert.match(outlineWorkspace, /kind="volume"[\s\S]*?title-editable/)
  assert.match(outlineWorkspace, /renameOutlineVolume/)
  assert.match(tabsComposable, /function refreshOpenTabLabels\(\)/)
  assert.match(explorer, /data-testid="explorer-opening-loading"/)

  const loadingActions = await readRenderer('features/library/composables/create-workspace-loading-actions.js')
  assert.match(
    loadingActions,
    /ports\.outlinePlanning\.value\s*=\s*initialPlanning[\s\S]*?ports\.chapters\.value\s*=\s*bootstrap\.chapters[\s\S]*?ports\.workspaceDirectoryHydrated\.value\s*=\s*true/,
    'Book open must hydrate volume placements and chapters before flipping workspaceDirectoryHydrated to prevent transient clickable 未分卷 flash'
  )
  assert.match(explorer, /workspaceDirectoryHydrated/)
  assert.match(tabsComposable, /workspaceDirectoryHydrated/)
  assert.match(
    outlineWorkspace,
    /watch\(\s*\[selectedVolume,/,
    'OutlineWorkspace volume title watcher must use tuple source [selectedVolume, getter] rather than an array-returning getter so background refreshWorkflow never clobbers in-progress edits'
  )
})

test('workbench enforces VS Code rounded island panes, 8px 3-dot resizer channels, frameless scrollbars, and close-all empty editor watermark', async () => {
  const [css, editorArea, tabsComposable, loadingActions] = await Promise.all([
    readRenderer('assets/astryx-vscode-workbench.css'),
    readRenderer('app/components/WorkbenchEditorArea.vue'),
    readRenderer('app/composables/use-workbench-tabs.ts'),
    readRenderer('features/library/composables/create-workspace-loading-actions.js')
  ])

  // Rounded island pane cards separated by outer shell frame & 8px 3-dot resizer channels
  assert.match(css, /--vsc-bg-frame:/)
  assert.match(css, /--vsc-island-border:/)
  assert.match(css, /--vsc-island-radius:\s*9px/)
  assert.match(css, /:root\[data-theme="moye"\]\s*\{[\s\S]*?--vsc-bg-sidebar:/)
  assert.match(css, /\.vsc-sidebar\s*\{[\s\S]*?border-radius:\s*var\(--vsc-island-radius\)/)
  assert.match(css, /\.vsc-editor-group\s*\{[\s\S]*?border-radius:\s*var\(--vsc-island-radius\)/)
  assert.match(css, /\.vsc-right-sidebar\s*\{[\s\S]*?border-radius:\s*var\(--vsc-island-radius\)/)
  assert.match(css, /\.vsc-bottom-panel\s*\{[\s\S]*?border-radius:\s*var\(--vsc-island-radius\)/)

  // Legacy desktop.css ghost resizer pill is explicitly suppressed and replaced by 8px 3-dot radial grip
  assert.match(css, /\.vsc-workbench-shell\s*>\s*\.explorer-resizer::before[\s\S]*?content:\s*none\s*!important/)
  assert.match(css, /radial-gradient\(circle,\s*var\(--vsc-sash-dot\)/)
  assert.match(css, /::-webkit-scrollbar-button\s*\{\s*display:\s*none\s*!important/)

  // First-frame synchronous preferredChapter hydration occurs BEFORE workspaceDirectoryHydrated flips to true
  assert.match(
    loadingActions,
    /const preferredChapter\s*=\s*preferredChapterForOpen[\s\S]*?ports\.chapterTitle\.value\s*=\s*preferredChapter\.title[\s\S]*?ports\.workspaceDirectoryHydrated\.value\s*=\s*true/
  )

  // All editor tabs can be closed down to 0 tabs (editorAllClosed) showing the VS Code empty watermark
  assert.match(tabsComposable, /editorAllClosed\.value\s*=\s*true/)
  assert.doesNotMatch(tabsComposable, /tabs\.value\.length\s*===\s*1[\s\S]{0,120}openExplorerSettingMarkdown\('profile'/)
  assert.match(editorArea, /data-testid="vsc-empty-editor-watermark"/)
})
