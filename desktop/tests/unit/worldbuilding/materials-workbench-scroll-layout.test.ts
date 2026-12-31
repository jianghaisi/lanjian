import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

test('desktop material workbenches keep the catalog and detail panes independently scrollable', async () => {
  const css = await readFile(new URL('../../../src/renderer/assets/materials-workbench.css', import.meta.url), 'utf8')

  // One desktop height chain bounds the shared workbench; each pane then owns
  // its own vertical reading position. This selector is shared by characters,
  // ideas, manual sources, and research sources.
  assert.match(css, /@container studio-materials \(min-width: 761px\)/)
  assert.match(css, /\.source-editor\.material-workbench\s*\{\s*height: 100%;\s*min-height: 0;\s*overflow: hidden;/)
  assert.match(css, /\.material-workbench > \.material-section\s*\{\s*flex: 1 1 auto;\s*min-height: 0;\s*overflow: hidden;/)
  assert.match(css, /\.material-workbench :is\(\.material-catalog, \.source-detail-editor, \.material-detail-empty\)\s*\{\s*min-height: 0;/)
  assert.match(css, /\.material-workbench \.material-catalog\s*\{\s*overflow: hidden;/)
  assert.match(css, /\.material-workbench \.source-detail-editor\s*\{\s*overflow-y: auto;\s*overscroll-behavior: contain;/)
  assert.match(css, /\.material-catalog \.material-source-list\s*\{\s*flex: 1 1 auto;\s*min-height: 0;\s*overflow-y: auto;/)
})

test('the character introduction remains an editable field instead of stretching to fill the detail pane', async () => {
  const source = await readFile(new URL('../../../src/renderer/features/worldbuilding/components/CharacterWorkbench.vue', import.meta.url), 'utf8')

  assert.match(source, /character-detail-editor \{ grid-template-rows: auto auto auto auto; align-content: start; \}/)
  assert.match(source, /character-detail-editor > label\.source-body textarea \{ height: 220px; min-height: 200px; resize: vertical; \}/)
})
