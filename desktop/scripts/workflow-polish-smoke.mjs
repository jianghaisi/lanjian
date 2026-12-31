import assert from 'node:assert/strict'
import { mkdtemp, mkdir, realpath, writeFile, readFile, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { resolve, join } from 'node:path'
import { _electron } from 'playwright'

const root = await realpath(await mkdtemp(join(tmpdir(), 'lanjian-workflow-polish-')))
const output = resolve(process.env.WORKFLOW_POLISH_OUTPUT || '../.trellis/tasks/09-21-v3-cinematic-boot-archive/research/10-01-workflow-polish-native')
await mkdir(output, { recursive: true })
const env = { ...process.env, LANJIAN_USER_DATA_PATH: join(root, 'profile'), LANJIAN_GLOBAL_MODEL_DATA_PATH: join(root, 'models') }
delete env.ELECTRON_RUN_AS_NODE; delete env.ELECTRON_RENDERER_URL
const app = await _electron.launch({ args: [resolve('out/main/index.js')], env })
const page = await app.firstWindow(), owner = await app.browserWindow(page)
page.setDefaultTimeout(20000)
const checks = [], errors = [], samples = {}
page.on('pageerror', e => errors.push(e.message))
async function capture(name) {
  await page.screenshot({ animations: 'allow' })
  const png = await owner.evaluate(async win => (await win.webContents.capturePage()).toPNG().toString('base64'))
  await writeFile(join(output, name + '.png'), Buffer.from(png, 'base64'))
}
try {
  await owner.evaluate(win => { win.setContentSize(1440, 900); win.show(); win.focus() })
  await page.waitForFunction(() => !!window.novelDesktop)
  await page.evaluate(async () => {
    await window.companionSettings.update({ voice: { mute: true, textModel: false, preload: false } })
    await window.novelDesktop.companionVoice.configure({ textModel: false, speechModel: false, preload: false, voice: 'ningguang' })
    localStorage.setItem('lanjian-loading-v1', JSON.stringify({ theme: 'impact', bootStyle: 'brief', bootPalette: 'dark' }))
    localStorage.setItem('lanjian-theme', 'moye')
  })
  const book = await page.evaluate(async root => {
    const { project } = await window.novelDesktop.projects.create({ parentPath: root, name: '流程布局验证', title: '流程布局验证' })
    const chapter = await window.novelDesktop.chapters.create()
    await window.novelDesktop.chapters.update(chapter.id, { title: '第一章', content: '分步导航不应修改这份正文。', expectedRevision: chapter.revision })
    return project
  }, root)
  const bodies = []
  for (const name of await readdir(join(book.path, '正文'))) if (name.endsWith('.md')) {
    const path = join(book.path, '正文', name); bodies.push({ path, bytes: await readFile(path) })
  }
  await page.reload(); await page.getByTestId('app-boot-enter').click(); await page.getByTestId('app-boot').waitFor({ state: 'hidden' })
  await page.getByRole('button', { name: '设置', exact: true }).click()
  const settings = page.locator('.library-preferences-dialog')
  await settings.getByTestId('theme-moye').waitFor({ state: 'attached' })
  await settings.evaluate(e => { window.retainedTheme = e.querySelector('[data-testid="theme-moye"]') })
  await page.getByTestId('library-settings-opening').click()
  assert.equal(await settings.locator('.loader-preferences').isVisible(), true)
  assert.equal(await settings.locator('.theme-settings').isVisible(), false)
  await page.getByTestId('library-settings-sound').click()
  assert.equal(await settings.locator('.companion-voice-settings').isVisible(), true)
  await page.getByTestId('library-settings-appearance').click()
  assert.equal(await settings.evaluate(e => window.retainedTheme === e.querySelector('[data-testid="theme-moye"]')), true)
  await capture('01-library-categories')
  await page.getByTestId('library-global-models').click()
  await page.locator('.global-models-dialog[open]').waitFor()
  await page.getByTestId('library-models-return').click()
  assert.equal(await settings.evaluate(e => e.open), true)
  await settings.getByRole('button', { name: '关闭外观设置', exact: true }).click()
  checks.push('library-categories-retain-controls-and-global-model-return')

  await page.getByTestId('library-all-works').click()
  await page.locator('.work-item-open').filter({ hasText: book.title }).click()
  await page.getByTestId('manuscript-input').waitFor(); await page.getByTestId('workspace-loading').waitFor({ state: 'hidden' })

  await page.locator('[data-nav-parent="settings"]').click()
  await page.getByTestId('settings-category-data').click()
  await page.getByTestId('settings-nav-project').click()
  await page.getByTestId('workspace-backup-section').waitFor()
  assert.equal(await page.getByTestId('sqlite-shadow-section').isVisible(), false)
  await page.getByTestId('data-page-storage').click()
  assert.equal(await page.getByTestId('sqlite-shadow-section').isVisible(), true)
  assert.equal(await page.getByTestId('workspace-backup-section').isVisible(), false)
  await page.getByTestId('data-page-diagnostics').click()
  assert.equal(await page.getByText('一致性能力校验', { exact: true }).isVisible(), true)
  await page.getByTestId('data-page-backup').click()
  assert.equal(await page.getByTestId('workspace-backup-section').isVisible(), true)
  await capture('04-data-subpages')
  checks.push('data-subpages-isolate-backup-storage-diagnostics-with-existing-actions')

  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.getByTestId('open-quick-chapter').click()
  const quick = page.getByTestId('quick-chapter-open')
  await quick.evaluate(async e => { await Promise.allSettled(e.getAnimations().map(a => a.finished)) })
  await quick.evaluate(e => {
    e.close(); e.showModal()
    e.querySelector('input').focus()
  })
  await page.waitForTimeout(250)
  assert.equal(await quick.evaluate(e => e.open && e.contains(document.activeElement)), true)
  await page.keyboard.press('Escape')
  await quick.waitFor({ state: 'hidden' })
  checks.push('native-quick-open-close-event-cannot-steal-reopened-focus')
  for (const body of bodies) assert.deepEqual(await readFile(body.path), body.bytes)
  assert.equal((await page.evaluate(() => window.novelDesktop.projects.list())).projects.length, 1)
  assert.deepEqual(errors, [])
  checks.push('no-creation-adoption-or-model-call-and-byte-identical-manuscript')
  await writeFile(join(output, 'verification.json'), JSON.stringify({ checks, samples, errors, root }, null, 2))
  console.log(JSON.stringify({ checks, samples, errors, output }))
} catch (error) {
  await capture('failure').catch(() => {})
  await writeFile(join(output, 'failure.json'), JSON.stringify({ error: String(error.stack || error), checks, samples, errors, root }, null, 2))
  console.error(error); process.exitCode = 1
} finally { await app.close() }
