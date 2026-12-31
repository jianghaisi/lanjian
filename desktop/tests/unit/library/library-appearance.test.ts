import assert from 'node:assert/strict'
import test from 'node:test'
import { readAppShellSource } from '../../helpers/app-shell-source'
import { readFile } from 'node:fs/promises'

const libraryUrl = new URL('../../../src/renderer/features/library/components/ProjectLibrary.vue', import.meta.url)
const themeSelectorUrl = new URL('../../../src/renderer/app/components/ThemeSelector.vue', import.meta.url)
const paperWorkspaceUrl = new URL('../../../src/renderer/assets/studio-paper-workspace.css', import.meta.url)

test('library surfaces follow the active theme palette', async () => {
  const appearance = await import('../../../src/renderer/features/library/composables/library-appearance')
  const { themePalettes, themePaletteById } = await import('../../../src/renderer/app/composables/theme-palettes')
  assert.ok(themePalettes.length >= 17, 'the theme ships Astryx + 15 historical colour schemes')
  const qingzhou = themePaletteById('qingzhou')
  const surfaces = appearance.librarySurfacesFor(qingzhou)
  assert.equal(surfaces.background.color, qingzhou.vars['--canvas'])
  assert.equal(surfaces.stage.color, qingzhou.vars['--surface-muted'])
  assert.equal(surfaces.scene.color, qingzhou.vars['--surface'])
  assert.equal(surfaces.scene.visible, false)
  for (const palette of themePalettes) {
    for (const name of ['--canvas', '--surface', '--surface-muted']) assert.match(palette.vars[name] ?? '', /^#[0-9a-f]{6}$/)
  }
})

test('minimalist library takes its colours from theme tokens and mounts zero WebGL/Live2D companion stages', async () => {
  const [library, selector, shell] = await Promise.all([
    readFile(libraryUrl, 'utf8'),
    readFile(themeSelectorUrl, 'utf8'),
    readAppShellSource()
  ])
  assert.match(library, /data-testid="project-library"/)
  assert.match(library, /data-testid="create-work-item"/)
  assert.match(library, /data-testid="library-continue-writing"/)
  assert.match(library, /:global\(:root\[data-backdrop="image"\]\) \.vsc-minimal-library/)
  assert.doesNotMatch(library, /StudioLibrary|LibraryVrmCharacter|Live2DCompanion|StudioCompanionDock|useCompanionRuntime/)
  assert.match(selector, /data-testid="theme-settings"/)
  assert.match(selector, /themeChoices/)
  assert.match(shell, /<ThemeSelector /)
})

test('writing workspace paints no fixed picture backdrop unless custom wallpaper is enabled', async () => {
  const paperWorkspace = await readFile(paperWorkspaceUrl, 'utf8')
  assert.doesNotMatch(paperWorkspace, /workroom-background/)
  assert.doesNotMatch(paperWorkspace, /studio-sky[^}]*url\(/)
})

test('library and assistant boundaries remain isolated', async () => {
  const [library, selector, shell] = await Promise.all([
    readFile(libraryUrl, 'utf8'),
    readFile(themeSelectorUrl, 'utf8'),
    readAppShellSource()
  ])
  assert.doesNotMatch(library, /library-(?:open-)?assistant|智能助笔|v-assist-field/)
  assert.doesNotMatch(selector, /v-assist-field="\{id:'LibraryAppearance/)
  assert.match(shell, /<GlobalAssistantHost[\s\S]*?v-if="desktop && current"/)
  assert.match(shell, /<GlobalAssistantHost[\s\S]*?:visible="assistantPresented"/)
  assert.match(shell, /v-if="current && assistantAvailable && assistantPresented"[\s\S]*?class="assistant-resizer"/)
})

test('palette variables scale cleanly with brightness adjustments', async () => {
  const palettes = await import('../../../src/renderer/app/composables/theme-palettes')
  const abyss = palettes.themePaletteById('abyss')
  assert.equal(abyss.vars['--home-surface'], '#131f2a')
  assert.equal(abyss.vars['--home-ink'], '#e8f0f7')
  assert.match(palettes.paletteVarsFor(abyss, { brightness: 6 })['--home-surface'] ?? '', /^#[0-9a-f]{6}$/)
})
