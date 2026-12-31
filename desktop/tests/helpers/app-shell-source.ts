import { readFile } from 'node:fs/promises'

/**
 * AppShell 拆分后，壳层模板分布在 AppShell.vue 与它直接挂载的壳层组件里。
 * 只关心“壳层里有没有这段标记”的源码断言读这里，不必知道标记具体落在哪个文件。
 * 新从 AppShell 拆出组件时，把路径加进 SHELL_PARTS。
 */
export const SHELL_PARTS = [
  'app/AppShell.vue',
  'app/components/AppAiTaskDialogs.vue',
  'app/components/WorkbenchBannerHost.vue',
  'app/registry/workbench-registry.ts',
  'app/registry/builtin-workbench-contributions.ts',
  'app/composables/use-shell-ai-task-dialogs.ts',
  'app/composables/use-vscode-shell.ts',
  'app/composables/use-workbench-tabs.ts',
  'app/composables/use-unified-markdown-documents.ts',
  'app/composables/use-workbench-tool-bridge.ts',
  'features/assistant/composables/use-voice-control.ts',
  'features/assistant/components/SkydiveVoiceHud.vue',
  'app/components/AppTitleBar.vue',
  'app/components/SettingsWorkbench.vue',
  'app/components/WorkspaceActivityBar.vue',
  'app/components/NovelFolderExplorer.vue',
  'app/components/WorkbenchEditorArea.vue',
  'app/components/WorkbenchReferenceSplitPane.vue',
  'app/components/WorkbenchBottomPanel.vue',
  'app/components/WorkbenchStatusBar.vue',
  'features/manuscript/components/DeskWorkspace.vue',
  'features/planning/components/OutlineWorkspace.vue',
  'features/worldbuilding/components/FoundationPages.vue',
  'features/worldbuilding/components/UnifiedMarkdownDocEditor.vue',
  'features/models/components/ModelConnectionDangerDialogs.vue',
  'features/library/components/StorageMigrationDialogs.vue',
  'features/library/components/ProjectLifecycleDialogs.vue',
  'features/planning/components/PlanningAdoptionDialogs.vue',
  'features/library/components/ContinuationReviewDialogs.vue',
  'features/planning/components/PlanningSeedDialogs.vue',
  'features/manuscript/components/ManuscriptConflictDialogs.vue',
  'features/manuscript/components/ChapterCardDialogs.vue',
  'features/review/components/CharacterConflictDialog.vue',
  'features/manuscript/components/ChapterDeleteDialog.vue'
] as const

const rendererRoot = new URL('../../src/renderer/', import.meta.url)

/** 壳层各个 .vue 文件各自的源码，用于逐个做 SFC 编译检查。 */
export async function readAppShellFiles(): Promise<Array<{ path: string; source: string }>> {
  return Promise.all(SHELL_PARTS.filter(path => path.endsWith('.vue')).map(async path => ({ path, source: await readFile(new URL(path, rendererRoot), 'utf8') })))
}

export async function readAppShellSource(): Promise<string> {
  const parts = await Promise.all(SHELL_PARTS.map(path => readFile(new URL(path, rendererRoot), 'utf8')))
  return parts.join('\n')
}
