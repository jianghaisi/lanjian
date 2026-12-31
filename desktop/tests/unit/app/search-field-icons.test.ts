import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const searchSelectors = [
  'map-search', 'planning-search', 'material-search', 'chapter-tree-search',
  'chapter-explorer-search', 'atlas-search', 'inspiration-search', 'store-search',
  'model-catalog-search', 'settings-search', 'assistant-history-search',
  'assistant-conversation-search', 'reference-search', 'materials-search', 'search-input'
]

test('every search field keeps its leading magnifier icon, even in narrow panels', async () => {
  const base = new URL('../../../src/renderer/assets/', import.meta.url)
  const searchFields = await readFile(new URL('search-fields.css', base), 'utf8')
  const workspaceDesign = await readFile(new URL('workspace-design.css', base), 'utf8')

  // The shared contract gives each wrapper a flex child icon at the leading edge.
  for (const selector of searchSelectors) assert.match(searchFields, new RegExp(`\\.${selector}(,|\\n)`))
  assert.match(searchFields, /\) > svg \{\s*flex: none;\s*width: 15px;\s*height: 15px;/)

  // No rule may delete the icon: narrow panels shrink it instead, so the left
  // edge of every search field still reads as search.
  for (const source of [searchFields, workspaceDesign]) {
    assert.doesNotMatch(source, /search[^{}]*>\s*svg\s*\{[^}]*display:\s*none/)
  }
  assert.match(searchFields, /\.planning-search > svg \{\s*width: 13px;\s*height: 13px;/)
  assert.match(searchFields, /\.material-search > svg \{\s*width: 13px;\s*height: 13px;/)
  assert.match(workspaceDesign, /\.chapter-explorer-search > svg \{ width: 13px; height: 13px; \}/)
})
