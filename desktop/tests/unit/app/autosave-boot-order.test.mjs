import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import test from 'node:test'

test('autosave watchers are installed only after workspace refs and desktop API exist', () => {
  const source = readFileSync(resolve('src/renderer/app/use-workspace-controller.js'), 'utf8')
  const ready = source.indexOf('const desktop = window.novelDesktop')
  assert.ok(ready > source.indexOf('} = createPlanningState('))
  for (const watcher of ['const foundationAutosave = useFoundationAutosave(', 'const outlineAutosave = useOutlineAutosave(']) {
    assert.ok(source.indexOf(watcher) > ready, `${watcher} must not observe current before initialization`)
  }
})
