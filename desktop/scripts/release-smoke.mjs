import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile, realpath } from 'node:fs/promises'
import { resolve, join, isAbsolute } from 'node:path'
import { _electron } from 'playwright'

// Usage: node scripts/release-smoke.mjs <installed.exe> <new isolated fixture directory>
const executablePath = resolve(process.argv[2] ?? '')
const expectedVersion = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8')).version
const root = resolve(process.argv[3] ?? '')
assert.ok(process.argv[2] && process.argv[3] && isAbsolute(executablePath), 'Executable and fresh fixture directory required')
await mkdir(root, { recursive: true })
await mkdir(join(root, 'books'), { recursive: true })
const marker = join(root, 'release-fixture.json')
let fixture
try {
  fixture = JSON.parse(await readFile(marker, 'utf8'))
  assert.equal(fixture.kind, 'lanjian-release-smoke')
} catch (error) {
  if (error.code !== 'ENOENT') throw error
}

const env = Object.fromEntries(
  Object.entries(process.env).filter(
    ([key]) => !key.startsWith('LANJIAN_') && !['ELECTRON_RUN_AS_NODE', 'ELECTRON_RENDERER_URL'].includes(key)
  )
)
Object.assign(env, {
  LANJIAN_HEADLESS_AUDIT: '1',
  LANJIAN_USER_DATA_PATH: join(root, 'profile'),
  LANJIAN_GLOBAL_MODEL_DATA_PATH: join(root, 'models')
})

const errors = []
const checks = []
const pids = []
let app
let page

async function launch() {
  app = await _electron.launch({ executablePath, args: ['--disable-gpu'], env, timeout: 60000 })
  pids.push(app.process().pid)
  page = await app.firstWindow()
  page.setDefaultTimeout(45000)
  await page.setViewportSize({ width: 1360, height: 860 })
  page.on('pageerror', error => errors.push(error.message))
  await page.waitForFunction(() => Boolean(window.novelDesktop?.projects))
  const actual = await app.evaluate(({ app, BrowserWindow }) => ({
    packaged: app.isPackaged,
    version: app.getVersion(),
    userData: app.getPath('userData'),
    prefs: BrowserWindow.getAllWindows().find(win => !win.isDestroyed())?.webContents.getLastWebPreferences()
  }))
  assert.equal(actual.packaged, true)
  assert.equal(actual.version, expectedVersion)
  assert.equal(await realpath(actual.userData), await realpath(env.LANJIAN_USER_DATA_PATH))
  assert.equal(actual.prefs.contextIsolation, true)
  assert.equal(actual.prefs.sandbox, true)
  assert.equal(actual.prefs.nodeIntegration, false)
  assert.equal(await page.evaluate(() => typeof window.require), 'undefined')
  checks.push('packaged-version-and-isolated-sandboxed-window')
}

async function close() {
  if (!app) return
  const closing = app.waitForEvent('close', { timeout: 45000 }).catch(() => {})
  try {
    const owner = await app.browserWindow(page)
    await owner.evaluate(window => window.close())
  } catch {
    // Fall back to app.close if already closing
  }
  await Promise.race([closing, new Promise(r => setTimeout(r, 3000))])
  await app.close().catch(() => {})
  app = null
}

async function openBook() {
  if ((await page.locator('[data-testid="novel-folder-explorer"]').count()) === 0) {
    await page.locator('.work-item-open').filter({ hasText: fixture.title }).first().click()
  }
  await page.waitForSelector('[data-testid="explorer-setting-profile"]', { state: 'visible', timeout: 30000 })
  const chNode = page.locator('.vsc-tree-file[title^="正文/"]').first()
  if (await chNode.count()) {
    await chNode.click()
  }
  await page.getByTestId('manuscript-input').waitFor({ state: 'visible', timeout: 30000 })
}

try {
  await launch()
  if (!fixture) {
    fixture = await page.evaluate(async parentPath => {
      const api = window.novelDesktop
      const { project } = await api.projects.create({
        parentPath,
        title: '岚笺安装包验证',
        genre: '悬疑',
        subgenre: '诡秘悬疑'
      })
      await api.projects.switch(project.path)
      const chapter = await api.chapters.create()
      await api.chapters.update(chapter.id, {
        title: '保存与恢复验证',
        content: '　　这是安装包隔离测试的数据。',
        expectedRevision: chapter.revision
      })
      return {
        kind: 'lanjian-release-smoke',
        title: project.title ?? project.name,
        project,
        chapterId: chapter.id,
        content: '　　这是安装包隔离测试的数据。'
      }
    }, join(root, 'books'))
    fixture.title = '岚笺安装包验证'
    await writeFile(marker, JSON.stringify(fixture, null, 2))
    await close()
    await launch()
  }
  await openBook()
  const current = await page.evaluate(id => window.novelDesktop.chapters.get(id), fixture.chapterId)
  assert.equal(current.content, fixture.content)

  if (!fixture.edited) {
    await page.locator('[data-testid="manuscript-input"] .cm-content, [data-testid="manuscript-input"]').last().click()
    await page.keyboard.press('Control+End')
    await page.keyboard.insertText('\n手工保存后应完整恢复。')
    await page.getByTestId('save-manuscript').dispatchEvent('click')
    fixture.content += '\n手工保存后应完整恢复。'
    const deadline = Date.now() + 15000
    while ((await page.evaluate(id => window.novelDesktop.chapters.get(id), fixture.chapterId)).content !== fixture.content) {
      if (Date.now() > deadline) throw new Error('Timed out waiting for authoritative chapter save')
      await new Promise(r => setTimeout(r, 150))
    }
    fixture.edited = true
    await writeFile(marker, JSON.stringify(fixture, null, 2))
    checks.push('no-key-manual-edit-and-authoritative-save')
    await close()
    await launch()
    await openBook()
  }

  assert.equal((await page.evaluate(id => window.novelDesktop.chapters.get(id), fixture.chapterId)).content, fixture.content)
  assert.ok(await page.getByTestId('manuscript-input').innerText().then(text => text.includes('手工保存后应完整恢复。')))
  checks.push('normal-restart-restores-saved-content')
  assert.equal(new Set(pids).size, pids.length)
  assert.deepEqual(errors, [])

  await page.screenshot({ path: join(root, 'installed-editor.png') })
  console.log(JSON.stringify({ checks, errors, pids }))
} catch (error) {
  if (page && !page.isClosed()) {
    await page.screenshot({ path: join(root, 'failure.png') }).catch(() => {})
    await writeFile(join(root, 'failure-dom.txt'), await page.locator('body').innerText().catch(() => ''))
  }
  throw error
} finally {
  await close()
  await writeFile(join(root, 'verification.json'), JSON.stringify({ executablePath, root, checks, errors, pids }, null, 2))
}
