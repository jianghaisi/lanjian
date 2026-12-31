/**
 * Colour palettes are the theme: one choice paints the whole app (writing workspace,
 * library, book home and native chrome). Every palette declares the same variable set so
 * switching never leaves a stale tone behind.
 */
export type ThemeBase = 'qingzhou' | 'xuanzhi' | 'moye'
export type ThemePaletteId =
  | 'astryx-light' | 'astryx-dark'
  | 'qingzhou' | 'xuanzhi' | 'moss' | 'dusk' | 'indigo' | 'rouge' | 'iris' | 'apricot' | 'amethyst'
  | 'moye' | 'abyss' | 'plum' | 'navy' | 'midnight' | 'neon'

export type ThemePalette = {
  id: ThemePaletteId
  label: string
  /** Structural CSS keeps keying off these three values (dark tweaks, paper tweaks). */
  base: ThemeBase
  dark: boolean
  vars: Record<string, string>
}

type PaletteColors = {
  canvas: string
  surface: string
  raised: string
  muted: string
  ink: string
  ink2: string
  quiet: string
  line: string
  lineStrong: string
  jade: string
  jadeDeep: string
  jadeWash: string
  gold: string
  goldDeep: string
  coral: string
  mint: string
  danger: string
  leaf: string
  leafStem: string
  shadowColor: string
  home: { ink: string; quiet: string; paper: string; surface: string; mint: string; edge: string; coral: string }
}

/** One tone map drives both the classic and the floating-studio surfaces. */
function paletteVars(colors: PaletteColors, dark: boolean): Record<string, string> {
  return {
    '--canvas': colors.canvas,
    '--surface': colors.surface,
    '--surface-raised': colors.raised,
    '--surface-muted': colors.muted,
    '--ink': colors.ink,
    '--ink-2': colors.ink2,
    '--muted': colors.quiet,
    '--line': colors.line,
    '--line-strong': colors.lineStrong,
    '--jade': colors.jade,
    '--jade-deep': colors.jadeDeep,
    '--jade-wash': colors.jadeWash,
    '--gold': colors.gold,
    '--gold-deep': colors.goldDeep,
    '--focus': colors.jade,
    '--danger': colors.danger,
    '--cinnabar': colors.gold,
    '--color-paper': colors.canvas,
    '--color-surface': colors.surface,
    '--color-ink': colors.ink,
    '--color-muted': colors.quiet,
    '--color-line': colors.line,
    '--color-jade': colors.jade,
    '--color-orange': colors.gold,
    '--color-danger': colors.danger,
    '--color-rail': colors.muted,
    '--studio-coral': colors.coral,
    '--studio-mint': colors.mint,
    '--studio-brass': colors.goldDeep,
    // The primary action follows the palette's main tone, so no single crimson owns every theme.
    '--studio-action': colors.jade,
    '--studio-action-hover': colors.jadeDeep,
    '--studio-leaf': colors.leaf,
    '--studio-leaf-stem': colors.leafStem,
    '--studio-shadow-color': colors.shadowColor,
    '--studio-art-exposure': dark ? '.62' : '1',
    '--action-primary-text': dark ? colors.canvas : '#fffaf5',
    '--studio-action-ink': dark ? colors.canvas : '#fffaf5',
    '--window-rim': dark ? colors.lineStrong : colors.raised,
    '--window-shadow': dark ? `${colors.canvas}80` : `${colors.shadowColor}26`,
    '--home-ink': colors.home.ink,
    '--home-muted': colors.home.quiet,
    '--home-paper': colors.home.paper,
    '--home-surface': colors.home.surface,
    '--home-mint': colors.home.mint,
    '--home-edge': colors.home.edge,
    '--home-coral': colors.home.coral
  }
}

type PaletteSpec = { id: ThemePaletteId; label: string; base: ThemeBase; dark: boolean; colors: PaletteColors }

const specs: readonly PaletteSpec[] = [
  {
    id: 'astryx-light', label: 'Astryx 浅色', base: 'qingzhou', dark: false,
    colors: {
      canvas: '#f4f6f9', surface: '#ffffff', raised: '#ffffff', muted: '#eef1f6',
      ink: '#101828', ink2: '#344054', quiet: '#475467', line: '#e2e8f0', lineStrong: '#cbd5e1',
      jade: '#0056d6', jadeDeep: '#0043a8', jadeWash: '#e6f0ff', gold: '#7c3aed', goldDeep: '#5b21b6',
      coral: '#e11d48', mint: '#bfdbfe', danger: '#b42318', leaf: '#3b82f6', leafStem: '#1d4ed8', shadowColor: '#0f172a',
      home: { ink: '#101828', quiet: '#475467', paper: '#ffffff', surface: '#f8fafc', mint: '#dbeafe', edge: '#cbd5e1', coral: '#0056d6' }
    }
  },
  {
    id: 'astryx-dark', label: 'Astryx 深色', base: 'moye', dark: true,
    colors: {
      canvas: '#0d1117', surface: '#161b22', raised: '#1f2630', muted: '#11161d',
      ink: '#f0f6fc', ink2: '#c9d1d9', quiet: '#9ca8b8', line: '#30363d', lineStrong: '#484f58',
      jade: '#58a6ff', jadeDeep: '#79c0ff', jadeWash: '#172a45', gold: '#c084fc', goldDeep: '#d8b4fe',
      coral: '#fb7185', mint: '#1e3a5f', danger: '#f87171', leaf: '#3b82f6', leafStem: '#93c5fd', shadowColor: '#010409',
      home: { ink: '#f0f6fc', quiet: '#9ca8b8', paper: '#161b22', surface: '#0d1117', mint: '#1e3a5f', edge: '#30363d', coral: '#58a6ff' }
    }
  },
  {
    id: 'qingzhou', label: '清昼', base: 'qingzhou', dark: false,
    colors: {
      canvas: '#e7f2e8', surface: '#fbf5e7', raised: '#fffaf0', muted: '#edf1e4',
      ink: '#173d42', ink2: '#36565a', quiet: '#586c69', line: '#d5d8c5', lineStrong: '#a9bfb0',
      jade: '#397d75', jadeDeep: '#28655d', jadeWash: '#d8eee3', gold: '#bd3d56', goldDeep: '#9c2941',
      coral: '#ff6078', mint: '#a9d9c7', danger: '#ae354a', leaf: '#81ad80', leafStem: '#55794f', shadowColor: '#38594c',
      home: { ink: '#163e46', quiet: '#547572', paper: '#fff7e4', surface: '#fff8e9', mint: '#a2dbce', edge: '#d7bea0', coral: '#ff526f' }
    }
  },
  {
    id: 'xuanzhi', label: '宣纸', base: 'xuanzhi', dark: false,
    colors: {
      canvas: '#ece8de', surface: '#f8f5ed', raised: '#fcfaf5', muted: '#e4ded1',
      ink: '#262824', ink2: '#504e47', quiet: '#625f57', line: '#cec6b8', lineStrong: '#a49b8c',
      jade: '#3f6657', jadeDeep: '#335346', jadeWash: '#dce7dd', gold: '#8a6320', goldDeep: '#6f4f16',
      coral: '#d1545f', mint: '#c3d7bd', danger: '#9a4438', leaf: '#9aab86', leafStem: '#6f7f5f', shadowColor: '#4a453a',
      home: { ink: '#2a2823', quiet: '#6a6459', paper: '#fdf8ec', surface: '#f6f0e3', mint: '#cbdcc4', edge: '#cbb79b', coral: '#d1545f' }
    }
  },
  {
    id: 'moss', label: '苔庭', base: 'qingzhou', dark: false,
    colors: {
      canvas: '#e6ecdf', surface: '#f7f8ee', raised: '#fdfef6', muted: '#dfe7d6',
      ink: '#1e3324', ink2: '#3c5543', quiet: '#5c6b5b', line: '#cdd8c3', lineStrong: '#a3b39a',
      jade: '#3f7a54', jadeDeep: '#2f6242', jadeWash: '#d7e7d2', gold: '#a8543f', goldDeep: '#8a412f',
      coral: '#e06a6a', mint: '#b3d8ae', danger: '#a34438', leaf: '#7fa663', leafStem: '#4f7742', shadowColor: '#2f4a33',
      home: { ink: '#1f3a26', quiet: '#55705a', paper: '#f9fbf0', surface: '#f4f8e9', mint: '#b6dcaa', edge: '#c9bf9c', coral: '#e2666d' }
    }
  },
  {
    id: 'dusk', label: '暮橘', base: 'qingzhou', dark: false,
    colors: {
      canvas: '#f5e9dd', surface: '#fdf6ee', raised: '#fffdf8', muted: '#f0e0d1',
      ink: '#38261d', ink2: '#5a4033', quiet: '#7a5c4c', line: '#e2cdb9', lineStrong: '#c1a58d',
      jade: '#a15a35', jadeDeep: '#84462a', jadeWash: '#f2ddc9', gold: '#b0462f', goldDeep: '#8f3524',
      coral: '#e2683f', mint: '#f0c9a4', danger: '#a8412f', leaf: '#b5895c', leafStem: '#8a6136', shadowColor: '#6b452c',
      home: { ink: '#3a271d', quiet: '#7a5c4c', paper: '#fff8ee', surface: '#fdf1e2', mint: '#f2cfae', edge: '#d8b795', coral: '#e26a4a' }
    }
  },
  {
    id: 'indigo', label: '靛蓝', base: 'qingzhou', dark: false,
    colors: {
      canvas: '#e6eaf2', surface: '#f7f8fb', raised: '#fdfdff', muted: '#dfe4ee',
      ink: '#1d2536', ink2: '#3b4661', quiet: '#5b6478', line: '#ccd4e3', lineStrong: '#a3aec4',
      jade: '#35568c', jadeDeep: '#2a4574', jadeWash: '#dbe3f2', gold: '#7a5aa0', goldDeep: '#63457f',
      coral: '#d76a86', mint: '#b9cbe8', danger: '#a34358', leaf: '#8f9fc0', leafStem: '#5f6f96', shadowColor: '#2b3550',
      home: { ink: '#1f2a3e', quiet: '#55627a', paper: '#fbfcff', surface: '#f4f7fc', mint: '#bccce4', edge: '#b9bfd2', coral: '#d76a86' }
    }
  },
  {
    id: 'rouge', label: '胭脂', base: 'qingzhou', dark: false,
    colors: {
      canvas: '#f4e8ea', surface: '#fdf6f7', raised: '#fffbfc', muted: '#f0dee2',
      ink: '#35222a', ink2: '#573b46', quiet: '#77565f', line: '#e3cbd2', lineStrong: '#c3a2ab',
      jade: '#9c4258', jadeDeep: '#7f3446', jadeWash: '#f3dde2', gold: '#a4485f', goldDeep: '#863349',
      coral: '#d95c74', mint: '#eec3ca', danger: '#a03a48', leaf: '#b98a8f', leafStem: '#8c5b62', shadowColor: '#5c2f3b',
      home: { ink: '#3a232a', quiet: '#7a5a62', paper: '#fff8f9', surface: '#fdf1f3', mint: '#eec8cf', edge: '#d3b3b6', coral: '#d95c74' }
    }
  },
  // 以下三套日色谱取自常用 UI 配色对照表（鸢尾蓝 × 流光白、橘橙 × 青金石、晶石紫 × 金菊）。
  {
    id: 'iris', label: '鸢尾', base: 'qingzhou', dark: false,
    colors: {
      canvas: '#e8eef8', surface: '#fffbeb', raised: '#fffdf6', muted: '#dfe7f3',
      ink: '#17293f', ink2: '#35495f', quiet: '#586b81', line: '#cfd9e7', lineStrong: '#a6b5c9',
      jade: '#0f64b5', jadeDeep: '#0a4b8a', jadeWash: '#dbe8f7', gold: '#8f6119', goldDeep: '#734c10',
      coral: '#e2705f', mint: '#b7cfe9', danger: '#a83a4a', leaf: '#7f9dbe', leafStem: '#556f8c', shadowColor: '#23384f',
      home: { ink: '#17293f', quiet: '#576a80', paper: '#fffbec', surface: '#f3f8ff', mint: '#bcd6ef', edge: '#c3b79a', coral: '#e2705f' }
    }
  },
  {
    id: 'apricot', label: '橘石', base: 'qingzhou', dark: false,
    colors: {
      canvas: '#f8ecdf', surface: '#fffaf3', raised: '#fffdf9', muted: '#f2e2d2',
      ink: '#2c211c', ink2: '#4f3a2f', quiet: '#6f5849', line: '#e3d1bf', lineStrong: '#c3a992',
      jade: '#bf4a13', jadeDeep: '#9a3a0c', jadeWash: '#fbe3d3', gold: '#23238f', goldDeep: '#01008a',
      coral: '#f0713c', mint: '#f2c8ab', danger: '#a83a2c', leaf: '#b08a5f', leafStem: '#856036', shadowColor: '#5d3826',
      home: { ink: '#2c211c', quiet: '#705847', paper: '#fff8ec', surface: '#fdf1e3', mint: '#f3cfb2', edge: '#d9b795', coral: '#e2663a' }
    }
  },
  {
    id: 'amethyst', label: '晶石', base: 'qingzhou', dark: false,
    colors: {
      canvas: '#f0e9f7', surface: '#fdf9f1', raised: '#fffdff', muted: '#e7ddf2',
      ink: '#251a35', ink2: '#47355c', quiet: '#675a78', line: '#d8cce6', lineStrong: '#b4a3c8',
      jade: '#690dad', jadeDeep: '#520a88', jadeWash: '#ecdcf7', gold: '#8d6a06', goldDeep: '#6f5200',
      coral: '#b64bc4', mint: '#d9c2ea', danger: '#a83250', leaf: '#948a4c', leafStem: '#6a6234', shadowColor: '#3a2650',
      home: { ink: '#26193a', quiet: '#6b5b7d', paper: '#fffaee', surface: '#f6effc', mint: '#ddc9ee', edge: '#cdb99a', coral: '#b64bc4' }
    }
  },
  {
    id: 'moye', label: '墨夜', base: 'moye', dark: true,
    colors: {
      canvas: '#192f32', surface: '#263e40', raised: '#30494a', muted: '#223a3c',
      ink: '#f3f0df', ink2: '#d3e0d7', quiet: '#b6c9c0', line: '#48615b', lineStrong: '#648979',
      jade: '#9edac2', jadeDeep: '#b5e8d5', jadeWash: '#33564f', gold: '#ff9bab', goldDeep: '#ffb2bf',
      coral: '#fa8a9e', mint: '#486e61', danger: '#e7978c', leaf: '#658d76', leafStem: '#9bbda0', shadowColor: '#081c20',
      home: { ink: '#f4ebd7', quiet: '#bbd0c5', paper: '#283f40', surface: '#152e33', mint: '#427d75', edge: '#738d7e', coral: '#ff8190' }
    }
  },
  {
    id: 'abyss', label: '深海', base: 'moye', dark: true,
    colors: {
      canvas: '#14202c', surface: '#1d2c3a', raised: '#263746', muted: '#1a2733',
      ink: '#e6eef6', ink2: '#c2d2e0', quiet: '#a3b5c6', line: '#33465a', lineStrong: '#5b7387',
      jade: '#7fb3d5', jadeDeep: '#a5cbe4', jadeWash: '#2b4358', gold: '#e0a878', goldDeep: '#eec39b',
      coral: '#f2879b', mint: '#3f5f74', danger: '#e7928f', leaf: '#5f7f92', leafStem: '#93b1c1', shadowColor: '#061219',
      home: { ink: '#e8f0f7', quiet: '#a9bccd', paper: '#22333f', surface: '#131f2a', mint: '#3f5f74', edge: '#64809a', coral: '#f2879b' }
    }
  },
  {
    id: 'plum', label: '梅影', base: 'moye', dark: true,
    colors: {
      canvas: '#241a20', surface: '#2e222a', raised: '#3a2b34', muted: '#2a1f26',
      ink: '#f3e8ec', ink2: '#dcc7cf', quiet: '#bfa6b0', line: '#4d3a44', lineStrong: '#7a5c69',
      jade: '#dba3b8', jadeDeep: '#e9c1d0', jadeWash: '#4a2f3b', gold: '#e8b47c', goldDeep: '#f0c9a0',
      coral: '#f78fa4', mint: '#5c4451', danger: '#e7959f', leaf: '#7a5b68', leafStem: '#b0909c', shadowColor: '#140a10',
      home: { ink: '#f4eaee', quiet: '#c4aab4', paper: '#33242c', surface: '#1f151b', mint: '#5c4451', edge: '#7f5f6d', coral: '#f78fa4' }
    }
  },
  // 以下三套夜色谱取自常用 UI 配色对照表（火山橙 × 藏蓝、科技红 × 深空蓝、晶石紫 × 电光蓝）。
  {
    id: 'navy', label: '藏蓝', base: 'moye', dark: true,
    colors: {
      canvas: '#0b1029', surface: '#141a3c', raised: '#1c2449', muted: '#101632',
      ink: '#eef1fc', ink2: '#ccd3ec', quiet: '#a8b1cd', line: '#2d3760', lineStrong: '#4d5989',
      jade: '#ff8266', jadeDeep: '#ffa78f', jadeWash: '#3a2338', gold: '#ffc48f', goldDeep: '#ffd9b6',
      coral: '#ff9a80', mint: '#2c3a63', danger: '#ff9d8f', leaf: '#4a5578', leafStem: '#8f9bc0', shadowColor: '#03061a',
      home: { ink: '#eff2fd', quiet: '#abb4d0', paper: '#17204a', surface: '#0a0f28', mint: '#2c3a63', edge: '#4d5989', coral: '#ff9a80' }
    }
  },
  {
    id: 'midnight', label: '深空', base: 'moye', dark: true,
    colors: {
      canvas: '#05122e', surface: '#0c1d3f', raised: '#14284b', muted: '#081630',
      ink: '#e9eefb', ink2: '#c3d0e9', quiet: '#a0b1cd', line: '#22365c', lineStrong: '#3e5780',
      jade: '#ff5c7a', jadeDeep: '#ff93a8', jadeWash: '#3a1b2d', gold: '#ffb98f', goldDeep: '#ffd3b8',
      coral: '#ff6f8a', mint: '#22385f', danger: '#ff8d9e', leaf: '#3c5378', leafStem: '#8aa3c4', shadowColor: '#010a1c',
      home: { ink: '#e9eefb', quiet: '#a3b4d0', paper: '#0f2145', surface: '#05122c', mint: '#22385f', edge: '#3e5780', coral: '#ff6f8a' }
    }
  },
  {
    id: 'neon', label: '电光', base: 'moye', dark: true,
    colors: {
      canvas: '#170a24', surface: '#221034', raised: '#2d1846', muted: '#1b0d2a',
      ink: '#f2ecff', ink2: '#d7c9ef', quiet: '#b4a4cd', line: '#3d2753', lineStrong: '#5f3f80',
      jade: '#4fe8f5', jadeDeep: '#8ff6ff', jadeWash: '#15323c', gold: '#bd8cff', goldDeep: '#d6b8ff',
      coral: '#ff8ae0', mint: '#3a2456', danger: '#ff9aa6', leaf: '#4a3566', leafStem: '#9a86bb', shadowColor: '#0a0316',
      home: { ink: '#f3edff', quiet: '#b5a6d0', paper: '#251237', surface: '#140823', mint: '#3a2456', edge: '#5f3f80', coral: '#ff8ae0' }
    }
  }
]

export const themePalettes: readonly ThemePalette[] = specs.map(spec => ({
  id: spec.id,
  label: spec.label,
  base: spec.base,
  dark: spec.dark,
  vars: paletteVars(spec.colors, spec.dark)
}))

export const defaultThemePaletteId: ThemePaletteId = 'qingzhou'
export const darkThemePaletteId: ThemePaletteId = 'moye'

export function themePaletteById(id: unknown): ThemePalette {
  return themePalettes.find(palette => palette.id === id)
    ?? themePalettes.find(palette => palette.id === defaultThemePaletteId)
    ?? themePalettes[0]!
}

/** Applies one palette (plus the author's tuning) to the root; inline vars outrank every palette block. */
export function applyThemePalette(palette: ThemePalette, root: HTMLElement, previous?: ReadonlySet<string>, tuning?: PaletteTuning): Set<string> {
  for (const name of previous ?? []) root.style.removeProperty(name)
  const applied = new Set<string>()
  for (const [name, value] of Object.entries(paletteVarsFor(palette, tuning))) {
    root.style.setProperty(name, value)
    applied.add(name)
  }
  root.dataset.theme = palette.base
  root.style.colorScheme = palette.dark ? 'dark' : 'light'
  return applied
}

/* --- Colour tuning: accent override and a brightness offset on top of a palette --- */

type Rgb = { r: number; g: number; b: number }

/** Surfaces shift with the brightness slider; text keeps its palette tone. */
const PAPER_VARS = [
  '--canvas', '--surface', '--surface-raised', '--surface-muted', '--line', '--line-strong',
  '--home-paper', '--home-surface', '--home-edge', '--window-rim',
  '--color-paper', '--color-surface', '--color-line', '--color-rail'
] as const
const WHITE: Rgb = { r: 255, g: 255, b: 255 }
const BLACK: Rgb = { r: 0, g: 0, b: 0 }

export type PaletteTuning = { accent?: string | null; brightness?: number }

export function parseHexColor(value: unknown): Rgb | null {
  if (typeof value !== 'string') return null
  const match = /^#([0-9a-f]{6})$/i.exec(value.trim())
  if (!match) return null
  const hex = match[1]!
  return { r: parseInt(hex.slice(0, 2), 16), g: parseInt(hex.slice(2, 4), 16), b: parseInt(hex.slice(4, 6), 16) }
}

export function toHexColor({ r, g, b }: Rgb): string {
  const part = (value: number) => Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, '0')
  return `#${part(r)}${part(g)}${part(b)}`
}

function mixColor(from: Rgb, to: Rgb, ratio: number): Rgb {
  const t = Math.max(0, Math.min(1, ratio))
  return { r: from.r + (to.r - from.r) * t, g: from.g + (to.g - from.g) * t, b: from.b + (to.b - from.b) * t }
}

function luminance({ r, g, b }: Rgb): number {
  const channel = (value: number) => {
    const scaled = value / 255
    return scaled <= .03928 ? scaled / 12.92 : ((scaled + .055) / 1.055) ** 2.4
  }
  return .2126 * channel(r) + .7152 * channel(g) + .0722 * channel(b)
}

export function contrastRatio(a: Rgb, b: Rgb): number {
  const [high, low] = [luminance(a), luminance(b)].sort((left, right) => right - left)
  return (high! + .05) / (low! + .05)
}

/** Brightness never darkens a page below the readable contrast floor. */
const MIN_BODY_CONTRAST = 4.6

/**
 * Palette plus the author's two fine-tuning knobs. Surfaces move with the brightness
 * offset (guarded so body text stays readable) and the accent recolours the jade family
 * together with the action buttons.
 */
export function paletteVarsFor(palette: ThemePalette, tuning: PaletteTuning = {}): Record<string, string> {
  const vars: Record<string, string> = { ...palette.vars }
  const brightness = Math.max(-12, Math.min(12, Number(tuning.brightness) || 0))
  if (brightness !== 0) {
    const target = brightness > 0 ? WHITE : BLACK
    let ratio = Math.min(1, Math.abs(brightness) / 100 * 1.6)
    const ink = parseHexColor(vars['--ink'])
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const shifted: Record<string, string> = { ...vars }
      for (const name of PAPER_VARS) {
        const base = parseHexColor(vars[name])
        if (base) shifted[name] = toHexColor(mixColor(base, target, ratio))
      }
      const canvas = parseHexColor(shifted['--canvas'])
      if (!ink || !canvas || contrastRatio(ink, canvas) >= MIN_BODY_CONTRAST) {
        Object.assign(vars, shifted)
        break
      }
      ratio /= 2
    }
  }
  const accent = parseHexColor(tuning.accent)
  if (accent) {
    const surface = parseHexColor(vars['--surface']) ?? WHITE
    const ink = parseHexColor(vars['--ink']) ?? BLACK
    const deep = palette.dark ? mixColor(accent, WHITE, .3) : mixColor(accent, BLACK, .28)
    const onAccent = contrastRatio(accent, WHITE) >= contrastRatio(accent, ink) ? '#ffffff' : toHexColor(ink)
    vars['--jade'] = toHexColor(accent)
    vars['--jade-deep'] = toHexColor(deep)
    vars['--jade-wash'] = toHexColor(mixColor(accent, surface, .84))
    vars['--focus'] = toHexColor(accent)
    vars['--color-jade'] = toHexColor(accent)
    vars['--action-primary'] = toHexColor(accent)
    vars['--action-primary-text'] = onAccent
    vars['--studio-action'] = toHexColor(accent)
    vars['--studio-action-hover'] = toHexColor(deep)
    vars['--studio-action-ink'] = onAccent
  }
  return vars
}
