import assert from 'node:assert/strict'
import test from 'node:test'

const appearanceUrl = '../../../src/renderer/app/composables/appearance-preferences'

test('appearance preferences normalize motion, accent, brightness and backdrop', async () => {
  const module = await import(appearanceUrl)
  const fallback = module.normalizeAppearancePreferences(null)
  assert.equal(fallback.motion, 'full')
  assert.equal(fallback.accent, null)
  assert.equal(fallback.brightness, 0)
  assert.equal(fallback.backdrop.mode, 'palette')
  assert.equal(fallback.backdrop.image, null)
  assert.equal(fallback.buttonHover, 'lift')
  const normalized = module.normalizeAppearancePreferences({
    motion: 'off',
    buttonHover: 'glow',
    accent: '#AABBCC',
    brightness: 40,
    backdrop: { mode: 'image', image: 'data:image/png;base64,AA', opacity: 2, blur: 99, fit: 'contain' }
  })
  assert.equal(normalized.motion, 'off')
  assert.equal(normalized.buttonHover, 'glow')
  assert.equal(normalized.accent, '#aabbcc')
  assert.equal(normalized.brightness, 12)
  assert.equal(normalized.backdrop.mode, 'image')
  assert.equal(normalized.backdrop.opacity, 1)
  assert.equal(normalized.backdrop.blur, 30)
  assert.equal(normalized.backdrop.fit, 'contain')
  // A picture mode without a usable picture degrades to the palette instead of an empty layer.
  assert.equal(module.normalizeAppearancePreferences({ backdrop: { mode: 'image', image: 'nope' } }).backdrop.mode, 'palette')
  assert.equal(module.normalizeAppearancePreferences({ motion: 'wobble', accent: 'blue' }).motion, 'full')
  assert.equal(module.normalizeAppearancePreferences({ buttonHover: 'wobble' }).buttonHover, 'lift')
  assert.equal(module.normalizeAppearancePreferences({ accent: 'blue' }).accent, null)
})

test('appearance preferences round-trip through storage without leaking pictures', async () => {
  const module = await import(appearanceUrl)
  const saved: Record<string, string> = {}
  const storage = { getItem: (key: string) => saved[key] ?? null, setItem: (key: string, value: string) => { saved[key] = value } }
  const written = module.writeAppearancePreferences({ motion: 'reduced', accent: '#397d75', brightness: -4 }, storage)
  assert.equal(written.motion, 'reduced')
  assert.equal(module.readAppearancePreferences(storage).accent, '#397d75')
  assert.equal(module.readAppearancePreferences(storage).brightness, -4)
  assert.match(saved[module.APPEARANCE_STORAGE_KEY] ?? '', /"motion":"reduced"/)
  saved[module.APPEARANCE_STORAGE_KEY] = '{not json'
  assert.equal(module.readAppearancePreferences(storage).motion, 'full')
})

test('applying appearance surfaces mirrors motion and backdrop onto the root', async () => {
  const module = await import(appearanceUrl)
  const written: Record<string, string> = {}
  const root = {
    dataset: {} as Record<string, string>,
    style: {
      setProperty: (name: string, value: string) => { written[name] = value },
      removeProperty: (name: string) => { delete written[name] }
    }
  }
  module.applyAppearanceSurfaces(
    module.normalizeAppearancePreferences({ motion: 'reduced', backdrop: { mode: 'image', image: 'data:image/png;base64,AA', opacity: .6, blur: 4, fit: 'cover' } }),
    root as unknown as HTMLElement
  )
  assert.equal(root.dataset.motion, 'reduced')
  assert.equal(root.dataset.buttonHover, 'lift')
  assert.equal(root.dataset.backdrop, 'image')
  assert.match(written['--backdrop-image'] ?? '', /^url\("data:image\/png;base64,/)
  assert.equal(written['--backdrop-opacity'], '0.6')
  assert.equal(written['--backdrop-blur'], '4px')
  assert.equal(written['--backdrop-fit'], 'cover')
  module.applyAppearanceSurfaces(module.normalizeAppearancePreferences({ motion: 'full' }), root as unknown as HTMLElement)
  assert.equal(root.dataset.motion, 'full')
  assert.equal(root.dataset.backdrop, 'palette')
  assert.equal(written['--backdrop-image'], undefined)
})

test('palette tuning recolours the accent family and keeps body text readable', async () => {
  const palettes = await import('../../../src/renderer/app/composables/theme-palettes')
  // Palette values are strings; a malformed hex must fail loudly instead of skewing the ratio.
  const rgb = (value: string) => { const parsed = palettes.parseHexColor(value); assert.ok(parsed, `expected a hex colour, got ${value}`); return parsed }
  const palette = palettes.themePaletteById('xuanzhi')
  assert.deepEqual(palettes.paletteVarsFor(palette), palette.vars)
  const accented = palettes.paletteVarsFor(palette, { accent: '#2f6fd0' })
  assert.equal(accented['--jade'], '#2f6fd0')
  assert.equal(accented['--studio-action'], '#2f6fd0')
  assert.equal(accented['--focus'], '#2f6fd0')
  assert.notEqual(accented['--jade-deep'], accented['--jade'])
  assert.notEqual(accented['--jade-wash'], accented['--jade'])
  // Brightness moves the paper, never the ink, and keeps the contrast floor.
  for (const brightness of [-12, -6, 6, 12]) {
    const tuned = palettes.paletteVarsFor(palette, { brightness })
    assert.equal(tuned['--ink'], palette.vars['--ink'])
    assert.notEqual(tuned['--canvas'], palette.vars['--canvas'])
    const ratio = palettes.contrastRatio(rgb(tuned['--ink']), rgb(tuned['--canvas']))
    assert.ok(ratio >= 4.6, `brightness ${brightness} kept ${ratio}`)
  }
  // Dark palettes stay readable when pushed brighter too.
  const dark = palettes.themePaletteById('moye')
  for (const brightness of [-12, 12]) {
    const tuned = palettes.paletteVarsFor(dark, { brightness })
    const ratio = palettes.contrastRatio(rgb(tuned['--ink']), rgb(tuned['--canvas']))
    assert.ok(ratio >= 4.6, `dark palette brightness ${brightness} kept ${ratio}`)
  }
})
