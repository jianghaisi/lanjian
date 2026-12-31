import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { readAppShellSource } from '../../helpers/app-shell-source'

test('the planning directory lists generated volumes and opens them on click', async () => {
  const base = new URL('../../../src/renderer/', import.meta.url)
  const sidebar = await readFile(new URL('features/planning/components/PlanningSidebar.vue', base), 'utf8')
  const shell = await readAppShellSource()

  // The volume group must stay rendered: a commented-out section once hid every
  // generated volume name, leaving only the total outline in the directory.
  assert.match(sidebar, /<section v-if="!section \|\| section === 'volume'" class="planning-group">/)
  assert.doesNotMatch(sidebar, /<!--\s*<section v-if="!section \|\| section === 'volume'"/)
  assert.match(sidebar, /const visibleVolumes = computed\(\(\) => catalogVolumes\.value\.filter/)
  assert.match(sidebar, /:data-testid="`planning-volume-\$\{volume\.volume\}`"/)
  assert.match(sidebar, /@click="emit\('volume', volume\.volume\)"/)

  // Draft volume names show up before the author adopts them into formal volumes.
  assert.match(sidebar, /draftVolumes\?: Array<\{ order: number; title: string \}>/)
  assert.match(sidebar, /: \(props\.draftVolumes \|\| \[\]\)\.map\(volume => \(\{ volume: volume\.order, title: volume\.title \}\)\)/)
  assert.match(shell, /planningDraft\.value\?\.volumes/)
  assert.match(shell, /openExplorerVolumeOutline/)
})

test('the volume outline AI button sits in the rightmost toolbar container', async () => {
  const base = new URL('../../../src/renderer/', import.meta.url)
  const shell = await readAppShellSource()
  const annotated = await readFile(new URL('features/document-review/AnnotatedDocumentEditor.vue', base), 'utf8')
  const manuscript = await readFile(new URL('features/manuscript/components/ManuscriptEditor.vue', base), 'utf8')

  // The editor forwards an inline slot into the same group that holds the editing
  // tools; the trailing toolbar-actions container is rendered apart with a divider.
  // 最右侧是 writing-toolbar-actions：它带 margin-inline-start:auto 和头部分隔线；
  // 工具组在窗口模式下被改成靠左，所以按钮必须挂到末尾容器才真正贴右。
  assert.match(manuscript, /<div v-if="\$slots\['toolbar-actions'\] \|\| \$slots\['toolbar-actions-inline'\]" class="writing-toolbar-actions"><slot name="toolbar-actions-inline" \/><slot name="toolbar-actions" \/><\/div>/)
  assert.doesNotMatch(manuscript, /<slot name="toolbar-actions-inline" \/>\s*<\/div>/)
  assert.match(shell, /<template #toolbar-actions-inline><div v-if="!expansionOpen[^"]*"[^>]*class="outline-toolbar-actions"><UiButton class="ai-function-button"[^>]*data-testid="generate-selected-volumes"/)
  assert.match(shell, /data-testid="generate-current-volume-chapters"/)
})
