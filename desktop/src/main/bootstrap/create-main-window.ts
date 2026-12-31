import { app, BrowserWindow, dialog, ipcMain, Menu, shell } from 'electron'
import { join } from 'node:path'
import { isAllowedAppNavigation, isAllowedExternalUrl, isAllowedMicrophoneCapture } from './window-security'
import type { DesktopRuntime } from './create-desktop-runtime'
import { mainOutputDirectory } from '../platform/processes/main-output-directory'
import { createRendererLog } from '../platform/diagnostics/renderer-log'

export function createMainWindow(runtime: DesktopRuntime): void {
  const mainDirectory = mainOutputDirectory(__dirname)
  const { localModelRuntime, modelConnectionsRuntime } = runtime
  const isHeadlessAudit = process.env.LANJIAN_HEADLESS_AUDIT === '1'
  const window = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    show: false,
    autoHideMenuBar: true,
    ...(isHeadlessAudit ? { x: -24000, y: -24000, skipTaskbar: true, focusable: false } : {}),
    ...(process.platform === 'win32' ? { frame: false } : {}),
    webPreferences: {
      preload: join(mainDirectory, '../preload/index.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      ...(isHeadlessAudit ? { backgroundThrottling: false } : {})
    }
  })
  const ownsWindowControl = (event: Electron.IpcMainEvent) => process.platform === 'win32' && !window.isDestroyed()
    && event.sender === window.webContents && event.senderFrame === window.webContents.mainFrame
  const notifyWindowState = () => {
    if (!window.isDestroyed() && !window.webContents.isDestroyed()) window.webContents.send('app:window-maximized', window.isMaximized())
  }
  const windowControl = (event: Electron.IpcMainEvent, command: unknown): void => {
    if (!ownsWindowControl(event)) return
    if (command === 'minimize') window.minimize()
    else if (command === 'toggle-maximize') { if (window.isMaximized()) window.unmaximize(); else window.maximize() }
    else if (command === 'close') window.close()
  }
  const requestWindowState = (event: Electron.IpcMainEvent): void => { if (ownsWindowControl(event)) notifyWindowState() }
  ipcMain.on('app:window-control', windowControl)
  ipcMain.on('app:window-state-request', requestWindowState)
  window.on('maximize', notifyWindowState)
  window.on('unmaximize', notifyWindowState)
  let closeAllowed = false
  localModelRuntime?.attach(window)
  modelConnectionsRuntime?.attach(window)
  runtime.voiceService?.attachWindow(window)
  window.webContents.on('did-start-navigation', (_event, _url, _inPlace, isMainFrame) => {
    if (isMainFrame) runtime.writingAgentPreviews.cancel()
  })
  window.webContents.once('destroyed', () => runtime.writingAgentPreviews.cancel())
  let closeRequested = false, quitRequested = false
  const showSelectionAiMenu = (event: Electron.IpcMainEvent): void => {
    if (event.sender !== window.webContents || window.isDestroyed()) return
    if (process.env.LANJIAN_SMOKE === '1') {
      window.webContents.send('app:selection-ai-action', 'rewrite')
      return
    }
    const selectSkill = (skill: 'rewrite' | 'expand' | 'compress' | 'custom' | 'polish') => () => {
      if (!window.webContents.isDestroyed()) window.webContents.send('app:selection-ai-action', skill)
    }
    Menu.buildFromTemplate([
      { label: '用智能助笔改写', click: selectSkill('rewrite') },
      { label: '用智能助笔扩写', click: selectSkill('expand') },
      { label: '用智能助笔压缩', click: selectSkill('compress') },
      { label: '自定义处理选区', click: selectSkill('custom') },
      { label: '润色选区', click: selectSkill('polish') },
      { type: 'separator' },
      { label: '剪切', role: 'cut' },
      { label: '复制', role: 'copy' },
      { label: '粘贴', role: 'paste' },
      { label: '全选', role: 'selectAll' }
    ]).popup({ window })
  }
  const closeReady = (event: Electron.IpcMainEvent, success: boolean): void => {
    if (event.sender !== window.webContents) return
    closeRequested = false
    if (!success) {
      quitRequested = false
      if (!window.isDestroyed() && !isHeadlessAudit) window.show()
      return
    }
    closeAllowed = true
    if (!window.isDestroyed()) window.close()
  }
  ipcMain.on('app:close-ready', closeReady)
  ipcMain.on('app:show-selection-ai-menu', showSelectionAiMenu)
  const beforeQuit = (event: Electron.Event): void => {
    if (event.defaultPrevented || window.isDestroyed()) return
    // Let the existing save/unsaved-draft guards decide first. Electron must
    // not close the pet independently and persist that as a user opt-out.
    event.preventDefault()
    quitRequested = true
    window.close()
  }
  app.on('before-quit', beforeQuit)
  window.webContents.on('will-prevent-unload', () => { quitRequested = false })
  window.on('close', (event) => {
    if (isHeadlessAudit) return
    // A renderer beforeunload guard may still keep this window alive. Consume
    // the permit now so any later close must run fresh save/draft checks.
    if (closeAllowed) { closeAllowed = false; return }
    event.preventDefault()
    if (closeRequested || window.webContents.isDestroyed()) return
    closeRequested = true
    window.webContents.send('app:before-close')
  })
  window.on('closed', () => {
    ipcMain.removeListener('app:window-control', windowControl)
    ipcMain.removeListener('app:window-state-request', requestWindowState)
    app.removeListener('before-quit', beforeQuit)
    ipcMain.removeListener('app:close-ready', closeReady)
    ipcMain.removeListener('app:show-selection-ai-menu', showSelectionAiMenu)
    if (quitRequested) app.quit()
  })
  window.webContents.on('preload-error', () => {
    console.error('[desktop] preload failed')
  })
  // Renderer console output never reached a file before: a thrown component or a failed boot left
  // nothing behind once the window closed. Errors are mirrored into the user data log so a crash
  // report has something to look at.
  const rendererLog = createRendererLog(join(app.getPath('userData'), 'logs'))
  window.webContents.on('console-message', (event) => {
    if (event.level !== 'error') return
    rendererLog.write(`[${new Date().toISOString()}] error ${event.message}`)
  })


  // A dead or frozen renderer must never leave the author staring at a blank window: reload once on
  // its own, then say plainly what happened. Prose that was not saved yet only lived in the
  // renderer's memory, so the message points at the recovery records instead of pretending.
  let rendererRecoveries = 0
  let unresponsivePromptOpen = false
  const recoverRenderer = (reason: string): void => {
    if (window.isDestroyed() || window.webContents.isDestroyed()) return
    rendererRecoveries += 1
    console.error(`[desktop] renderer gone: ${reason}`)
    rendererLog.write(`[${new Date().toISOString()}] render-process-gone ${reason}`)
    if (rendererRecoveries === 1) {
      window.webContents.reload()
      return
    }
    dialog.showErrorBox(
      '岚笺的界面意外停止了',
      `原因：${reason}\n\n岚笺已经自动重载过一次，这次不再重试。请重新启动岚笺，并在「恢复」里检查最近的草稿。`
    )
  }
  window.webContents.on('render-process-gone', (_event, details) => {
    // A clean exit is the normal teardown on quit, not a crash worth recovering from.
    if (details.reason === 'clean-exit') return
    recoverRenderer(`${details.reason}（退出码 ${details.exitCode}）`)
  })
  window.on('unresponsive', () => {
    if (unresponsivePromptOpen || window.isDestroyed()) return
    unresponsivePromptOpen = true
    console.error('[desktop] renderer unresponsive')
    rendererLog.write(`[${new Date().toISOString()}] renderer-unresponsive`)
    void dialog
      .showMessageBox(window, {
        type: 'warning',
        title: '岚笺没有响应',
        message: '界面暂时没有响应，可能是正在保存或处理很长的章节。',
        detail: '可以继续等待；重新载入会丢掉界面上尚未保存的改动。',
        buttons: ['继续等待', '重新载入'],
        defaultId: 0,
        cancelId: 0,
        noLink: true
      })
      .then(({ response }) => {
        if (response !== 1 || window.isDestroyed() || window.webContents.isDestroyed()) return
        rendererRecoveries = 0
        window.webContents.reload()
      })
      .catch(() => undefined)
      .finally(() => {
        unresponsivePromptOpen = false
      })
  })
  window.on('responsive', () => {
    unresponsivePromptOpen = false
  })
  if (__LANJIAN_DEV_SCENARIOS__ && !app.isPackaged) {
    window.webContents.once('did-finish-load', () => {
      void import('../../../tests/smoke/desktop-scenario-driver')
        .then(({ runDesktopScenarios }) => {
          runDesktopScenarios(window, runtime)
        })
        .catch(() => {
          console.error('[desktop] development scenario driver failed to load')
          app.exit(1)
        })
    })
  }
  // A page reload resets preload state, not the already shown BrowserWindow.
  // Replay actual visibility for that document; hidden windows must still wait.
  const notifyWindowShown = (): void => {
    if (!window.isDestroyed() && (window.isVisible() || isHeadlessAudit) && !window.webContents.isDestroyed()) {
      window.webContents.send('app:window-shown')
    }
  }
  window.on('show', notifyWindowShown)
  const notifyWindowActivity = () => {
    if (!window.isDestroyed() && !window.webContents.isDestroyed())
      window.webContents.send('app:window-activity', window.isVisible() && !window.isMinimized() && window.isFocused())
  }
  window.on('show', notifyWindowActivity)
  window.on('hide', notifyWindowActivity)
  window.on('focus', notifyWindowActivity)
  window.on('blur', notifyWindowActivity)
  window.on('minimize', notifyWindowActivity)
  window.on('restore', notifyWindowActivity)
  window.webContents.on('did-finish-load', notifyWindowActivity)
  window.on('restore', notifyWindowShown)
  window.webContents.on('did-finish-load', notifyWindowShown)
  window.once('ready-to-show', () => {
    if (isHeadlessAudit) {
      window.showInactive()
      notifyWindowShown()
    } else {
      window.show()
    }
  })
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (isAllowedExternalUrl(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  const captureAllowed = (contents: Electron.WebContents | null, permission: string, details: { isMainFrame?: boolean; requestingUrl?: string }, types: string[]) =>
    isAllowedMicrophoneCapture({ ownWindow: contents === window.webContents, permission, mainFrame: details.isMainFrame === true,
      currentUrl: window.webContents.getURL(), requestingUrl: details.requestingUrl, mediaTypes: types,
      visible: window.isVisible(), focused: window.isFocused(), armed: Boolean(runtime.voiceService?.isMicArmed()) })
  window.webContents.session.setPermissionRequestHandler((contents, permission, callback, details) => callback(
    captureAllowed(contents, permission, details, 'mediaTypes' in details ? details.mediaTypes ?? [] : [])
  ))
  window.webContents.session.setPermissionCheckHandler((contents, permission, _origin, details) =>
    captureAllowed(contents, permission, details, [details.mediaType ?? ''])
  )
  const guardNavigation = (event: Electron.Event, url: string): void => {
    if (!isAllowedAppNavigation(window.webContents.getURL(), url)) event.preventDefault()
  }
  window.webContents.on('will-navigate', guardNavigation)
  window.webContents.on('will-redirect', guardNavigation)
  if (!app.isPackaged && process.env.ELECTRON_RENDERER_URL) {
    const rendererUrl = new URL(process.env.ELECTRON_RENDERER_URL)
    if (process.env.LANJIAN_SMOKE === '1') rendererUrl.searchParams.set('smoke', '1')
    if (process.env.LANJIAN_SMOKE_BOOT_VISIBILITY_ONLY === '1') rendererUrl.searchParams.set('boot', '1')
    void window.loadURL(rendererUrl.toString())
  } else
    void window.loadFile(
      join(mainDirectory, '../renderer/index.html'),
      process.env.LANJIAN_SMOKE === '1'
        ? { query: { smoke: '1', ...(process.env.LANJIAN_SMOKE_BOOT_VISIBILITY_ONLY === '1' ? { boot: '1' } : {}) } }
        : undefined
    )
}
