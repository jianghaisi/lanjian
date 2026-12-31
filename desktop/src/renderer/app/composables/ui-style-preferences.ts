import { inject, provide, readonly, ref, type InjectionKey } from 'vue'

/**
 * The floating studio is the only interface: the classic layout was retired, so the style is a
 * constant. Call sites keep their `choice.value === 'spatial'` guard, the CSS keeps keying off
 * `data-ui-style`, and no preference, storage entry or selector remains.
 */
export type UiStyle = 'spatial'
export const uiStyleStorageKey = 'lanjian-ui-style'

export function provideUiStyle() {
  document.documentElement.dataset.uiStyle = 'spatial'
  // Clear the retired preference so an old "classic" value cannot linger on this machine.
  try { localStorage.removeItem(uiStyleStorageKey) } catch { /* A blocked storage just leaves the key behind. */ }
  const state = { choice: readonly(ref<UiStyle>('spatial')), error: readonly(ref('')) }
  provide(uiStyleKey, state)
  return state
}

const uiStyleKey: InjectionKey<ReturnType<typeof provideUiStyle>> = Symbol('ui-style')
export function useUiStyle() { return inject(uiStyleKey) }
