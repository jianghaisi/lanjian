import type { Ref } from 'vue'

type FoundationAutosaveOptions = {
  current: Ref<{ path: string } | null>
  active: Ref<string>
  foundation: Ref<Record<string, unknown>>
  realms: Ref<unknown[]>
  powerSystem: Ref<Record<string, unknown>>
  cheatSystem: Ref<Record<string, unknown>>
  systemTemplate: Ref<string>
  save: (type: string, payload: Record<string, any>, key: string) => Promise<void>
  notice: (message: string) => void
}

export type FoundationAutosaveState = 'idle' | 'pending' | 'saving' | 'saved' | 'error'

export function useFoundationAutosave(options: FoundationAutosaveOptions): {
  flush: (force?: boolean) => Promise<boolean>
  state: Ref<FoundationAutosaveState>
}
