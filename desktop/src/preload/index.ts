import { contextBridge, ipcRenderer } from 'electron'
import { createDesktopApi } from '../contracts/core/create-desktop-api'
import { unwrapValidatedIpcResponse } from '../contracts/core/ipc-response'

const invokeValidated = async <T>(channel: string, ...args: unknown[]): Promise<T> => {
  const response: unknown = await ipcRenderer.invoke(channel, ...args)
  // Reject with a plain structured-cloneable DTO. Electron strips custom
  // properties from Error objects crossing contextBridge, including the
  // conflict code and safe recovery details needed by the renderer.
  return unwrapValidatedIpcResponse<T>(channel, response)
}

let windowShown = false
const windowShownListeners = new Set<() => void>()
ipcRenderer.on('app:window-shown', () => {
  windowShown = true
  for (const listener of windowShownListeners) listener()
})

const desktopApi = createDesktopApi(invokeValidated, {
  app: {
    version: () => invokeValidated('app:version'),
    onWindowShown: (listener) => {
      windowShownListeners.add(listener)
      if (windowShown) queueMicrotask(listener)
      return () => windowShownListeners.delete(listener)
    },
    onBeforeClose: (listener) => {
      const callback = () => listener()
      ipcRenderer.on('app:before-close', callback)
      return () => ipcRenderer.removeListener('app:before-close', callback)
    },
    onWindowActivity: (listener) => {
      const callback = (_event: Electron.IpcRendererEvent, active: unknown) => {
        if (typeof active === 'boolean') listener(active)
      }
      ipcRenderer.on('app:window-activity', callback)
      return () => ipcRenderer.removeListener('app:window-activity', callback)
    },
    ...(process.platform === 'win32' ? { windowControls: {
      minimize: () => ipcRenderer.send('app:window-control', 'minimize'),
      toggleMaximize: () => ipcRenderer.send('app:window-control', 'toggle-maximize'),
      close: () => ipcRenderer.send('app:window-control', 'close'),
      onMaximized: (listener: (maximized: boolean) => void) => {
        const callback = (_event: Electron.IpcRendererEvent, maximized: unknown) => {
          if (typeof maximized === 'boolean') listener(maximized)
        }
        ipcRenderer.on('app:window-maximized', callback)
        ipcRenderer.send('app:window-state-request')
        return () => ipcRenderer.removeListener('app:window-maximized', callback)
      }
    } } : {}),
    readyToClose: (success) => ipcRenderer.send('app:close-ready', success),
    showSelectionAiMenu: () => ipcRenderer.send('app:show-selection-ai-menu'),
    onSelectionAiAction: (listener) => {
      const allowed = new Set(['rewrite', 'expand', 'compress', 'custom', 'polish'])
      const callback = (_event: Electron.IpcRendererEvent, skill: unknown) => {
        if (typeof skill === 'string' && allowed.has(skill)) listener(skill as 'rewrite' | 'expand' | 'compress' | 'custom' | 'polish')
      }
      ipcRenderer.on('app:selection-ai-action', callback)
      return () => ipcRenderer.removeListener('app:selection-ai-action', callback)
    },
    toolBusEvents: {
      onUiRequest: (listener) => {
        const callback = (_event: Electron.IpcRendererEvent, envelope: unknown) => {
          if (envelope && typeof envelope === 'object' && !Array.isArray(envelope)) {
            listener(envelope as import('../contracts/mcp/tool-bus-contracts').WorkbenchUiToolRequestEnvelope)
          }
        }
        ipcRenderer.on('tool-bus:ui-request', callback)
        return () => ipcRenderer.removeListener('tool-bus:ui-request', callback)
      },
      respondUiRequest: (response) => {
        ipcRenderer.send('tool-bus:ui-response', JSON.parse(JSON.stringify(response)))
      },
      onWorkspaceMutated: (listener) => {
        const callback = (_event: Electron.IpcRendererEvent, info: unknown) => {
          if (info && typeof info === 'object' && typeof (info as { tool?: unknown }).tool === 'string') {
            listener({ tool: String((info as { tool: string }).tool) })
          }
        }
        ipcRenderer.on('tool-bus:workspace-mutated', callback)
        return () => ipcRenderer.removeListener('tool-bus:workspace-mutated', callback)
      },
      onConfirmationsChanged: (listener) => {
        const callback = (_event: Electron.IpcRendererEvent, items: unknown) => {
          if (Array.isArray(items)) {
            listener(items as import('../contracts/mcp/tool-bus-contracts').LanjianToolPendingConfirmation[])
          }
        }
        ipcRenderer.on('tool-bus:confirmations-changed', callback)
        return () => ipcRenderer.removeListener('tool-bus:confirmations-changed', callback)
      }
    }
  }
})

contextBridge.exposeInMainWorld('novelDesktop', desktopApi)
