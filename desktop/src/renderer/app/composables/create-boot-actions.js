import { nextTick } from 'vue'

/** A stuck or very slow project read must not hold the opening; this bounds the wait. */
export const BOOT_LIBRARY_READ_LIMIT_MS = 8000
/** The first library frame is drawn in the studio faces; a slow disk may not finish them. */
export const BOOT_FONT_WAIT_LIMIT_MS = 4000
/** These are the faces the "我的作品" cards and captions are set in. */
export const BOOT_FONT_SPECS = ['700 24px "Lanjian Studio Serif"', '400 14px "Lanjian Studio Sans"']
const BOOT_FONT_SAMPLE = '我的作品 · 岚笺'
const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms))
const describeBootError = error => {
  if (error && typeof error === 'object') {
    const details = error.details && typeof error.details === 'object' ? error.details : undefined
    const fields = [error.code, error.message, details?.channel, details?.reason]
      .filter(value => typeof value === 'string' && value.trim())
    if (fields.length) return fields.join(' | ').slice(0, 2000)
  }
  return error instanceof Error ? error.stack || error.message : String(error)
}

/**
 * The opening is the only moment with time to spare, so the critical faces are
 * requested here. Without this the cards re-flow once the faces arrive, which is
 * visible exactly at the hand-over from the opening to the library.
 */
export async function settleBootFonts({ limit = BOOT_FONT_WAIT_LIMIT_MS } = {}) {
  const fonts = typeof document === 'undefined' ? undefined : document.fonts
  if (!fonts?.load) return 'skipped'
  const loading = (async () => {
    // A face that cannot be fetched is not a failure of the opening: the library
    // simply falls back to its system stack, so every rejection is swallowed here.
    try { await Promise.allSettled(BOOT_FONT_SPECS.map(spec => fonts.load(spec, BOOT_FONT_SAMPLE))) } catch { return }
    try { await fonts.ready } catch { /* the remaining faces keep loading in the background */ }
  })()
  return Promise.race([loading.then(() => 'done'), delay(limit).then(() => 'timeout')])
}

/** Visible pages receive two layout frames; hidden native windows may suspend rAF. */
export const BOOT_PAINT_WAIT_LIMIT_MS = 250
export function afterBootPaint() {
  if (typeof requestAnimationFrame !== 'function' || (typeof document !== 'undefined' && document.hidden)) return Promise.resolve()
  return new Promise(resolve => {
    let settled = false
    const finish = () => { if (settled) return; settled = true; clearTimeout(timer); resolve() }
    const timer = setTimeout(finish, BOOT_PAINT_WAIT_LIMIT_MS)
    try { requestAnimationFrame(() => requestAnimationFrame(finish)) } catch { finish() }
  })
}

// Explicit live ports preserve the existing book/request scope and draft ownership.
export function createAppBootActions(ports) {
  function dismissOpening() {
    const wasVisible = ports.opening.value
    const wasPreview = ports.bootPreview.value
    const shouldReconcileLibrary = wasVisible && !wasPreview && ports.projectsLoaded.value
    ports.opening.value = false
    ports.bootPreview.value = false
    // Entering before the list finished must not leave the library on its loading line.
    if (!ports.projectsLoaded.value) ports.loading.value = false
    if (wasVisible && !wasPreview && ports.desktop?.app.platform === 'browser') {
      const requested = new URLSearchParams(location.search).get('book')
      if (requested) {
        const project = ports.projects.value.find(item => item.id === requested)
        const destination = new URL(location.href)
        destination.searchParams.delete('book')
        history.replaceState(null, '', destination.pathname + destination.search + destination.hash)
        if (project) void nextTick(() => ports.openProject(project))
        else ports.notice('未找到这部作品，请从当前账户的书库选择。')
      }
    }
    if (shouldReconcileLibrary) void ports.refreshProjects().catch(() => undefined)
    if (wasVisible)
      void nextTick(() => {
        const target = ports.openingReturnFocus?.isConnected
          ? ports.openingReturnFocus
          : document.querySelector('[data-library-view="all"], .book-library:not(:disabled)')
        ports.openingReturnFocus = null
        if (!ports.opening.value && !ports.workspaceOpening.value) target?.focus({ preventScroll: true })
      })
  }

  function replayOpening() {
    ports.openingReturnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    ports.bootPreview.value = true
    ports.bootPhase.value = 'ready'
    ports.opening.value = true
  }

  async function initializeBoot() {
    ports.bootError.value = ''
    ports.bootPhase.value = 'projects'
    ports.loading.value = true
    let stage = 'projects'
    try {
      // The library read must never hold the opening forever: a stuck or very slow
      // main process lets the author in, and the read keeps going in the background.
      const reading = ports.refreshProjects()
      const settled = await Promise.race([
        reading.then(() => 'done'),
        delay(BOOT_LIBRARY_READ_LIMIT_MS).then(() => 'timeout')
      ])
      if (settled === 'timeout') {
        void reading.catch(() => undefined)
        ports.notice('作品清单读取较慢，已先进入作品库；读取完成后会自动更新。')
      }
      stage = 'editor'
      ports.bootPhase.value = 'editor'
      await nextTick()
      // The studio faces and the first library frame belong to the opening: waiting
      // here is what keeps the cards from re-flowing or appearing after entry.
      if (ports.desktop?.app.platform !== 'browser') await settleBootFonts()
      // Preferences were restored during setup; the next render makes them visible.
      stage = 'session'
      ports.bootPhase.value = 'session'
      await nextTick()
      await afterBootPaint()
      ports.bootPhase.value = 'ready'
    } catch (error) {
      const details = describeBootError(error)
      let isBrowser = false
      try { isBrowser = ports.desktop?.app.platform === 'browser' } catch { /* platform detection must not mask boot failures */ }
      console.error(`[boot] ${stage} stage failed`, error)
      if (stage === 'projects') {
        ports.bootError.value = isBrowser ? '账户书库未能读取，请重试。作品没有改动。' : '本地作品清单未能读取，请重试。原作品文件没有改动。'
      } else {
        ports.bootError.value = isBrowser ? '启动界面准备未完成，请重试。作品没有改动。' : '岚笺界面准备未完成，请重试。原作品文件没有改动。'
      }
      ports.notice(`${ports.bootError.value}${details ? `（${stage} 阶段）` : ''}`)
    } finally {
      ports.loading.value = false
      // Whatever happened above, the author must be able to enter the app: the opening ends here.
      ports.bootPhase.value = 'ready'
    }
  }

  function saveAppearancePreferences(showNotice = true) {
    localStorage.setItem('lanjian-explorer-width', String(ports.explorerWidth.value))
    localStorage.setItem('lanjian-assistant-width', String(ports.assistantWidth.value))
    localStorage.setItem('lanjian-interface-font-size', String(ports.interfaceFontSize.value))
    ports.saveEditorPreferences()
    if (showNotice) ports.notice('界面偏好已保存在本机')
  }

  function resetAppearancePreferences() {
    ports.explorerWidth.value = 280
    ports.assistantWidth.value = 400
    ports.interfaceFontSize.value = 13
    ports.resetEditorPreferences()
    saveAppearancePreferences()
  }

  return { dismissOpening, replayOpening, initializeBoot, saveAppearancePreferences, resetAppearancePreferences }
}
