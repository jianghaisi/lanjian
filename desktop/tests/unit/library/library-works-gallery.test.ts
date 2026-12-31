import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'

const galleryUrl = new URL('../../../src/renderer/features/library/components/LibraryWorksGallery.vue', import.meta.url)
const libraryUrl = new URL('../../../src/renderer/features/library/components/ProjectLibrary.vue', import.meta.url)

test('all works gallery opens the latest chapter without an expandable directory', async () => {
  const source = await readFile(galleryUrl, 'utf8')
  assert.match(source, /lastEditedChapter/)
  assert.match(source, /emit\('open-chapter', project, chapter\.id\)/)
  assert.match(source, /全部作品/)
  assert.match(source, /最近编辑/)
  assert.doesNotMatch(source, /LibraryProjectTree|library-project-expand|archive-work-item|归档作品/)
})

test('gallery background sits below its toolbar and uses logical geometry', async () => {
  const source = await readFile(galleryUrl, 'utf8')
  const toolbar = source.indexOf('all-works-toolbar')
  const surface = source.indexOf('all-works-surface')
  const watermark = source.indexOf('works-watermark')
  const body = source.indexOf('all-works-body')
  assert.ok(toolbar >= 0 && body > toolbar && watermark > body && surface > watermark)
  assert.match(source, /inset-inline-end/)
  assert.match(source, /inset-block-end/)
  assert.match(source, /inline-size/)
  assert.match(source, /block-size/)
})

test('project library ships the minimalist single-column shelf without retired archive or companion clutter', async () => {
  const [source, gallery] = await Promise.all([readFile(libraryUrl, 'utf8'), readFile(galleryUrl, 'utf8')])
  assert.match(source, /data-testid="project-library"/)
  assert.match(source, /class="vsc-book-row-open work-item-open"/)
  assert.doesNotMatch(source, /<StudioLibrary|LibraryArchiveHero|library-overview-panel|allWorksExpanded/)
  assert.match(gallery, /data-testid="library-all-works-back"/)
  assert.match(gallery, /emit\('back'\)/)
  assert.doesNotMatch(source, /companionReducedMotion|useCompanionRuntime/)
  assert.doesNotMatch(source, /useLibraryShelf|archivedCount|已归档/)
})

test('list rows keep index, progress, latest chapter and action on one line', async () => {
  const source = await readFile(galleryUrl, 'utf8')
  assert.match(source, /cardHeight\.value = displayMode\.value === 'list' \? 84 : 180/)
  assert.match(source, /\.is-paged \.display-list \.work-card-copy\{display:grid;grid-template-columns:auto minmax\(0,1\.6fr\)/)
  assert.match(source, /\.is-paged \.display-list \.work-card-index\{display:block/)
  assert.match(source, /\.is-paged \.display-list \.work-card-meta\{grid-column:3/)
  assert.match(source, /\.is-paged \.display-list \.work-card-chapter\{grid-column:4/)
  assert.match(source, /\.is-paged \.display-list \.work-card-action\{grid-column:5/)
  // The list keeps both tags instead of dropping the second one.
  assert.match(source, /\.is-paged \.display-list \.work-card-tags i\+i\{display:inline-flex\}/)
})
