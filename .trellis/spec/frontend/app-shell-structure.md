# App Shell Structure

Status: `v3-active`

How `desktop/src/renderer/app/AppShell.vue` is structured as a pure single-window VS Code × Astryx workbench, how folder-aware `.md` loaders and split panes are routed, and how new shell UI connects to workspace state.

## Workspace context

- `AppShell.vue` calls `useWorkspaceController()` once and passes the result to `provideWorkspace()` (`app/workspace-context.ts`).
- Shell-level composables (`useShellAiTaskDialogs`, `useVscodeShell`, `useWorkbenchTabs`) are merged into `workspace` via `Object.assign(workspace, ...)` in `AppShell.vue`.
- Every extracted shell component calls `useWorkspace()` and destructures only the state and actions it needs. Never introduce `xxxScope = shallowReactive({...})` objects or `scope` props.

## Template refs

A string `ref="name"` in a child template binds only to a `name` variable in **that component's** `<script setup>`. When the ref is owned by the controller or shell (`manuscriptEditor`, `outlineEditor`, `materialsWorkbenchRef`, `quickChapterOpen`, `guidancePopover`, `globalAssistantHost`, `embeddedWritingAgent`, `bookTabs`, `createNameInput`), destructure it from `useWorkspace()` in the exact child whose template declares `ref="name"`. `tests/unit/renderer/app-shell-split.test.ts` compiles every SFC in `SHELL_PARTS` and fails on any unbound string ref.

## Where things live

| Area | Component / Composable |
| --- | --- |
| Structured Starting Bookshelf Showcase (2-band layout: `接着上次的灵感` recent cards + 3 stacked quick actions, `全部作品` zero-PNG book-spine card grid & compact list switch, zero WebGL/Live2D) | `features/library/components/ProjectLibrary.vue` |
| Top `36px` 3-Zone VS Code Command Center Title Bar (Left: brand + flat book tabs; Center: dead-center `Ctrl+P` / `>` dual-mode search; Right: flat `26×26px` `◧ ⬓ ◨` layout toggles, task icon, flush `36px` window controls) | `app/components/AppTitleBar.vue` + `features/library/components/BookTabs.vue` + `features/library/components/WindowControls.vue` |
| Declarative Workbench Contribution Registry (Activity Bar, Bottom Panel, Status Bar, Banners, Global Commands, `window.lanjianWorkbench`) | `app/registry/workbench-registry.ts` + `app/registry/builtin-workbench-contributions.ts` |
| 4-Tier Unified Feedback Primitives & CSS `@layer` Cascade (`UiBanner` / `UiAlert` / `UiToastRegion` & `Snackbar` / `UiNotificationCenter` + flat `UiDialog`) | `ui/feedback/*` + `app/components/WorkbenchBannerHost.vue` + `assets/css-layers.css` + `assets/ui-feedback.css` |
| Dual-Mode Command Center (`Ctrl+P` cross-folder `.md` & chapters + `>` / `Ctrl+Shift+P` global commands) | `features/manuscript/components/QuickChapterOpen.vue` |
| Left `48px` Linear SVG Activity Bar (Lean Pure `.md` VS Code Model: `资源管理器`, `全书搜索`, `插件扩展`, `灵感知识库`, `设置`, zero Emoji, no legacy 5-tab `纪事与沙盘` form entry) | `app/components/WorkspaceActivityBar.vue` + `ui/WorkbenchIcon.vue` |
| Left Primary Sidebar (Flat top-level 1:1 volume `.md` Explorer without redundant outer book-title collapse row, strict `22px` single-line `...` rows, smart volume collapse, VS Code right-click context menu, `F2` inline rename, inline `[目录 | 全文]` search toggle, recovery & ledger diagnostics) | `app/components/NovelFolderExplorer.vue` + `app/components/ExplorerContextMenu.vue` |
| Center Multi-Tab & Split-Right Document-Only `.md` Editor Canvas (strictly novel `.md` files including `设定/伏笔与关系.md` and `作品定义`; zero Settings/AI/Plugins/Knowledge/Chronicle-form tabs; CodeMirror 6 native transaction Undo/Redo with per-document `documentKey` isolation) | `app/components/WorkbenchEditorArea.vue` + `app/components/WorkbenchReferenceSplitPane.vue` + `features/worldbuilding/components/UnifiedMarkdownDocEditor.vue` + `app/composables/use-unified-markdown-documents.ts` + `app/services/markdown-structured-adapters.ts` |
| Independent VS Code Floating Popup Windows (`设置 Ctrl+,`, `写作插件扩展`, `灵感知识库`, and Pop-out `AI 助手` — isolated from `.md` editor tabs) | `ui/WorkbenchFloatingWindow.vue` + `app/AppShell.vue` |
| Folder path to `.md` loader classifier | `app/services/folder-markdown-routing.ts` (mirrors `main/modules/manuscript/domain/mirror-paths.ts`) |
| Collapsible Bottom 3-Tab Panel (`正文审校意见` pure V3 on-demand prose findings without prerequisite blocker wall / `上下文事实包账本` / `AI 后台任务`) & Mirror Migration Dialog | `app/components/WorkbenchBottomPanel.vue` + `app/composables/use-vscode-shell.ts` |
| Bottom `24px` Status Bar | `app/components/WorkbenchStatusBar.vue` |
| Independent Dual-Position Cursor/Codex-Grade `.md` AI Agent Harness (`#hosted-assistant-panel` right sidebar ↔ `#vsc-ai-floating-window-slot` floating popup window via `<Teleport>`, active `.md` + selection context chips, `@` `.md` file mention picker, `/` slash skill menu, `Agent / Plan / Ask` mode gating, inline model switcher, clickable `.md` tool trace links) | `features/assistant/components/GlobalAssistantHost.vue` + `features/assistant/components/AgentHarnessComposerBar.vue` + `features/assistant/services/agent-harness-composer.ts` + `contracts/assistant/agent-harness-protocol.ts` + `main/modules/writing-plugins/adapters/builtin/markdown-workspace.ts` |
| Magpie-Style Multi-Source Plugin Hub (`Discover / Installed / Book Stack / Studio` + HTTPS URL / GitHub Release / JSON Feed / Local ZIP installer) | `features/writing-plugins/components/WritingPluginSettings.vue` + `MagpieDiscoverView.vue` + `MagpieInstallModal.vue` + `main/modules/writing-plugins/application/plugin-registry-feed-service.ts` |
| Auto-Updating Local Model Feed & Mirror Channel (`huggingface / hf-mirror / custom`) | `features/models/components/LocalModelStore.vue` + `main/modules/models/application/local-model-catalog-feed-service.ts` |
| Skydive-Style Real-Time Voice Control HUD & Dual-Channel MCP / Tool Bus (`window.lanjianTools`, `127.0.0.1` HTTP MCP + `scripts/lanjian-mcp-stdio.mjs`) | `features/assistant/components/SkydiveVoiceHud.vue` + `features/assistant/composables/use-voice-control.ts` + `app/composables/use-workbench-tool-bridge.ts` + `app/components/McpVoiceSettingsPanel.vue` + `main/modules/mcp/application/lanjian-tool-bus.ts` + `main/modules/mcp/adapters/loopback-mcp-http-server.ts` |
| Astryx palettes + 15 historical palettes & custom wallpaper CSS bridge | `app/composables/theme-palettes.ts` + `assets/astryx-vscode-workbench.css` |
| AI task & choice dialogs | `app/components/AppAiTaskDialogs.vue` + `app/composables/use-shell-ai-task-dialogs.ts` |

Retired from V3 desktop runtime, `AppShell.vue`, and `main.js` global CSS stack (do NOT re-introduce into `main.js` or runtime): `AppBootScreen.vue`, `WorkspaceLoadingScreen.vue`, `WindowChrome.vue`, `StudioScenery.vue`, `WorkspaceWindowTabs.vue`, `BookHome.vue`, `GroupChatWorkspace.vue`, `StudioLibrary.vue`, `BookHeaderTools.vue` floating titlebar capsule, the entire `companion` / `desktop-pet` / `pet.html` subsystem, `@copilotkit/vue`, `three` / `@pixiv/three-vrm*` / `pixi.js` / `pixi-live2d-display`, any pop-out secondary editor or pet `BrowserWindow`, and legacy global shell/cute/archive skin CSS imports (`desktop-redesign.css`, `workspace-design.css`, `narrative-terminal.css`, `approved-archive.css`, `archive-workspace.css`, `window-workspace.css`, `floating-studio.css`, `studio-paper-workspace.css`, `studio-cute-surfaces.css`, `studio-navigation-settings.css`, `studio-surface-refinements.css`, `studio-quality.css`, `assistant-paper.css`). Always keep `assets/astryx-vscode-workbench.css` as the **last** stylesheet import in `app/main.js` and ensure `DeskWorkspace.vue` maintains a single mutually exclusive `v-if / v-else-if / v-else-if / v-else` chain (`chapterTrashOpen` → `workspaceLoadError` → `selectedId` → empty state).

## Source-matching tests

Tests that assert shell markup read `readAppShellSource()` from `tests/helpers/app-shell-source.ts`, which concatenates `AppShell.vue` and every extracted shell part in `SHELL_PARTS`. Whenever you extract another shell component that calls `useWorkspace()`, add its path to `SHELL_PARTS`.

---

## Scenario: Volume-Structured `.md` Mirror Migration, Differential `.md` Loaders & Dual-Position AI Host

### 1. Scope / Trigger
- Trigger: Cross-layer contract for 1:1 volume-structured readable `.md` mirrors (`总纲.md`, `卷纲/`, `章纲/第XX卷/`, `正文/第XX卷/`), zero-write legacy mirror migration IPC, deterministic per-folder `.md` loader mounting with Split Editor Right protection, and dual-position unified AI Agent hosting.

### 2. Signatures
- IPC / Preload (`ProjectsApi`):
  - `projects:mirror-layout-preview` → `previewMirrorLayoutMigration(): Promise<MirrorLayoutMigrationPreviewDto>`
  - `projects:mirror-layout-execute` → `executeMirrorLayoutMigration(previewDigest: string): Promise<MirrorLayoutMigrationResultDto>`
- Main service (`MirrorLayoutMigrationService`):
  - `preview(): Promise<MirrorLayoutMigrationPreviewDto>`
  - `execute(expectedDigest: string): Promise<MirrorLayoutMigrationResultDto>`
- Renderer routing (`folder-markdown-routing.ts` & `use-workbench-tabs.ts`):
  - `resolveFolderMarkdownLoader(relativePath: string): { kind: FolderMarkdownLoaderKind; loaderLabel: string; icon: string } | null`
  - `useWorkbenchTabs(workspace)` → `{ tabs, activeTab, splitTab, aiInFloatingWindow, popoutAiWindow, dockAiChatToSidebar, splitEditorRight, ... }`
- Floating window primitive (`ui/WorkbenchFloatingWindow.vue`):
  - Props: `{ open: boolean; title: string; subtitle?: string; icon?: string; modal?: boolean; defaultWidth?: number; defaultHeight?: number; testId?: string }`

### 3. Contracts
- `MirrorLayoutMigrationPreviewDto`: `{ workItemId, required, canMigrate, previewDigest (64-char hex), items: Array<{ kind, sourceId, identityKey, title, fromRelativePath, toRelativePath, status, contentHash }>, conflicts: Array<MirrorLayoutMigrationItemDto> }`, where `required === true` **only** when at least one `item` originates from a genuine legacy flat path (`isLegacyFlatMirrorRelativePath(item.fromRelativePath, item.kind)`).
- `MirrorLayoutMigrationResultDto`: `{ migrated, relocatedCount, backupRelativeDirectory, preview }`.
- Folder `.md` Loader Mapping (Document-Only `vsc-tabstrip`):
  - `总纲.md` → `total-outline-md` (`OutlineWorkspace` total mode)
  - `卷纲/第XX卷-{title}.md` → `volume-outline-md` (`OutlineWorkspace` volume mode)
  - `章纲/第XX卷-{title}/第YY章-{title}.md` → `chapter-outline-md` (`PlannedChapterEditor` / `OutlineWorkspace`)
  - `正文/第XX卷-{title}/第YY章-{title}.md` → `manuscript-prose-md` (`DeskWorkspace` CodeMirror 6)
  - `设定/*.md` → `setting-md` (`DefinitionWorkbench` / `UnifiedMarkdownDocEditor`)
  - `素材/*.md` → `material-md` (`UnifiedMarkdownDocEditor`)
- Independent VS Code Popup Windows & AI Host Isolation:
  - `vsc-tabstrip` NEVER mounts `settings-view`, `plugins-view`, `inspiration-view`, or `ai-chat`; `SettingsWorkbench`, `WritingPluginSettings`, and `InspirationLibrary` open in draggable/maximizable `WorkbenchFloatingWindow` dialogs (`Ctrl+,` toggles Settings).
  - `GlobalAssistantHost` stays mounted once (`ref="globalAssistantHost"`), docking into `#hosted-assistant-panel` (Right Secondary AI Window) or teleporting into `#vsc-ai-floating-window-slot` inside the non-modal floating AI window (`aiInFloatingWindow === true`).
  - `use-workspace-controller.js` `afterCreate` sets `active.value = 'profile'` and `assistantOpen.value = true` so newly created books open `作品定义` in the center document tab and the AI Assistant in the independent right window.
- CodeMirror 6 Native Transaction Undo/Redo & Outline Parent Auto-Seeding:
  - `ManuscriptEditor.vue` delegates body Undo/Redo (`Ctrl+Z`, `Ctrl+Y`, toolbar `撤销/重做`) directly to `PlainTextEditor.vue` (`@codemirror/commands` `history()`) with per-document `documentKey` (`customDocumentKey`) isolation so switching across `设定/*.md` and `素材/*.md` resets CodeMirror history cleanly.
  - `SqliteManuscriptService.updateChapterOutline` auto-creates missing `volume-N` (and `total` via `database.createFormalVolumeOutline`) when a new book creates a volume and chapter outline before `总纲.md` has been saved.

### 4. Validation & Error Matrix
- `storageMode !== 'sqlite'` → Preview returns `canMigrate: false` with blocker `STORAGE_NOT_SQLITE`; execute throws `CONFLICT`.
- Unsynced external edits on a legacy `.md` file (`sha256(diskBytes) !== expectedContentHash`) → Preview returns `canMigrate: false` with blocker `EXTERNAL_MODIFICATION_CONFLICT`; execute refuses to overwrite author edits.
- Stale `previewDigest` on execute → Throws `CONFLICT` before modifying SQLite or disk files.
- Filesystem fault mid-relocation → Restores `.webnovel/workspace.sqlite` (`-wal`/`-shm`) and backed-up `.md` files from `.webnovel/backups/mirror-layout-*` before rethrowing.
- Same document URI selected in both Primary and Split Right editor groups → Right pane renders `WorkbenchReferenceSplitPane` (`单可写实例保护 · 实时只读镜像`), preventing duplicate `manuscriptEditor` / `outlineEditor` bindings.

### 5. Good/Base/Bad Cases
- **Good**: Legacy SQLite book with `大纲/总纲.md`, `大纲/卷纲/第1卷.md`, `大纲/章纲/第1章.md`, `正文/第1章-寒门.md` previews 4 relocations, creates backup, atomically updates `mirror_entries` + `manuscript_file_heads`, writes new volume-grouped `.md` files, and prunes empty `大纲/`.
- **Base**: New V3 book already writes all mirrors in volume-grouped paths; `previewMirrorLayoutMigration()` returns `required: false, entries: []`.
- **Bad**: Author edited `正文/第1章-寒门.md` externally in another editor without syncing; `previewMirrorLayoutMigration()` reports `EXTERNAL_MODIFICATION_CONFLICT` and blocks relocation so external bytes are never lost.

### 6. Tests Required
- `tests/unit/manuscript/mirror-layout-migration.test.ts`: Verifies zero-write preview, backup + atomic relocation, external modification conflict guard, and fault rollback.
- `tests/unit/renderer/app-shell-split.test.ts`: Verifies all `SHELL_PARTS` SFCs compile with zero unbound string `ref`s and use `useWorkspace()`.
- `tests/unit/renderer/vsc-astryx-workbench.test.ts`: Verifies 17 palettes + wallpaper CSS bridge, `resolveFolderMarkdownLoader` classification, retirement of splash/floating/group-chat UIs, `afterCreate` direct `ai-chat` landing, and zero Emoji glyphs.

### 7. Wrong vs Correct
#### Wrong
```vue
<!-- Mixing Settings / AI / Plugins into .md document tabs or gating Knowledge CSS on retired .studio.narrative-terminal -->
<div v-if="activeTab?.kind === 'settings-view'"><SettingsWorkbench /></div>
<div v-if="activeTab?.kind === 'ai-chat'" id="vsc-ai-editor-tab-slot" />
```
#### Correct
```vue
<!-- Document-only center canvas + independent WorkbenchFloatingWindow dialogs & floating/docked AI host -->
<WorkbenchEditorArea /> <!-- Only novel .md loaders, 作品定义 & 纪事与沙盘 -->
<WorkbenchFloatingWindow :open="Boolean(current && settingsWindowOpen)" test-id="floating-settings-window"><SettingsWorkbench /></WorkbenchFloatingWindow>
<GlobalAssistantHost :host-target="aiInFloatingWindow && aiFloatingSlotReady ? '#vsc-ai-floating-window-slot' : null" ... />
```

---

## Scenario: Minimalist Bookshelf, Pet Removal & Zero-Bloat Runtime Performance

### 1. Scope / Trigger
- Trigger: Build/preload/runtime contract after retiring the desktop pet & companion subsystem (`pet.html`, `desktop-pet.cjs`, `companionVoice`), replacing `@copilotkit/vue` with native `AssistantChatSurface.vue`, splitting heavy workbenches into async chunks, and making `BookTabs.vue` background task polling strictly event-driven.

### 2. Signatures
- Preload & API (`contracts/core/create-desktop-api.ts`):
  - `createDesktopApi(invokeValidated: NamedInvoke, platform: Pick<DesktopApi, 'app'>): DesktopApi` (no `companionVoice`, `desktopPet`, `companionSettings`, `companionPerch`, `companionAsr`, or `companionCare` globals)
- Build (`electron.vite.config.ts`):
  - `preload.build.rollupOptions.input`: `{ index }`
  - `renderer.build.rollupOptions.input`: `{ index }` + `output.manualChunks` (`codemirror`, `markdown`, `icons`, `motion`)
- Chat scroll surface (`AssistantChatSurface.vue`):
  - Props: `{ turns: AssistantTurn[]; busy: boolean; position?: ReadingPosition; restoreRevision?: number; visible?: boolean; scopeEpoch: number; loading: boolean }`
  - Emits: `{ position: [value: ReadingPosition] }`
- Top-bar task monitor (`BookTabs.vue`):
  - `defineExpose({ refreshTasks: () => Promise<void> })`

### 3. Contracts
- Single-Window Guarantee: `BrowserWindow.getAllWindows().length === 1` throughout app lifetime; local text models (`registerLocalModels`) and inspiration video (`NativeVideoAcquisition`) continue reading `localModelRoot` (`developmentCompanionVoiceRoot(mainDirectory)` in dev).
- Minimalist Bookshelf (`ProjectLibrary.vue`): Exposes `data-testid="project-library"`, `data-testid="create-work-item"`, `data-testid="library-import-project"`, `data-testid="library-open-trash"`, `data-testid="library-continue-writing"`, `data-testid="library-search-input"`, `.work-item-open` (`:aria-label="'进入作品：' + project.title"`), and `data-testid="trash-work-item"`; renders transparent surface when `:root[data-backdrop="image"]` is active.
- Native Chat Scroll Surface: Preserves `[data-testid="copilot-chat-view-scroll"]` and `[data-testid="assistant-latest"]` (`↓ 回到最新`), delegates persistence to `useAssistantChatPosition`, and auto-pins to bottom via `ResizeObserver` only while `ready && turns.length > 0 && atBottom`.
- Event-Driven Task Polling: `BookTabs.vue` schedules `setTimeout(refreshTasks, 1500)` **only** when `tasks.value.some(active) || tasksOpen.value` is `true`, and wakes immediately on `tasksOpen`, `currentPath`, `disabled` (`busy`), or `bookTabs.value?.refreshTasks()`.

### 4. Validation & Error Matrix
- `loaded === false && loadError` on bookshelf → Displays error banner with `重试读取` button instead of flashing empty state.
- `loaded === false && !loadError` on bookshelf → Displays loading status line (`settled === false`), never premature empty prompt.
- Author scrolls up (`scrollHeight - scrollTop - clientHeight >= 48`) during AI streaming → `atBottom` becomes `false`, streaming `ResizeObserver` stops auto-scrolling so reading position is undisturbed, and `↓ 回到最新` button appears.
- All background tasks settle (`!tasks.value.some(active)`) and popover is closed (`!tasksOpen.value`) → `timer` is cleared; zero background IPC calls occur while idle.

### 5. Good/Base/Bad Cases
- **Good**: Cold launch loads entry `index-*.js` `< 550 kB` (down from `5.67 MB`), opens 1 `BrowserWindow` with 0 WebGL canvases, filters books locally in `ProjectLibrary.vue`, and wakes `BookTabs.refreshTasks()` only while an AI task runs.
- **Base**: Empty workspace after first read (`loaded: true, loading: false, projects: []`) renders `尚无本地作品` with `新建第一部作品` CTA.
- **Bad**: Re-importing `@copilotkit/vue/v2` or `three`/`pixi.js`, or scheduling unconditional `setTimeout(refreshTasks, 1500)` in `BookTabs.vue` `finally`.

### 6. Tests Required
- `tests/unit/renderer/vsc-astryx-workbench.test.ts`: Asserts absence of heavy packages in `package.json`, absence of `pet.html`/`desktop-pet` in `electron.vite.config.ts`, zero `@copilotkit/vue` in `AssistantChatSurface.vue`, conditional timer guard in `BookTabs.vue`, and zero Emoji in `ProjectLibrary.vue`.
- `tests/integration/main-output-directory.test.ts` & `tests/integration/ipc-boundary.test.ts`: Verify single preload/renderer entry and registered IPC decoders without companion channels.
- `tests/unit/library/library-appearance.test.ts` & `tests/unit/app/settings-title-tabs.test.ts`: Verify minimalist `ProjectLibrary.vue` contract and `common` settings category (`['appearance']`).

### 7. Wrong vs Correct
#### Wrong
```ts
// Unconditional 1.5s polling forever + importing 9 MB CopilotChatView wrapper
import { CopilotChatView } from '@copilotkit/vue/v2'
finally { if (!disposed) timer = setTimeout(refreshTasks, 1500) }
```
#### Correct
```ts
// Native Vue Grid + ResizeObserver chat scroll container, and zero-idle-wakeup polling
finally {
  if (!disposed && request === taskRefresh && (tasks.value.some(active) || tasksOpen.value)) {
    timer = setTimeout(refreshTasks, 1500)
  }
}
```

---

## Scenario: 4-Tier Unified Feedback Primitives & Declarative `WorkbenchContributionRegistry`

### 1. Scope / Trigger
- Trigger: Any renderer feature or writing-plugin UI extension surfacing user notifications (`Banner` / `Alert` / `Toast` / `Snackbar` / `Notification Center`), modal dialogs (`UiDialog`), or contributing Activity Bar views, Bottom Panel tabs, Status Bar items, or Command Center (`>` / `Ctrl+Shift+P`) commands.

### 2. Signatures
- Notification engine (`ui/feedback/notification-store.ts`):
  - `createNotificationStore()` / singleton `notificationStore`:
    - `notify(input: string | NotifyInput): string`
    - `snackbar(title: string, action: FeedbackAction, options?: Omit<NotifyInput, 'title' | 'action'>): string`
    - `info | success | warning | error | loading(title: string, extra?): string`
    - `dismiss(id: string): void`, `setDoNotDisturb(enabled: boolean): void`, `toggleCenter(open?: boolean): void`
- Contribution registry (`app/registry/workbench-registry.ts` & `window.lanjianWorkbench`):
  - `createWorkbenchRegistry()`:
    - `registerActivityItem(item: ActivityBarContribution): DisposeFn`
    - `registerBottomPanelTab(tab: BottomPanelTabContribution): DisposeFn`
    - `registerStatusBarItem(item: StatusBarContribution): DisposeFn`
    - `registerBanner(banner: BannerContribution): DisposeFn`
    - `registerCommand(command: WorkbenchCommandContribution): DisposeFn`
    - `searchCommands(query: string): WorkbenchCommandContribution[]`
    - `executeCommand(id: string): Promise<boolean>`

### 3. Contracts
- One-Way Dependency Invariant: `src/renderer/ui/feedback/*` MUST NEVER import from `src/renderer/app/*` or `src/renderer/features/*` (`npm run check:architecture` Tarjan SCC enforced).
- Deterministic 6-Tier CSS `@layer` Cascade (`assets/css-layers.css` → `main.js`):
  - `@layer tokens, base, components, features, feedback;` followed by authoritative `astryx-vscode-workbench.css`.
  - All status tokens (`--ui-info-*`, `--ui-success-*`, `--ui-warning-*`, `--ui-danger-*`, `--ui-locked-*`) derive via `color-mix(in srgb, ...)` from active palette tokens; `:hover` blocks in `assets/*.css` never use `--studio-coral`, `--gold`, `#hex`, or `rgb()`.
- Z-Index Stacking Order: `.ui-dialog-backdrop` (`1100`) < `dialog.vsc-command-palette` (`1150`) < `.ui-toast-region` (`1180`) < `.ui-notification-center` (`1185`), ensuring Toasts/Snackbars triggered while a modal is open are never blurred under the modal backdrop.
- Backward-Compatible Bridge: `create-feedback-actions.js` (`notice`, `guard`) and `watch(toast)` in `AppShell.vue` route legacy string notices directly into `notificationStore`.

### 4. Validation & Error Matrix
- `visibleToasts.length >= 4` → Subsequent toasts queue in `queuedToasts` and auto-drain FIFO as visible items close.
- Duplicate `id` passed to `notify({ id, ... })` → Updates the existing visible/queued toast and history record in-place (used for `loading` → `success | error` transitions without history duplication).
- `doNotDisturb === true` → `info | success | warning | loading` items archive silently into `history` and increment `unreadCount` without popping floating cards; `tone === 'error'` still surfaces immediately so data-safety alerts are never hidden.
- Pointer hover or keyboard focus inside `UiToastRegion` → `pauseTimers()` freezes remaining countdown ms; `resumeTimers()` restarts remaining ms on leave.

### 5. Good/Base/Bad Cases
- **Good**: Background AI task on an inactive book completes → `BookTabs.vue` emits `notificationStore.snackbar('《书名》详细章纲：已完成', { label: '前往查看', onClick })`, recorded in Status Bar `🔔` Notification Center for later replay if missed.
- **Base**: Feature module registers a custom command and banner via `workbenchRegistry.registerCommand(...)` / `registerBanner(...)` and invokes the returned `DisposeFn` on unmount.
- **Bad**: Importing `useWorkspace()` inside `src/renderer/ui/feedback/*` (creates runtime cycle), writing ad-hoc `<div class="my-custom-toast">`, or reading non-existent `mirrorLayoutPreview.entries` instead of `mirrorLayoutPreview.items`.

### 6. Tests Required
- `tests/unit/renderer/workbench-extensibility-and-feedback.test.ts`: Verifies 4-toast overflow queue & FIFO drain, in-place `id` status transition, Snackbar action execution, Do Not Disturb error pass-through, `WorkbenchContributionRegistry` ordering/`when()` reactivity/`DisposeFn` cleanup, `@layer` declaration, and zero Emoji glyphs.
- `tests/unit/renderer/app-shell-split.test.ts`: Verifies `WorkbenchBannerHost.vue` and all `SHELL_PARTS` compile with zero unbound string refs.

### 7. Wrong vs Correct
#### Wrong
```ts
// Overwriting a single global string ref and hardcoding ad-hoc banner markup in AppShell.vue
workspace.toast.value = '保存成功' // clobbers previous unread message after 2.8s with no undo or history
```
#### Correct
```ts
// Structured stackable Toast / actionable Snackbar + declarative registry banner
notificationStore.snackbar('已将图片设为全局工作台背景壁纸', { label: '撤销', onClick: undoImageBackdrop }, { tone: 'success' })
const dispose = workbenchRegistry.registerBanner({ id: 'ext.ready', order: 20, tone: () => 'info', when: () => isReady.value, message: () => '...' })
```

---

## Scenario: Magpie Multi-Source Plugin Hub, Remote Local-Model Feed, Skydive Voice HUD & Unified Tool/MCP Bus

### 1. Scope / Trigger
- Trigger: Any modification to the writing-plugin marketplace (`WritingPluginSettings.vue`), local GGUF model catalog/downloader (`LocalModelCatalogFeedService`), real-time voice workspace control (`VoiceSpeechService` / `SkydiveVoiceHud.vue`), or full-project tool & MCP exposure (`LanjianToolBus` / `LoopbackMcpHttpServer` / `lanjian-mcp-stdio.mjs`).

### 2. Signatures
- Tool Bus & MCP IPC (`DesktopToolBusApi` / `DesktopMcpApi` in `contracts/mcp/tool-bus-contracts.ts`):
  - `tool-bus:list` → `list(): Promise<LanjianToolDefinition[]>`
  - `tool-bus:invoke` → `invoke(input: LanjianToolInvokeInput): Promise<LanjianToolResult>`
  - `tool-bus:confirm` / `tool-bus:cancel-confirm` / `tool-bus:pending`
  - `mcp:status` / `mcp:update-config` / `mcp:rotate-token`
- Voice Control IPC (`DesktopVoiceApi` in `contracts/assistant/voice-contracts.ts`):
  - `voice:get-settings` / `voice:save-settings` / `voice:transcribe` / `voice:synthesize` / `voice:execute-command`
- Local Model Feed IPC (`LocalModelsApi` in `contracts/models/local-model-contracts.ts`):
  - `local-models:feed-state` / `local-models:feed-config` / `local-models:feed-refresh`
- Plugin Discover & URL Install IPC (`WritingPluginsApi` in `contracts/writing-plugins/management-contracts.ts`):
  - `writing-plugins:discover-catalog` / `writing-plugins:registry-feeds-get` / `writing-plugins:registry-feeds-save` / `writing-plugins:registry-feeds-refresh` / `writing-plugins:preview-url-install`

### 3. Contracts
- 2-Tier Execution Safety Gate (`LanjianToolBus`):
  - Tier 1 (`direct`): Read/search queries, `workbench_control_ui` navigation/split/theme actions, creating new books/volumes/chapters, writing into empty `.md` documents, candidate generation, and on-demand consistency checks execute immediately (`status: 'completed'`).
  - Tier 2 (`gated`): Overwriting non-empty `.md` documents (`markdown_write_document` / `markdown_patch_document`), trashing books (`library_trash_book`), or deleting chapters (`planning_delete_chapter`) verifies `expectedRevision` and returns `{ status: 'confirmation-required', confirmToken, currentRevision }` until confirmed via `tool-bus:confirm`, spoken `"确认"`, or MCP `_confirmToken`.
- Loopback MCP Security:
  - `LoopbackMcpHttpServer` binds strictly to `127.0.0.1`, verifies `Authorization: Bearer <token>` via `timingSafeEqual`, rejects any request carrying a browser `Origin` header (`403`), and writes `<userData>/mcp-endpoint.json` for `desktop/scripts/lanjian-mcp-stdio.mjs`.
- Remote Model & Plugin Integrity:
  - Remote model feeds (`version: 1`) and mirror rewrites (`huggingface` / `hf-mirror` / `custom`) must enforce `https://` transport (except test loopback when `LANJIAN_ALLOW_LOOPBACK_FEEDS=1`) and exact 64-char hex SHA-256 verification before activating any `.gguf` or `.zip` plugin package.

### 4. Validation & Error Matrix
- `expectedRevision` mismatch on `markdown_write_document` or `markdown_patch_document` → Throws `CONFLICT` immediately without issuing a confirmation token or modifying SQLite.
- Missing/invalid `Authorization: Bearer` header on `POST /mcp` → Returns HTTP `401`.
- Browser request with `Origin` header to `127.0.0.1:<port>/mcp` → Returns HTTP `403`.
- Remote model manifest entry with malformed `sha256` or non-HTTPS `url` → Rejects refresh with `VALIDATION_ERROR` and retains cached/builtin catalog intact.
- Remote plugin ZIP `sha256 !== expectedDigest` in `previewUrlInstall` → Throws `VALIDATION_ERROR` before creating an install plan.

### 5. Good/Base/Bad Cases
- **Good**: External MCP client connects via `node scripts/lanjian-mcp-stdio.mjs`, calls `tools/list` (26 tools) and `resources/read` (`lanjian://markdown/...`), writes an empty `总纲.md` directly, and triggers a Tier 2 confirmation Snackbar/HUD gate when patching non-empty `设定/世界观.md`.
- **Base**: Offline machine with zero OIDC env vars opens `插件市场` → `Discover` immediately displays official bundled plugins with `Policy / Tool / Agent / Genre` chips, and `模型超市` falls back cleanly to `catalog.ts`.
- **Bad**: Binding MCP HTTP server to `0.0.0.0`, bypassing `readPluginPackage` / `fileMatches` SHA-256 checks for mirror downloads, or adding an `invokeValidated(...)` channel without registering its result decoder in `contracts/core/ipc-response.ts`.

### 6. Tests Required
- `tests/unit/mcp/tool-bus-mcp-voice-and-feeds.test.ts`: Covers `LocalModelCatalogFeedService` merge/mirror/SHA-256 rejection, `PluginRegistryFeedService` role badges & digest guard, `LanjianToolBus` Tier 1 vs Tier 2 `confirmToken` + `expectedRevision` conflict, `LoopbackMcpHttpServer` `401`/`403` + `lanjian-mcp-stdio.mjs` E2E JSON-RPC session, `VoiceSpeechService` fast-intent & confirmation routing, and zero Emoji across all new SFCs.
- `tests/integration/ipc-boundary.test.ts`: Asserts 1:1 parity between preload `invokeValidated` channels and `registeredIpcResultChannels`.

### 7. Wrong vs Correct
#### Wrong
```ts
// Direct unguarded overwrite of author prose from an external tool/MCP call + 0.0.0.0 listener
server.listen(39271, '0.0.0.0')
await documents.updateChapter(id, { content: externalText, reason: 'manual' }) // clobbers concurrent edits!
```
#### Correct
```ts
// Loopback-only Bearer-authenticated MCP + VirtualMarkdownTree expectedRevision + Tier 2 confirmToken gate
server.listen(preferredPort, '127.0.0.1')
const res = await toolBus.invoke({ name: 'markdown_write_document', arguments: { target, content, expectedRevision }, caller: 'mcp' })
// Non-empty doc returns { status: 'confirmation-required', confirmToken } until approved!
```

---

## Scenario: Single-Line VS Code Explorer, Right-Click Context Menu, Dual-Channel Volume Rename & Volume-Grouped Shelf Summary

### 1. Scope / Trigger
- Trigger: Any modification to `NovelFolderExplorer.vue`, `ExplorerContextMenu.vue`, `WorkbenchEditorArea.vue` tab context menu, `OutlineWorkspace.vue` volume title editing, `projects:reveal-path` IPC, or `ProjectService` bookshelf chapter/word-count aggregation for V3 volume-grouped novels.

### 2. Signatures
- IPC / Preload (`ProjectsApi` & `contracts/library/ipc.ts`):
  - `projects:reveal-path` → `revealPath(relativePath?: string): Promise<{ revealed: boolean; targetPath: string }>`
  - `decodeOptionalProjectRelativePathArgs(args: unknown[]): [string | undefined]`
- Explorer & Tab Context Menu (`app/components/ExplorerContextMenu.vue`):
  - Props: `{ open: boolean; x: number; y: number; items: ExplorerContextMenuItem[]; testId?: string }`
- Tab management (`app/composables/use-workbench-tabs.ts`):
  - `closeOtherTabs(keepUri: string): Promise<void>`
  - `closeTabsToRight(anchorUri: string): Promise<void>`
  - `closeAllTabs(): Promise<void>`
- Shelf manuscript scanner (`main/modules/library/application/project-service.ts`):
  - `listManuscriptFileEntries(root: string): Promise<Array<{ relativeFromProse: string; baseName: string }>>`

### 3. Contracts
- Strict Single-Line `22px` Explorer Rows & Large-Book Smart Collapse:
  - Every folder row (`.vsc-tree-folder-row`), volume folder (`第XX卷-{title}`), and `.md` file row (`.vsc-tree-row`) enforces `height: 22px; max-height: 22px; overflow: hidden` with `<span class="vsc-tree-label">` (`white-space: nowrap; text-overflow: ellipsis`) and hover-only `.vsc-tree-row-action` buttons.
  - On multi-volume or `> 60`-chapter books (such as 560–900 chapter novels), nested volume subfolders default to collapsed except for the active volume (or Volume 1), with a one-click `全部折叠` (`data-testid="explorer-collapse-all"`) toolbar button.
- Dual-Channel Volume & Chapter Rename:
  - Channel A (Explorer): Right-clicking `重命名...` or pressing `F2` on `卷纲/第XX卷-*.md`, `章纲/第XX卷-*`, `正文/第XX卷-*`, `章纲/*/*.md`, or `正文/*/*.md` mounts `<input data-testid="explorer-inline-rename-input">`, auto-stripping accidental `第XX卷-` / `第YY章-` prefixes and `.md` suffixes before calling `renameOutlineVolume` or chapter update.
  - Channel B (Editor): Opening `卷纲/第XX卷-*.md` renders an editable volume title input (`title-editable` on `OutlineWorkspace.vue` `kind="volume"`) that debounces/flushes into `renameOutlineVolume(selectedVolume, next)`. Its watcher MUST use a tuple source `watch([selectedVolume, () => selectedVolumeMeta.value?.title ?? ''], ...)` (never `watch(() => [a, b])`, which returns a fresh Array reference on every `outlinePlanning` refresh and clobbers in-progress typing) and skip external overwrites while `volumeTitleTimer !== null`.
  - Both channels trigger `refreshOpenTabLabels()` in `use-workbench-tabs.ts`, updating open volume/chapter tab labels and breadcrumbs immediately.
- Zero Unassigned-Volume (`未分卷`) Flash & Large-Book Open Acceleration:
  - `resetWorkItemTransientState()` resets `workspaceDirectoryHydrated.value = false`; `loadWorkspace()` fetches `outlines.planningStatus()` in parallel with `workspace.bootstrap()` and hydrates `outlinePlanning.value` BEFORE `chapters.value`, flipping `workspaceDirectoryHydrated.value = true` only after both are populated so `NovelFolderExplorer.vue` and `use-workbench-tabs.ts` never synthesize a transient clickable `未分卷` (`UNASSIGNED_VOLUME_FOLDER`) state across bookshelf entry, reload, or import.
  - Read-only SQLite snapshot inspection (`stableEventReadSnapshot`) shares ref-counted immutable snapshot leases while the canonical `(size, mtimeNs, ctimeNs, 4KB header/WAL head-tail SHA-256)` source signature is unchanged, and `OutlinePlanningService.chapterStatuses` / `chronicleChapterPlans` precompute book-level `prepareStatusContext` once (`O(V + C)` instead of `O(C^2)`).
- Sub-60ms Chapter & Tab Switching Contract (900+ Chapter Books):
  - `DeskWorkspace.vue` MUST bind `:key="current.id"` (never `:key="`${current.id}:${selectedId}`"`) on `<ManuscriptEditor>` so CodeMirror 6 switches documents in-place via `view.setState(createState())` without tearing down DOM/observers or running a throwaway `snapshotChange` diff before `documentKey` updates.
  - Interactive chapter/tab switches (`selectChapter(..., { backgroundProjection: true })`) commit clean in-memory prose state synchronously (`< 1ms`) and debounce background `refreshWorkflow` (`140ms`) and `useDocumentReview` `readTarget` (`90ms`) rather than blocking UI selection on IPC.
  - `NovelFolderExplorer.vue` MUST use `v-if` (never `v-show`) on `.vsc-tree-children` and keep `proseVolumeGroups` independent of `selectedId` / `chapterTitle`; closed `<dialog>` components (`ManuscriptExportDialog.vue`, `QuickChapterOpen.vue`) MUST gate their 900-item lists on open state, and `use-workbench-tabs.ts` MUST NOT place `{ deep: true }` watchers over `chapters.value` or `outlineFullCatalog.value`.
  - Single-chapter outline reads (`SqliteManuscriptService.chapterOutline` / `planningOutline`) MUST use `database.formalOutline(legacyKey)` indexed point lookup instead of `database.formalOutlines().find(...)`, and `SqliteManuscriptService.recordConsistencyFindings` memoizes unchanged `(workItemId, chapterId, bodyVersionId, contentHash, ruleLayer, findings)` runs (invalidated on `decideConsistencyFinding`) so reading chapters never writes redundant WAL transactions that invalidate read-only snapshots.
- Sandboxed Reveal in OS File Manager (`projects:reveal-path`):
  - Resolves `relativePath` strictly inside the active canonical book root via `projectTargetPath(root, join(root, ...))`, falling back up parent directories inside `root` when a virtual `.md` path has not yet been written to disk, and invokes `shell.showItemInFolder(targetPath)`.
- Volume-Grouped Shelf Summary (`ProjectService.summary`):
  - `listManuscriptFileEntries` inspects both top-level `正文/*.md` and 1-level volume subdirectories `正文/<第XX卷-*>/*.md`, ensuring V3 volume-grouped books display accurate `chapterCount` and `wordCount` on `ProjectLibrary.vue`.

### 4. Validation & Error Matrix
- `relativePath` contains `..`, null bytes, drive colon (`C:`), or escapes active project root → `decodeOptionalProjectRelativePathArgs` / `projectTargetPath` throws `VALIDATION_ERROR` before touching the filesystem or `shell.showItemInFolder`.
- Empty inline rename input or unchanged title on `Enter` / `blur` → Cancels cleanly without issuing a redundant IPC mutation.
- `Escape` pressed during inline rename or open context menu → Cancels rename / closes menu immediately without mutating state.
- Duplicate chapter number across volume subdirectories in `正文/` → `summarizeChapterFiles` surfaces `status: 'chapter-review'` with `duplicateIds` rather than silently dropping chapters.

### 5. Good/Base/Bad Cases
- **Good**: 900-chapter, 8-volume novel opens on the bookshelf with exact `900 章 / 194.8 万字`, expands Volume 1 in `22px` single-line `...` rows, opens VS Code right-click menu on Volume 1, and renames Volume 1 via `F2` updating `卷纲/`, `章纲/`, `正文/`, and open tabs in lockstep.
- **Base**: Virtual `设定/人物设定.md` right-clicked → `在文件资源管理器中显示` falls back to revealing the book root folder when `设定/` is virtual.
- **Bad**: Passing `../../Windows/System32` to `projects:reveal-path` (rejected by decoder), omitting `class="vsc-tree-label"` on volume folder `<span>` (causes 2-line wrap), or scanning only flat `readdir(join(path, '正文'))` without 1-level volume subdirectories (displays `0 章 / 0 字` on V3 books).

### 6. Tests Required
- `tests/integration/ipc-boundary.test.ts`: Verifies `decodeOptionalProjectRelativePathArgs` accepts valid relative paths / `undefined` and rejects `..`, drive prefixes, and control characters, plus 1:1 preload channel parity for `'projects:reveal-path'`.
- `tests/unit/renderer/vsc-astryx-workbench.test.ts`: Verifies single-line `22px` Explorer contract, `ExplorerContextMenu.vue` zero-Emoji & context menu wiring, dual-channel volume rename bindings, and `ProjectService` volume-subdirectory chapter/word counting.

### 7. Wrong vs Correct
#### Wrong
```ts
// Flat-only readdir misses V3 正文/第01卷-xxx/*.md chapters (shows 0 chapters / 0 words on shelf!)
const manuscriptFiles = await readdir(join(path, '正文')).catch(() => [])
```
#### Correct
```ts
// Scans both flat 正文/*.md and 1-level 正文/<第XX卷-*>/*.md volume folders
const manuscriptEntries = await listManuscriptFileEntries(path)
const manuscriptFilesSummary = summarizeChapterFiles(manuscriptEntries.map(item => item.baseName))
const wordCount = await countManuscriptWords(path, manuscriptEntries)
```

---

## Scenario: Unified VS Code Settings Center, Live Hub GGUF Model Store & Open-Skydive Voice Pipeline

### 1. Scope / Trigger
- Trigger: Cross-layer contract unifying Bookshelf (`!current`) and Active-Book (`current`) Settings into a single two-column VS Code floating window (`floating-settings-window`), unlocking `baseUrl` and `protocol` updates on saved global API connections, enabling live website GGUF discovery/search in the Model Store (`local-models:hub-search`), and wiring sanctioned foreground microphone arming (`voice:set-mic-armed`) with 16kHz PCM WAV + VAD + offline Windows `zh-CN` / global cloud ASR for Open-Skydive voice control.

### 2. Signatures
- API Connection Update (`contracts/models/model-connections.ts` & `ModelConnectionsService`):
  - `decodeConnectionUpdate(value: unknown): ConnectionUpdate` (`{ expectedRevision, id, connectionRevision, name?, baseUrl?, protocol?, enabled?, apiKey?, clearApiKey? }`)
  - `assertGlobalConnectionTransition(before, after)` — permits `baseUrl` / `protocol` mutation iff `next.revision === nextConnectionRevision(previous.revision)`.
- Live Website Model Hub (`contracts/models/local-model-contracts.ts` & `LocalModelCatalogFeedService`):
  - IPC `local-models:hub-search` → `searchHub(input?: { query?: string; sort?: 'trending' | 'downloads' | 'recent'; limit?: number }): Promise<LocalModelFeedRefreshResult>`
- Open-Skydive Voice Pipeline (`contracts/assistant/voice-contracts.ts`, `VoiceSpeechService` & `WindowsNativeAsr`):
  - IPC `voice:set-mic-armed` → `setMicArmed(armed: boolean): Promise<boolean>` (bounded 5-minute lease, auto-revoked on `BrowserWindow` `blur` / `hide` / `closed`)
  - IPC `voice:transcribe` → `transcribe(input: VoiceTranscribeInput): Promise<{ text: string; engine: 'openai-compatible' | 'gemini-native' | 'windows-native' }>`

### 3. Contracts
- Single Floating Settings Window Everywhere:
  - `AppShell.vue` mounts zero `<LibrarySettingsDialog />` instances and binds `<WorkbenchFloatingWindow test-id="floating-settings-window" :open="settingsWindowOpen">`. All triggers (Bookshelf top-right gear `titlebar-open-settings`, `ProjectLibrary` `@settings`, `Ctrl+,`, Activity Bar gear, Command Palette, `InspirationLibrary` `@models`) call `openSettingsWindow(section?)`, which runs `selectSettingsSection(...)` to hydrate async section state.
  - `SettingsWorkbench.vue` renders a two-column VS Code layout (`vsc-settings-toc` category/leaf tree + `vsc-settings-pane`), destructures `explorerWidth` and `assistantWidth`, omits retired modules (`replayOpening`, `trial`, `consistency-evaluation`, V3 `sqlite-shadow` cutover), presents 3 human-readable presets (`light-64k`, `balanced-150k`, `deep-300k`) on `context`, and renders explicit Workspace Scope cards on book-only sections when `!current`.
- Live Website Model Store (`LocalModelCatalogFeedService`):
  - Defaults `mirror: 'hf-mirror'` (`https://hf-mirror.com`) with `feedUrl: ''`. When `feedUrl` is empty, `refreshFeed()` and `searchHub()` query `${hubOrigin}/api/models?filter=gguf` and `${hubOrigin}/api/models/${author}/${repo}?blobs=true`, filter out non-LLM (`tts`/`asr`/`embedding`) repos, extract verified single-file `.gguf` weights with 64-char `lfs.sha256` digests, cache blob manifests on disk, and merge into `LocalModelService`.
- Open-Skydive Voice Control (`create-main-window.ts`, `use-voice-control.ts`, `SkydiveVoiceHud.vue`):
  - `window-security.ts` `isAllowedMicrophoneCapture` remains unchanged; `create-main-window.ts` supplies `armed: Boolean(runtime.voiceService?.isMicArmed())`.
  - Renderer never uses `webkitSpeechRecognition` (unsupported in Electron without Google closed-source keys); instead it arms the mic via `voice.setMicArmed(true)`, captures 16kHz 16-bit mono RIFF WAV via WebAudio with adaptive noise-floor + RMS VAD (~820ms silence commit + echo suppression during TTS), and renders Open-Skydive's collapsible **Capsule**, **Blue Virtual Target Pointer (`skydive-target-pointer`)**, and **`Esc` instant takeover**.
  - `VoiceSpeechService.transcribe` resolves cloud credentials from Global `ModelConnectionsService` (`openai-compatible` `/audio/transcriptions` and `gemini-native` multimodal `generateContent`) and falls back seamlessly to warm persistent `WindowsNativeAsr` (`System.Speech.Recognition.SpeechRecognitionEngine` `zh-CN` command + dictation grammars).

### 4. Validation & Error Matrix
- `baseUrl` or `protocol` modified in `ModelConnectionsStore.commit` without advancing `connection.revision` → `assertGlobalConnectionTransition` throws `STORAGE_ERROR`.
- `baseUrl` or `protocol` updated via `ModelConnectionsService.update` while an old `prepareCredential` handle is in flight → `prepared.use()` throws `CONFLICT` before decrypting or sending.
- Main window loses focus (`blur`) or hides (`hide`) while microphone is armed → `VoiceSpeechService` immediately sets `micArmedUntil = 0`, denying any subsequent background media check.
- Cloud chat connection lacks `/audio/transcriptions` (HTTP 404/400) in `engine: 'auto'` mode → Automatically falls back to `WindowsNativeAsr` offline `zh-CN` WAV transcription instead of failing.

### 5. Good/Base/Bad Cases
- **Good**: Clicking Settings on `我的作品` Bookshelf opens the `1100×720` VS Code Settings Center, edits an existing API connection from `openai-compatible` to `gemini-native` with a new URL, syncs live `DeepSeek`/`Qwen3` GGUF models from `hf-mirror.com`, and transcribes spoken Chinese `"打开总纲"` offline via `WindowsNativeAsr` with Blue Target Pointer highlight.
- **Base**: Offline machine opens `模型商店` → Gracefully displays cached website GGUF models + builtin baseline without crashing.
- **Bad**: Routing `!current` Settings to retired `LibrarySettingsDialog.vue`, hardcoding `armed: false` in `create-main-window.ts`, or falling back to `window.webkitSpeechRecognition` in Electron.

### 6. Tests Required
- `tests/unit/models/global-model-connections.test.ts`: Verifies `baseUrl` & `protocol` updates, revision increment, no-op idempotency, and stale handle revocation.
- `tests/unit/models/local-model-live-hub.test.ts`: Verifies live Hub GGUF discovery, `searchHub` query/sort routing, `lfs.sha256` validation, and non-LLM tag exclusion.
- `tests/unit/assistant/skydive-voice-pipeline.test.ts` & `tests/integration/window-security.test.ts`: Verifies opt-in mic arming + blur auto-disarm, 16kHz RIFF WAV encoding, real spoken Chinese WAV transcription via `WindowsNativeAsr`, and Bookshelf cloud Gemini/OpenAI ASR.

### 7. Wrong vs Correct
#### Wrong
```ts
// Broken in Electron: hardcoded armed:false blocks getUserMedia, and webkitSpeechRecognition fails with network error
isAllowedMicrophoneCapture({ ..., armed: false })
const rec = new window.webkitSpeechRecognition()
```
#### Correct
```ts
// Opt-in foreground lease + 16kHz PCM WAV + VAD + Global Cloud / Windows Native zh-CN offline ASR
await desktop.voice.setMicArmed(true)
const wavBytes = encodePcm16Wav(downsampleTo16kMono(rawFloat32, sampleRate), 16_000)
const { text, engine } = await desktop.voice.transcribe({ audioBase64, mimeType: 'audio/wav', language: 'zh' })
```


---

## Scenario: Qidian Male/Female Genre Taxonomy, Official Genre-Guidance Table Accounting & 3-Way Catalog Sync

### 1. Scope / Trigger
- Trigger: Any addition, rename, or strategy adjustment to novel genres/subgenres across `genreCatalog`, `GENRE_STAGE_PLAYBOOKS`, `story-planning/genre-guidance.txt`, or `NOVEL_GENRES` in the Inspiration Library.

### 2. Signatures
- Worldbuilding Genre Catalog (`contracts/worldbuilding/genre-catalog.ts`):
  - `export type GenreChannel = 'male' | 'female'`
  - `export const genreChannels: readonly GenreChannelOption[]` (`男频` / `女频`)
  - `genresForChannel(channel: GenreChannel): readonly GenreOption[]`
  - `channelForGenre(genre: string): GenreChannel`
  - `genreChannelLabel(genreOrChannel: string): '男频' | '女频'`
- Creative Policy Asset Accounting (`@lanjian/writing-plugin-contracts` `creative-policy.ts`):
  - `validateCreativeAssets(manifest: PluginManifest, files: ReadonlyMap<string, string>): void`
- Inspiration Library Genres (`contracts/inspiration/genres.ts`):
  - `novelGenresForChannel(channel: NovelGenreChannel)` / `novelGenreChannel(id: NovelGenreId)`

### 3. Contracts
- 25 Distinct Qidian Primary Categories (`15 男频 + 10 女频`):
  - Every `GenreOption.id` is unique across both channels (`玄幻..短篇` for `'male'`, `古代言情..现实生活` for `'female'`), so `BookProfile.genre` deterministically derives `channel` with zero SQLite schema migration, and every genre provides `>= 6` unique subgenres plus a dedicated 4-stage playbook (`outline / chapterOutline / prose / review`) in `genre-writing.ts`.
  - UI entrypoints (`ProjectLifecycleDialogs.vue` `[data-testid="create-book-channel"]`, `BookDefinitionForm.vue` `[data-testid="book-channel"]`, `ImportWorkspaceDialog.vue`, `InspirationLibrarySidebar.vue` `[data-testid="inspiration-channel-filter"]`) filter or group categories by `男频 / 女频` while preserving `legacyBookGenre` / `legacyBookSubgenre` options for migrated custom genres and `min-height: 32px` sidebar button targets.
- Lookup-Table Context Accounting & Official Release Pinning:
  - For `slot === 'genre-guidance'` assets starting with `{` (`format: 'genre-guidance-v1'`), `validateCreativeAssets` validates the full JSON table up to `64 * 1024` bytes (`<= 128` genres × `<= 128` subgenres) and counts its **worst-case single-selection emitted length** (`<= 12000`) toward `contributionLimits.contextChars` (`24000`), while plain-text policy assets still enforce `source.length <= 12000`.
  - Updating `official/story-planning/genre-guidance.txt` requires bumping `official/story-planning/lanjian-plugin.json` version, freezing `official-history/story-planning/<version>/`, appending the package & release set in `official-history/releases.json` without mutating prior historical versions, and running `npm --prefix packages/writing-plugin-package run build`.

### 4. Validation & Error Matrix
- `genreCatalog` modified without syncing `official/story-planning/genre-guidance.txt` and rebuilding `official-catalog.generated.ts` → `tests/unit/worldbuilding/qidian-genre-catalog.test.ts` fails 1:1 parity assertion.
- Editing `official/story-planning/*` in-place without bumping `version` and freezing `official-history/story-planning/<version>` → `build-official.mjs` fails digest immutability check against `releases.json`.
- Removing any legacy `NovelGenreId` (`urban, xianxia, xuanhuan, fantasy, scifi, mystery, history, romance, game, wuxia, unclassified`) → Breaks existing `library.sqlite` `source_classifications` rows (`STORAGE_ERROR`).

### 5. Good/Base/Bad Cases
- **Good**: Adding or updating Qidian genres updates `genre-catalog.ts`, `genre-writing.ts`, `genres.ts`, and `story-planning@1.9.0` in lockstep, keeping `qidian-genre-catalog.test.ts` and `official-release-recovery.test.ts` green.
- **Base**: Imported legacy book with custom `genre: '都市修仙'` opens in `BookDefinitionForm.vue` displaying `原有主类：都市修仙` without losing its saved string.
- **Bad**: Counting raw 51 KB `genre-guidance-v1` lookup JSON bytes directly as injected prompt characters, or mutating historical `official-history/story-planning/1.8.0` files.

### 6. Tests Required
- `tests/unit/worldbuilding/qidian-genre-catalog.test.ts`: Asserts 15 male + 10 female Qidian categories, unique subgenres (`>= 6`), 4-stage dedicated playbooks, 1:1 parity with `genre-guidance.txt` and `officialCreativePackages()`, and `NOVEL_GENRES` backward compatibility.
- `packages/writing-plugin-contracts/tests/creative-policy.test.mjs` & `tests/unit/writing-plugins/official-release-recovery.test.ts`: Verify `>12 KB` `genre-guidance-v1` table accounting and immutable official release history recovery.

### 7. Wrong vs Correct
#### Wrong
```ts
// Editing genre-catalog.ts alone leaves official story-planning plugin and GENRE_STAGE_PLAYBOOKS out of sync
export const genreCatalog = [ ...newGenres ] // story-planning still falls back to generic guidance!
```
#### Correct
```ts
// Keep 3-way sync: genre-catalog.ts + genre-writing.ts playbooks + story-planning@<bumpedVersion> genre-guidance.txt + NOVEL_GENRES
// Verified automatically by tests/unit/worldbuilding/qidian-genre-catalog.test.ts
```

---

## Scenario: Pure `.md` Flat Explorer, `设定/伏笔与关系.md`, Cursor-Grade `.md` AI Agent Harness & In-Page 25-Genre Prompt Switcher

### 1. Scope / Trigger
- Trigger: Any modification to `NovelFolderExplorer.vue` root hierarchy, `设定/伏笔与关系.md` (`FORESHADOW_RELATIONS_PROVIDER`), builtin `.md` workspace tools (`markdown-workspace.ts` / `builtinToolAliases` / `AssistantRunService.execute`), `GlobalAssistantHost.vue` / `AgentHarnessComposerBar.vue` context & mode protocol, or the in-page 25-genre Qidian switcher inside `SettingsWorkbench.vue` (`settingsSection === 'prompts'`).

### 2. Signatures
- Shared Harness Protocol (`contracts/assistant/agent-harness-protocol.ts`):
  - `parseHarnessModeFromMessage(message: string | null | undefined): 'agent' | 'plan' | 'ask'`
  - `parseHarnessDisplayTurn(rawMessage: string | null | undefined): { mode, activePath, attachedPaths, cleanText }`
  - `compileHarnessOutgoingMessage(input): string` (clamped `<= 11,400` UTF-16 code units, within `decodeAssistantConversationRequest`'s `12,000`-char ceiling)
- Builtin `.md` Workspace Tools (`main/modules/writing-plugins/adapters/builtin/markdown-workspace.ts` & `registry.ts` `builtinToolAliases`):
  - `list_book_markdown({ prefix? })`
  - `read_book_markdown({ path })`
  - `search_book_markdown({ query, limit? })`
  - `write_book_markdown({ path, content, expectedRevision? })` (gated to `mode === 'agent'`; fires `notifyMarkdownMutated` → `'tool-bus:workspace-mutated'`)
- Verbatim `设定/伏笔与关系.md` Persistence (`contracts/markdown/markdown-structured-adapters.ts`):
  - `FORESHADOW_RELATIONS_PROVIDER = 'foreshadow-relations-md'`
  - `seedForeshadowRelationsMd({ foreshadows, actions, entities, relations }): string`
  - `splitForeshadowRelationsToCardFields(markdown: string): { title, excerpt, userNotes } | null`
  - `serializeForeshadowRelationsCard(card): string`

### 3. Contracts
- Flat Explorer & Pure `.md` Canvas:
  - `NovelFolderExplorer.vue` renders `设定 / 素材 / 总纲.md / 卷纲 / 章纲 / 正文` directly at top level without an outer `.vsc-tree-root-row` book-title wrapper or `.vsc-explorer-bottom-sections` chronicle drawer; `builtin-workbench-contributions.ts` omits `activity-chronicle`, and `use-workbench-tabs.ts` redirects any legacy `active === 'timeline'` or persisted `chronicle-view` tab to `md://setting/foreshadow-relations` (`设定/伏笔与关系.md`), while `workspace-navigation.ts` retains `targetForLeaf(...)` entries for all `assistantWorkspaces` IDs (including `'preparation'`).
- Zero-Migration Verbatim `设定/伏笔与关系.md`:
  - Stored as a `sourceType: 'manual'`, `provider: 'foreshadow-relations-md'` `SourceCard` (chunked losslessly across `excerpt` + `userNotes` up to `38,000` chars with `<!-- lanjian-foreshadow-cont -->`, or deleted when cleared empty), excluded from `manualSources` / `webSources` via `isReservedSystemSourceCard`, and seeded automatically from legacy `foreshadowLedger` + `storyEntityRelations` when absent.
- Mode-Gated `.md` Agent Harness & Run Fingerprint Sync:
  - `createBuiltinRegistry` registers `markdownWorkspaceTools` only inside `if (domains?.markdownTree)` (preserving no-domain `write_file` rejection tests) and strips mutating tools (`edit_field`, `generate_planning`, `expand_outline`, `generate_manuscript`, `manuscript_assistant`, `write_book_markdown`) whenever `parseHarnessModeFromMessage(input.message)` is `'plan'` or `'ask'`.
  - When `builtin.core/write_book_markdown` completes inside `AssistantRunService.execute`, `record.fingerprint` is refreshed via `this.ports.fingerprint(record.input)` before `persist(record)` so `assertFresh` recognizes the run's own authorized `.md` write, and `'tool-bus:workspace-mutated'` triggers `reloadWorkspaceAfterExternalMutation()` + `rehydrateUnifiedMarkdown()` in the renderer.
- In-Page 25-Genre Prompt Workshop Switcher (`SettingsWorkbench.vue`):
  - `settingsSection === 'prompts'` renders `[data-testid="prompt-workshop-genre-switcher"]` (`男频 15 / 女频 10` channel pills + primary genre `<select>` + subgenre `<select>` + live `genreStrategy` note) and invokes `workspace.saveBookProfile({ quiet: true })` to refresh all 4 stage prompt baselines immediately.

### 4. Validation & Error Matrix
- Calling `write_book_markdown` on a non-empty `.md` document without prior `read_book_markdown` or `expectedRevision` → Throws `CONFLICT` (`请先调用 read_book_markdown 读取当前版本后再写入`).
- Stale `expectedRevision` passed to `write_book_markdown` → `VirtualMarkdownTreeService.writeDocument` throws `CONFLICT`, protecting concurrent editor changes.
- Forged `write_book_markdown` or `edit_field` tool call while `[HARNESS_MODE: plan|ask]` is active → Rejected by `WritingPluginDispatcher` (`AI_RESPONSE_INVALID`).
- Clearing `设定/伏笔与关系.md` to whitespace → `splitForeshadowRelationsToCardFields` returns `null` and deletes the backing `SourceCard` instead of sending empty `excerpt` + `userNotes` to `decodeSourceCardUpdateArgs`.

### 5. Good/Base/Bad Cases
- **Good**: Author opens `设定/伏笔与关系.md`, attaches `@伏笔与关系.md` or selects `/伏笔` in `Agent` mode → LLM calls `read_book_markdown` + `write_book_markdown`, user bubble displays clean text + `@伏笔与关系.md` pill, tool trace renders clickable `设定/伏笔与关系.md`, and the open editor updates live.
- **Base**: Plain text prompt in default `Agent` mode with no context chips passes through `compileHarnessOutgoingMessage` unchanged (`1:1` string identity).
- **Bad**: Adding new keys directly to `AssistantConversationRequest` without updating `obj(input, [...])` (breaks `rejectUnknown`), forgetting to refresh `record.fingerprint` after `write_book_markdown` in `AssistantRunService`, or hardcoding `px` font sizes/heights inside `SettingsWorkbench.vue` `<style>`.

### 6. Tests Required
- `tests/unit/assistant/agent-harness-composer-and-md-tools.test.ts`: Verifies `12,000`-char `compileHarnessOutgoingMessage` clamping & display stripping, `@` mention / `/` skill / trace `.md` link helpers, `Agent` read+write execution, and `Plan`/`Ask` read-only tool gating.
- `tests/unit/app/book-last-edit-memory-and-chronicle.test.ts`, `settings-scale.test.ts`, & `settings-palette.test.ts`: Verify flat Explorer, retirement of `activity-chronicle`, lossless `设定/伏笔与关系.md` seeding/chunking, and tokenized 25-genre prompt workshop switcher.

### 7. Wrong vs Correct
#### Wrong
```ts
// Mutating book state inside an AssistantRunService builtin tool without refreshing record.fingerprint
// -> next persist() -> assertFresh() throws runConflict('写作依据或模型配置已变化')!
const outcome = await dispatcher.execute(call.function.name, call.function.arguments, invocationId)
await this.persist(record, signal)
```
#### Correct
```ts
// Refresh run baseline fingerprint after an authorized builtin write_book_markdown step & notify renderer
if (desc?.pluginId === 'builtin.core' && desc.toolId === 'write_book_markdown') {
  record.fingerprint = await this.ports.fingerprint(record.input)
}
await this.persist(record, signal)
```
