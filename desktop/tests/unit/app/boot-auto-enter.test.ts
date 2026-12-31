import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const renderer = (path: string) => readFileSync(new URL(`../../../src/renderer/${path}`, import.meta.url), 'utf8')

test('normal startup skips full-screen boot splash animations immediately', () => {
  const controller = renderer('app/use-workspace-controller.js')
  assert.match(controller, /const opening = ref\(appSearchParams\.get\('boot'\) === '1'\)/)
  const shell = renderer('app/AppShell.vue')
  assert.doesNotMatch(shell, /<AppBootScreen\b|<WorkspaceLoadingScreen\b/)
})

test('minimalist project library never flashes empty state before project list settles', () => {
  const library = renderer('features/library/components/ProjectLibrary.vue')
  assert.match(library, /const settled = computed\(\(\) => Boolean\(props\.loaded\) && !props\.loading\)/)
  assert.match(library, /v-if="!loaded && !loadError"[^>]*role="status"/)
  assert.match(library, /v-else-if="settled" class="vsc-library-empty"/)
})
