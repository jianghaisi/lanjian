import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { appearanceTuning } from './appearance-preferences'
import {
  applyThemePalette,
  darkThemePaletteId,
  defaultThemePaletteId,
  themePaletteById,
  themePalettes,
  type ThemePaletteId
} from './theme-palettes'

/** The theme choice is the colour choice: every palette paints the whole application. */
export type ThemeChoice = 'system' | ThemePaletteId
export type ResolvedTheme = ThemePaletteId
export const themeStorageKey = 'lanjian-theme'
export const themeChoices: ReadonlyArray<{ id: ThemeChoice; label: string }> = [
  { id: 'system', label: '跟随系统' },
  ...themePalettes.map(palette => ({ id: palette.id, label: palette.label }))
]

export function normalizeTheme(value: unknown): ThemeChoice {
  return themeChoices.find(item => item.id === value)?.id ?? defaultThemePaletteId
}

export function resolveTheme(choice: ThemeChoice, systemDark: boolean): ResolvedTheme {
  return choice === 'system' ? (systemDark ? darkThemePaletteId : defaultThemePaletteId) : choice
}

export function useThemePreferences() {
  const choice = ref<ThemeChoice>(defaultThemePaletteId)
  const error = ref('')
  const media = window.matchMedia('(prefers-color-scheme: dark)')
  const systemDark = ref(media.matches)
  try { choice.value = normalizeTheme(localStorage.getItem(themeStorageKey)) } catch { /* Session theme still works without storage. */ }
  const resolved = computed(() => resolveTheme(choice.value, systemDark.value))
  let appliedVars: Set<string> | undefined
  // Palette + accent/brightness tuning repaint together, so one write owns every colour var.
  const stop = watch([resolved, appearanceTuning], ([value, tuning]) => {
    appliedVars = applyThemePalette(themePaletteById(value), document.documentElement, appliedVars, tuning)
  }, { immediate: true })
  const onSystemChange = (event: MediaQueryListEvent) => { systemDark.value = event.matches }
  const onStorage = (event: StorageEvent) => {
    if (event.key === themeStorageKey) choice.value = normalizeTheme(event.newValue)
  }
  function select(value: ThemeChoice) {
    choice.value = normalizeTheme(value)
    try {
      localStorage.setItem(themeStorageKey, choice.value)
      error.value = ''
    } catch { error.value = '主题已预览，但本机偏好未能保存。请重试。' }
  }
  onMounted(() => {
    media.addEventListener('change', onSystemChange)
    window.addEventListener('storage', onStorage)
  })
  onBeforeUnmount(() => {
    stop()
    media.removeEventListener('change', onSystemChange)
    window.removeEventListener('storage', onStorage)
  })
  return { choice, resolved, error, select }
}
