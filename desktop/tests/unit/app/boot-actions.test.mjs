import assert from 'node:assert/strict'
import test from 'node:test'
import { ref } from 'vue'
import { BOOT_FONT_WAIT_LIMIT_MS, BOOT_LIBRARY_READ_LIMIT_MS, BOOT_PAINT_WAIT_LIMIT_MS, afterBootPaint, createAppBootActions, settleBootFonts } from '../../../src/renderer/app/composables/create-boot-actions.js'

function bootPorts(overrides = {}) {
  return {
    opening: ref(true),
    bootPreview: ref(false),
    bootPhase: ref('projects'),
    bootError: ref(''),
    loading: ref(true),
    projectsLoaded: ref(false),
    projects: ref([]),
    workspaceOpening: ref(null),
    openingReturnFocus: null,
    desktop: { app: { platform: 'browser' } },
    refreshProjects: async () => {},
    notice() {},
    openProject: async () => {},
    ...overrides
  }
}

test('a failed library read still ends the opening so the author can enter', async () => {
  const ports = bootPorts({ refreshProjects: async () => { throw new Error('boom') } })
  await createAppBootActions(ports).initializeBoot()
  assert.equal(ports.bootPhase.value, 'ready', 'the opening must end even when the read failed')
  assert.match(ports.bootError.value, /未能读取/)
  assert.equal(ports.loading.value, false)
})

test('a later opening failure is not reported as a library read failure', async () => {
  const ports = bootPorts({ desktop: { app: { get platform() { throw new Error('font runtime failed') } } } })
  await createAppBootActions(ports).initializeBoot()
  assert.match(ports.bootError.value, /界面准备未完成/)
  assert.doesNotMatch(ports.bootError.value, /作品清单未能读取/)
  assert.equal(ports.bootPhase.value, 'ready')
  assert.equal(ports.loading.value, false)
})

test('a stuck library read is abandoned after the limit and the opening still finishes', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const notices = []
  const ports = bootPorts({
    refreshProjects: () => new Promise(() => {}),
    notice: message => notices.push(message)
  })
  try {
    const boot = createAppBootActions(ports).initializeBoot()
    t.mock.timers.tick(BOOT_LIBRARY_READ_LIMIT_MS)
    await boot
    assert.equal(ports.bootPhase.value, 'ready')
    assert.equal(ports.bootError.value, '')
    assert.equal(ports.loading.value, false)
    assert.ok(notices.some(message => /作品清单读取较慢/.test(message)))
  } finally { t.mock.timers.reset() }
})

function globals(values) {
  const previous = Object.fromEntries(Object.keys(values).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]))
  for (const [key, value] of Object.entries(values)) Object.defineProperty(globalThis, key, { configurable: true, value })
  return () => { for (const [key, descriptor] of Object.entries(previous)) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else Reflect.deleteProperty(globalThis, key) } }
}

test('the opening asks for the studio faces and one painted library frame before it is ready', async () => {
  const ports = bootPorts({ desktop: { app: { platform: 'desktop' } } })
  const seen = []
  const restore = globals({
    requestAnimationFrame: callback => { seen.push('frame:' + ports.bootPhase.value); callback(0); return 1 },
    document: { fonts: { load: spec => { seen.push('font:' + spec); return Promise.resolve([]) }, ready: Promise.resolve() } }
  })
  try {
    await createAppBootActions(ports).initializeBoot()
  } finally { restore() }
  assert.equal(ports.bootPhase.value, 'ready')
  assert.equal(seen.filter(entry => entry.startsWith('font:')).length, 2, 'both first-screen faces are requested during the opening')
  assert.ok(seen.includes('frame:session'), 'the library frame is painted while the opening is still covering it')
})

test('a stuck font load still ends the opening at the font limit', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const ports = bootPorts({ desktop: { app: { platform: 'desktop' } } })
  const restore = globals({ document: { fonts: { load: () => new Promise(() => {}), ready: new Promise(() => {}) } } })
  try {
    const boot = createAppBootActions(ports).initializeBoot()
    // The library read settles first; only then does the opening start waiting for faces.
    await new Promise(setImmediate)
    t.mock.timers.tick(BOOT_FONT_WAIT_LIMIT_MS)
    await boot
    assert.equal(ports.bootPhase.value, 'ready')
    assert.equal(ports.bootError.value, '')
    assert.equal(ports.loading.value, false)
  } finally { restore(); t.mock.timers.reset() }
})

test('font and paint waiting are skipped where the platform cannot provide them', async () => {
  const restore = globals({ document: {} })
  try { assert.equal(await settleBootFonts(), 'skipped', 'a runtime without a font set must not wait') } finally { restore() }
  await afterBootPaint()
})

test('hidden startup never waits on suspended animation frames', async () => {
  const restore = globals({ document: { hidden: true }, requestAnimationFrame: () => { throw new Error('hidden rAF called') } })
  try { await afterBootPaint() } finally { restore() }
})

test('a visible window with suspended animation frames has a bounded paint wait', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const restore = globals({ document: { hidden: false }, requestAnimationFrame: () => 1 })
  try {
    const waiting = afterBootPaint()
    t.mock.timers.tick(BOOT_PAINT_WAIT_LIMIT_MS)
    await waiting
  } finally { restore(); t.mock.timers.reset() }
})
