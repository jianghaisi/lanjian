import { computed, reactive, watch } from 'vue'
import { themePalettes } from './theme-palettes'

/**
 * Appearance knobs that sit on top of the palette: motion level, colour tuning and an
 * optional author-supplied backdrop picture. Everything stays on this machine.
 */
export type MotionLevel = 'full' | 'reduced' | 'off'
/** 主按钮 hover 的动效：纸片抬起 / 墨色渗开 / 朱印压痕 / 光晕扩散。 */
export type ButtonHover = 'lift' | 'ink' | 'seal' | 'glow'
export type BackdropMode = 'palette' | 'image'
export type BackdropFit = 'cover' | 'contain'

export type AppearanceBackdrop = {
  mode: BackdropMode
  image: string | null
  opacity: number
  blur: number
  fit: BackdropFit
}

export type AppearancePreferences = {
  motion: MotionLevel
  buttonHover: ButtonHover
  /** null means "follow the palette". */
  accent: string | null
  /** -12..12 percent: surfaces move brighter or darker, guarded by a contrast floor. */
  brightness: number
  backdrop: AppearanceBackdrop
}

export const APPEARANCE_STORAGE_KEY = 'lanjian-appearance-v1'
export const defaultAppearancePreferences: Readonly<AppearancePreferences> = Object.freeze({
  motion: 'full',
  buttonHover: 'lift',
  accent: null,
  brightness: 0,
  backdrop: { mode: 'palette' as BackdropMode, image: null, opacity: .45, blur: 0, fit: 'cover' as BackdropFit }
})

/** Accent suggestions come from the shipped palettes, so a custom accent still feels native. */
export const accentChoices: ReadonlyArray<string> = Array.from(new Set(themePalettes.map(palette => palette.vars['--jade'] ?? '').filter(Boolean)))

const HEX_COLOR = /^#[0-9a-f]{6}$/i
const IMAGE_DATA_URL = /^data:image\/(?:png|jpeg|webp);base64,/i
/** A compressed backdrop stays well inside the usual 5 MB localStorage quota. */
export const BACKDROP_DATA_URL_LIMIT = 1_500_000
const MAX_SOURCE_BYTES = 8 * 1024 * 1024
const MAX_EDGE = 1920
const motionLevels = new Set<MotionLevel>(['full', 'reduced', 'off'])
const backdropFits = new Set<BackdropFit>(['cover', 'contain'])
const buttonHovers = new Set<ButtonHover>(['lift', 'ink', 'seal', 'glow'])

type PreferenceStorage = Pick<Storage, 'getItem' | 'setItem'>

function clampNumber(value: unknown, fallback: number, min: number, max: number) {
  const parsed = typeof value === 'number' ? value : Number.parseFloat(String(value ?? ''))
  return Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback
}

function normalizeImage(value: unknown): string | null {
  return typeof value === 'string' && IMAGE_DATA_URL.test(value) && value.length <= BACKDROP_DATA_URL_LIMIT ? value : null
}

export function normalizeAppearancePreferences(value: unknown): AppearancePreferences {
  const input = value && typeof value === 'object' && !Array.isArray(value) ? value as Partial<AppearancePreferences> : {}
  const backdrop = input.backdrop && typeof input.backdrop === 'object' ? input.backdrop as Partial<AppearanceBackdrop> : {}
  const image = normalizeImage(backdrop.image)
  return {
    motion: motionLevels.has(input.motion as MotionLevel) ? input.motion as MotionLevel : defaultAppearancePreferences.motion,
    accent: typeof input.accent === 'string' && HEX_COLOR.test(input.accent) ? input.accent.toLowerCase() : null,
    buttonHover: buttonHovers.has(input.buttonHover as ButtonHover) ? input.buttonHover as ButtonHover : defaultAppearancePreferences.buttonHover,
    brightness: Math.round(clampNumber(input.brightness, defaultAppearancePreferences.brightness, -12, 12)),
    backdrop: {
      // A picture mode without a usable picture degrades to the palette instead of an empty layer.
      mode: backdrop.mode === 'image' && image ? 'image' : 'palette',
      image,
      opacity: clampNumber(backdrop.opacity, defaultAppearancePreferences.backdrop.opacity, .05, 1),
      blur: Math.round(clampNumber(backdrop.blur, defaultAppearancePreferences.backdrop.blur, 0, 30)),
      fit: backdropFits.has(backdrop.fit as BackdropFit) ? backdrop.fit as BackdropFit : defaultAppearancePreferences.backdrop.fit
    }
  }
}

export function readAppearancePreferences(storage?: PreferenceStorage): AppearancePreferences {
  if (!storage) return normalizeAppearancePreferences(null)
  try { return normalizeAppearancePreferences(JSON.parse(storage.getItem(APPEARANCE_STORAGE_KEY) ?? 'null')) }
  catch { return normalizeAppearancePreferences(null) }
}

export function writeAppearancePreferences(value: unknown, storage?: PreferenceStorage): AppearancePreferences {
  const normalized = normalizeAppearancePreferences(value)
  if (storage) storage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify(normalized))
  return normalized
}

/** Reads a local picture and returns a compressed data URL sized for localStorage. */
export async function importBackdropImage(file: File): Promise<string> {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error('请选择 PNG、JPEG 或 WebP 图片。')
  if (file.size > MAX_SOURCE_BYTES) throw new Error('图片超过 8 MB，请先压缩后再导入。')
  let bitmap: ImageBitmap
  try { bitmap = await createImageBitmap(file) }
  catch { throw new Error('这张图片无法读取，请换一张。') }
  try {
    const longestEdge = Math.max(bitmap.width, bitmap.height)
    const ratio = longestEdge > MAX_EDGE ? MAX_EDGE / longestEdge : 1
    const width = Math.max(1, Math.round(bitmap.width * ratio))
    const height = Math.max(1, Math.round(bitmap.height * ratio))
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')
    if (!context) throw new Error('本机无法处理这张图片，请换一张。')
    context.drawImage(bitmap, 0, 0, width, height)
    const dataUrl = canvas.toDataURL(file.type === 'image/png' ? 'image/webp' : 'image/jpeg', .82)
    if (!IMAGE_DATA_URL.test(dataUrl)) throw new Error('图片编码失败，请换一张。')
    if (dataUrl.length > BACKDROP_DATA_URL_LIMIT) throw new Error('图片压缩后仍然过大，请换一张更小的图片。')
    return dataUrl
  } finally {
    bitmap.close?.()
  }
}

const BACKDROP_VARS = ['--backdrop-image', '--backdrop-opacity', '--backdrop-blur', '--backdrop-fit'] as const

/** Mirrors the preference onto the document so CSS can paint it without a Vue layer. */
export function applyAppearanceSurfaces(preferences: AppearancePreferences, root: HTMLElement): void {
  root.dataset.motion = preferences.motion
  root.dataset.buttonHover = preferences.buttonHover
  const { mode, image, opacity, blur, fit } = preferences.backdrop
  if (mode === 'image' && image) {
    root.dataset.backdrop = 'image'
    root.style.setProperty('--backdrop-image', `url("${image}")`)
    root.style.setProperty('--backdrop-opacity', String(opacity))
    root.style.setProperty('--backdrop-blur', `${blur}px`)
    root.style.setProperty('--backdrop-fit', fit)
    return
  }
  root.dataset.backdrop = 'palette'
  for (const name of BACKDROP_VARS) root.style.removeProperty(name)
}

const browserStorage = typeof window === 'undefined' ? undefined : window.localStorage
const appearance = reactive<AppearancePreferences>(readAppearancePreferences(browserStorage))

if (typeof window !== 'undefined') {
  watch(() => appearance, () => applyAppearanceSurfaces(appearance, document.documentElement), { immediate: true, deep: true })
}

/** Palette tuning shared with the theme owner so one write repaints the whole app. */
export const appearanceTuning = computed(() => ({ accent: appearance.accent, brightness: appearance.brightness }))

export function useAppearancePreferences() {
  function save(): AppearancePreferences {
    Object.assign(appearance, writeAppearancePreferences(appearance, browserStorage))
    return { ...appearance, backdrop: { ...appearance.backdrop } }
  }

  function reset(): AppearancePreferences {
    Object.assign(appearance, defaultAppearancePreferences, { backdrop: { ...defaultAppearancePreferences.backdrop } })
    return save()
  }

  return {
    preferences: appearance,
    motion: computed(() => appearance.motion),
    accent: computed(() => appearance.accent),
    buttonHover: computed(() => appearance.buttonHover),
    brightness: computed(() => appearance.brightness),
    backdrop: computed(() => appearance.backdrop),
    save,
    reset,
    setMotion(level: MotionLevel) { appearance.motion = level; save() },
    setAccent(color: string | null) { appearance.accent = color; save() },
    setButtonHover(level: ButtonHover) { appearance.buttonHover = level; save() },
    setBrightness(value: number) { appearance.brightness = Math.round(clampNumber(value, 0, -12, 12)); save() },
    setBackdrop(patch: Partial<AppearanceBackdrop>) { Object.assign(appearance.backdrop, patch); return save() }
  }
}
