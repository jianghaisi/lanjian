import assert from 'node:assert/strict'
import test from 'node:test'
import { normalizeTheme, resolveTheme } from '../../../src/renderer/app/composables/theme-preferences'
import { groupForLocation } from '../../../src/renderer/features/library/services/workspace-navigation'
import { categoryForSettingsSection, firstSettingsSection, searchSettingsSections, settingsCategories } from '../../../src/renderer/app/services/settings-navigation'

test('system appearance follows system changes while explicit choices remain fixed', () => {
  assert.equal(resolveTheme('system', false), 'qingzhou')
  assert.equal(resolveTheme('system', true), 'moye')
  for (const theme of ['qingzhou', 'xuanzhi', 'moye'] as const) {
    assert.equal(resolveTheme(theme, true), theme)
    assert.equal(resolveTheme(theme, false), theme)
  }
  assert.equal(normalizeTheme('broken'), 'qingzhou')
  assert.equal(normalizeTheme(null), 'qingzhou')
})

test('existing feature destinations resolve through the canonical V3 hierarchy', () => {
  assert.equal(groupForLocation({ active: 'profile' }).id, 'definition')
  assert.equal(groupForLocation({ active: 'research', materialSection: 'notes' }).id, 'materials')
  for (const page of ['world', 'realms', 'system']) assert.equal(groupForLocation({ active: page }).id, 'foundation')
  assert.equal(groupForLocation({ active: 'preparation', preparationMode: 'automatic' }).id, 'planning')
  assert.equal(groupForLocation({ active: 'timeline', timelineMode: 'events' }).id, 'chronicle')
  assert.equal(groupForLocation({ active: 'outline', outlineMode: 'chapter' }).id, 'planning')
  assert.equal(groupForLocation({ active: 'timeline', timelineMode: 'archive' }).id, 'chronicle')
  assert.equal(groupForLocation({ active: 'settings', settingsSection: 'connection' }).id, 'settings')
  assert.equal(groupForLocation({ active: 'review' }).id, 'manuscript')
})

test('settings navigation groups author tasks without losing deep destinations', () => {
  assert.deepEqual(settingsCategories.map((item) => item.label), ['常用', 'AI 与模型', '写作', '数据与备份', '高级'])
  assert.equal(categoryForSettingsSection('routing').id, 'ai')
  assert.equal(categoryForSettingsSection('project').id, 'data')
  assert.equal(categoryForSettingsSection('about').id, 'advanced')
  assert.equal(categoryForSettingsSection('research').id, 'advanced')
  assert.deepEqual([...settingsCategories.find((item) => item.id === 'advanced')!.sections], ['advanced'])
  assert.deepEqual([...settingsCategories[4]!.sections], ['advanced'])
  assert.equal(firstSettingsSection('writing'), 'writing')
  assert.equal(firstSettingsSection('unknown'), 'appearance')
})

test('settings search finds human terms across categories without exposing story content as an app setting', () => {
  assert.deepEqual(searchSettingsSections('', 'ai').map((item) => item.id), ['connection', 'routing', 'local-models', 'context'])
  assert.deepEqual(searchSettingsSections('主题').map((item) => item.id), ['appearance'])
  assert.deepEqual(searchSettingsSections('字体').map((item) => item.id), ['appearance'])
  assert.deepEqual(searchSettingsSections('加载动画').map((item) => item.id), [])
  assert.deepEqual(searchSettingsSections('备份').map((item) => item.id), ['project'])
  assert.deepEqual(searchSettingsSections('GPT').map((item) => item.id), ['routing'])
  assert.deepEqual(searchSettingsSections('人物'), [], '人物档案归属纪事，而不是设置')
})

test('theme palettes are the colour schemes and all declare the same variables', async () => {
  const { themePalettes, themePaletteById, defaultThemePaletteId, darkThemePaletteId } = await import('../../../src/renderer/app/composables/theme-palettes')
  const { themeChoices } = await import('../../../src/renderer/app/composables/theme-preferences')
  assert.ok(themePalettes.length >= 14, 'the theme ships many colour schemes')
  assert.ok(themePalettes.filter(palette => palette.dark).length >= 5, 'dark schemes exist')
  assert.ok(themePalettes.filter(palette => !palette.dark).length >= 8, 'light schemes exist')
  const names = Object.keys(themePaletteById(defaultThemePaletteId).vars).sort()
  for (const palette of themePalettes) assert.deepEqual(Object.keys(palette.vars).sort(), names)
  // Every palette is offered by the single appearance control, plus the system mode.
  assert.equal(themeChoices.length, themePalettes.length + 1)
  assert.equal(themeChoices[0]!.id, 'system')
  assert.equal(themePaletteById(darkThemePaletteId).dark, true)
  assert.equal(themePaletteById('broken').id, defaultThemePaletteId)
})

test('every palette pairs two tones and keeps body and action text readable', async () => {
  const { themePalettes, contrastRatio, parseHexColor } = await import('../../../src/renderer/app/composables/theme-palettes')
  const rgb = (value: string) => { const parsed = parseHexColor(value); assert.ok(parsed, `expected a hex colour, got ${value}`); return parsed }
  for (const palette of themePalettes) {
    const { vars } = palette
    // A palette is a pair, not one accent: the counter tone must differ from the accent.
    assert.notEqual(vars['--jade'], vars['--gold'], `${palette.id} needs a second tone`)
    assert.ok(contrastRatio(rgb(vars['--ink']!), rgb(vars['--canvas']!)) >= 7, `${palette.id} body text`)
    assert.ok(contrastRatio(rgb(vars['--muted']!), rgb(vars['--surface']!)) >= 4.5, `${palette.id} quiet text`)
    assert.ok(contrastRatio(rgb(vars['--studio-action-ink']!), rgb(vars['--studio-action']!)) >= 4.5, `${palette.id} action text`)
    assert.ok(contrastRatio(rgb(vars['--studio-action-ink']!), rgb(vars['--studio-action-hover']!)) >= 4.5, `${palette.id} action hover text`)
  }
})

test('applying a palette writes its variables, base theme and colour scheme', async () => {
  const { applyThemePalette, themePaletteById } = await import('../../../src/renderer/app/composables/theme-palettes')
  const written: Record<string, string> = {}
  const root = {
    style: {
      colorScheme: '',
      setProperty: (name: string, value: string) => { written[name] = value },
      removeProperty: (name: string) => { delete written[name] }
    },
    dataset: {} as Record<string, string>
  }
  const night = themePaletteById('abyss')
  const applied = applyThemePalette(night, root as unknown as HTMLElement)
  assert.equal(applied.size, Object.keys(night.vars).length)
  assert.equal(written['--canvas'], night.vars['--canvas'])
  assert.equal(root.dataset.theme, night.base)
  assert.equal(root.style.colorScheme, 'dark')
  const day = themePaletteById('moss')
  applyThemePalette(day, root as unknown as HTMLElement, applied)
  assert.equal(written['--canvas'], day.vars['--canvas'])
  assert.equal(root.dataset.theme, day.base)
  assert.equal(root.style.colorScheme, 'light')
})
