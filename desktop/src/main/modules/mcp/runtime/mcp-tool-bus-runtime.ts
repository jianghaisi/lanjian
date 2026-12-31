import { BrowserWindow, app } from 'electron'
import { randomUUID } from 'node:crypto'
import { dirname, join, resolve } from 'node:path'
import { decodeNoArgs } from '../../../../contracts/ipc'
import {
  decodeMcpConfigArgs,
  decodeToolBusConfirmTokenArgs,
  decodeToolBusInvokeArgs,
  type LanjianToolPendingConfirmation,
  type WorkbenchUiToolAction,
  type WorkbenchUiToolResponseEnvelope
} from '../../../../contracts/mcp/tool-bus-contracts'
import { AppError } from '../../../core/errors/app-error'
import { registerValidatedIpc, type IpcRegistrar } from '../../../platform/ipc/validated-ipc'
import { VirtualMarkdownTreeService } from '../application/virtual-markdown-tree'
import { LanjianToolBus, type LanjianToolBusPorts } from '../application/lanjian-tool-bus'
import { LoopbackMcpHttpServer } from '../adapters/loopback-mcp-http-server'

export type RegisterMcpAndToolBusDeps = Omit<
  LanjianToolBusPorts,
  'markdownTree' | 'executeUiAction' | 'notifyWorkspaceMutated' | 'notifyConfirmationsChanged'
> & {
  userDataDir: string
  mainDirectory: string
  ipcEvents: {
    on: (channel: string, listener: (_event: unknown, payload: unknown) => void) => void
  }
}

export function registerMcpAndToolBus(ipc: IpcRegistrar, deps: RegisterMcpAndToolBusDeps) {
  const pendingUiRequests = new Map<
    string,
    {
      resolve: (data: Record<string, unknown>) => void
      reject: (error: Error) => void
      timer: ReturnType<typeof setTimeout>
    }
  >()

  deps.ipcEvents.on('tool-bus:ui-response', (_event, raw) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return
    const envelope = raw as WorkbenchUiToolResponseEnvelope
    if (typeof envelope.requestId !== 'string') return
    const waiter = pendingUiRequests.get(envelope.requestId)
    if (!waiter) return
    pendingUiRequests.delete(envelope.requestId)
    clearTimeout(waiter.timer)
    if (envelope.ok) {
      waiter.resolve(envelope.data ?? {})
    } else {
      waiter.reject(new AppError('FEATURE_UNAVAILABLE', envelope.error || '工作台界面未能执行该操作。', { recoverable: true }))
    }
  })

  const primaryWindow = (): BrowserWindow | null => {
    const wins = BrowserWindow.getAllWindows().filter(w => !w.isDestroyed() && !w.webContents.isDestroyed())
    return wins[0] ?? null
  }

  const executeUiAction = (payload: WorkbenchUiToolAction): Promise<Record<string, unknown>> => {
    const win = primaryWindow()
    if (!win) {
      throw new AppError('FEATURE_UNAVAILABLE', '主工作台窗口尚未就绪，暂无法执行 UI 操控。', { recoverable: true })
    }
    const requestId = randomUUID()
    return new Promise<Record<string, unknown>>((resolveReq, rejectReq) => {
      const timer = setTimeout(() => {
        pendingUiRequests.delete(requestId)
        rejectReq(new AppError('FEATURE_UNAVAILABLE', '等待前端工作台响应超时，请稍后重试。', { recoverable: true }))
      }, 5_000)
      pendingUiRequests.set(requestId, { resolve: resolveReq, reject: rejectReq, timer })
      win.webContents.send('tool-bus:ui-request', { requestId, payload })
    })
  }

  const notifyWorkspaceMutated = (toolName: string): void => {
    for (const win of BrowserWindow.getAllWindows()) {
      if (!win.isDestroyed() && !win.webContents.isDestroyed()) {
        win.webContents.send('tool-bus:workspace-mutated', { tool: toolName })
      }
    }
  }

  const notifyConfirmationsChanged = (items: LanjianToolPendingConfirmation[]): void => {
    for (const win of BrowserWindow.getAllWindows()) {
      if (!win.isDestroyed() && !win.webContents.isDestroyed()) {
        win.webContents.send('tool-bus:confirmations-changed', items)
      }
    }
  }

  const markdownTree = new VirtualMarkdownTreeService({
    projects: deps.projects,
    workspace: deps.workspace,
    researchLibrary: deps.researchLibrary,
    documents: deps.documents,
    sqliteManuscripts: deps.sqliteManuscripts,
    outlinePlanning: deps.outlinePlanning,
    ...(deps.reconcileCharacterStates ? { reconcileCharacterStates: deps.reconcileCharacterStates } : {})
  })

  const toolBus = new LanjianToolBus({
    ...deps,
    markdownTree,
    executeUiAction,
    notifyWorkspaceMutated,
    notifyConfirmationsChanged
  })

  // Resolve desktop/scripts/lanjian-mcp-stdio.mjs path in dev & packaged builds
  const desktopRoot = resolve(dirname(deps.mainDirectory), '..')
  const stdioScriptPath = join(desktopRoot, 'scripts', 'lanjian-mcp-stdio.mjs')

  const mcpServer = new LoopbackMcpHttpServer(
    deps.userDataDir,
    stdioScriptPath,
    () => app.getVersion(),
    toolBus,
    markdownTree,
    deps.projects,
    deps.workspace
  )
  void mcpServer.initialize().catch(() => {})

  registerValidatedIpc(ipc, 'tool-bus:list', decodeNoArgs, () => toolBus.listDefinitions())
  registerValidatedIpc(ipc, 'tool-bus:invoke', decodeToolBusInvokeArgs, input => toolBus.invoke(input))
  registerValidatedIpc(ipc, 'tool-bus:confirm', decodeToolBusConfirmTokenArgs, token => toolBus.confirm(token))
  registerValidatedIpc(ipc, 'tool-bus:cancel-confirm', decodeToolBusConfirmTokenArgs, token =>
    toolBus.cancelConfirmation(token)
  )
  registerValidatedIpc(ipc, 'tool-bus:pending', decodeNoArgs, () => toolBus.listPendingConfirmations())

  registerValidatedIpc(ipc, 'mcp:status', decodeNoArgs, () => mcpServer.status())
  registerValidatedIpc(ipc, 'mcp:update-config', decodeMcpConfigArgs, input => mcpServer.updateConfig(input))
  registerValidatedIpc(ipc, 'mcp:rotate-token', decodeNoArgs, () => mcpServer.rotateToken())

  return {
    markdownTree,
    toolBus,
    mcpServer,
    shutdown: () => mcpServer.shutdown()
  }
}
