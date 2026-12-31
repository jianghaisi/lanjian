import type { DesktopApi } from '../contracts/index'
import type { WorkbenchRegistry } from './app/registry/workbench-registry'
import type { NotificationStore } from './ui/feedback/notification-store'

declare global {
  interface Window {
    novelDesktop?: DesktopApi
    lanjianWorkbench?: {
      registry: WorkbenchRegistry
      notifications: NotificationStore
    }
  }
}

export {}
