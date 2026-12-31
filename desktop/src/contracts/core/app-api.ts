import type { WritingAgentSkillId } from '../assistant/types'
import type {
  LanjianToolPendingConfirmation,
  WorkbenchUiToolRequestEnvelope,
  WorkbenchUiToolResponseEnvelope
} from '../mcp/tool-bus-contracts'

export type DesktopAppApi = {
  /** Explicit host capability; omitted by existing native clients. */
  platform?: 'desktop' | 'browser'
  hosted?: {
    readOnly?: boolean
    account: () => Promise<{ name: string; balance: number; reserved: number; admin: boolean }>
    logout: () => Promise<void>
    copyReference: () => Promise<string>
    /** Reading the public sample remains read-only even when this identity is signed in. */
    referenceSession?: () => Promise<{ authenticated: boolean }>
  }
  version: () => Promise<string>
  onWindowShown: (listener: () => void) => () => void
  /** Transient visual activity only; never pauses saves or background jobs. */
  onWindowActivity?: (listener: (active: boolean) => void) => () => void
  /** Present only on hosts whose tab row owns the native window controls. */
  windowControls?: {
    minimize: () => void
    toggleMaximize: () => void
    close: () => void
    onMaximized: (listener: (maximized: boolean) => void) => () => void
  }
  onBeforeClose: (listener: () => void) => () => void
  readyToClose: (success: boolean) => void
  showSelectionAiMenu: () => void
  onSelectionAiAction: (listener: (skill: WritingAgentSkillId) => void) => () => void
  toolBusEvents?: {
    onUiRequest: (listener: (envelope: WorkbenchUiToolRequestEnvelope) => void) => () => void
    respondUiRequest: (response: WorkbenchUiToolResponseEnvelope) => void
    onWorkspaceMutated: (listener: (info: { tool: string }) => void) => () => void
    onConfirmationsChanged: (listener: (items: LanjianToolPendingConfirmation[]) => void) => () => void
  }
}
