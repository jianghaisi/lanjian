import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import test from 'node:test'

const read = path => readFileSync(resolve('src/renderer', path), 'utf8')
test('each outline editor uses its existing history button for the single formal history dialog', () => {
  // 大纲编辑器已从 AppShell 拆到 OutlineWorkspace；历史弹窗仍唯一挂在壳层。
  const shell =
    read('app/AppShell.vue') +
    read('app/components/WorkbenchEditorArea.vue') +
    read('features/planning/components/OutlineWorkspace.vue')
  const annotated = read('features/document-review/AnnotatedDocumentEditor.vue')
  const planned = read('features/planning/components/PlannedChapterEditor.vue')
  assert.equal((shell.match(/data-testid="open-outline-history"/g) || []).length, 0)
  assert.equal((shell.match(/<OutlineHistoryDialog\s/g) || []).length, 1)
  assert.equal((shell.match(/@history="openOutlineHistory"/g) || []).length, 4)
  assert.match(annotated, /externalHistory \? emit\('history'\) : historyOpen = true/)
  assert.match(annotated, /historyOpen && !externalHistory/)
  assert.match(planned, /:external-history="externalHistory" @history="emit\('history'\)"/)
})
