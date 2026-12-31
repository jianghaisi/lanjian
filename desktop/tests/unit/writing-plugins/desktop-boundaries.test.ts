import test from 'node:test'
import assert from 'node:assert/strict'
import { AppError } from '../../../src/contracts/core/app-error'
import { decodeNoArgs } from '../../../src/contracts/ipc'
import { registerValidatedIpc } from '../../../src/main/platform/ipc/validated-ipc'
import { authorizedPluginIpc } from '../../../src/main/modules/writing-plugins/runtime/authorized-plugin-ipc'

test('plugin registrar checks caller before decoding and withholds results after caller revocation', async () => {
  const handlers = new Map<string, (event: unknown, ...args: unknown[]) => unknown>()
  const event = {}, state = { active: true }; let calls = 0, checks = 0
  const ipc = authorizedPluginIpc({ handle: (channel, listener) => { handlers.set(channel, listener) } }, candidate => {
    checks++
    if (candidate !== event || !state.active) throw new AppError('FEATURE_UNAVAILABLE', '请在应用主窗口管理插件。', { recoverable: true })
  })
  let release!: () => void
  const wait = new Promise<void>(resolve => { release = resolve })
  registerValidatedIpc(ipc, 'writing-plugins:list', decodeNoArgs, async () => { calls++; await wait; return { private: 'withheld' } })
  const invoke = handlers.get('writing-plugins:list')!
  const foreign = await invoke({}, 'bad-argument') as { ok: boolean; error: { code: string } }
  assert.equal(foreign.ok, false); assert.equal(foreign.error.code, 'FEATURE_UNAVAILABLE'); assert.equal(calls, 0)
  const invalid = await invoke(event, 'bad-argument') as { ok: boolean; error: { code: string } }
  assert.equal(invalid.ok, false); assert.equal(invalid.error.code, 'VALIDATION_ERROR'); assert.equal(calls, 0)
  const pending = invoke(event)
  assert.equal(calls, 1)
  state.active = false; release()
  const revoked = await pending as { ok: boolean; error: { code: string }; value?: unknown }
  assert.equal(revoked.ok, false); assert.equal(revoked.error.code, 'FEATURE_UNAVAILABLE'); assert.equal(revoked.value, undefined)
  assert.equal(checks, 5)
})

test('plugin registrar preserves validated success and original error codes', async () => {
  const handlers = new Map<string, (event: unknown, ...args: unknown[]) => unknown>()
  const event = {}, seen: unknown[] = []
  const ipc = authorizedPluginIpc({ handle: (channel, listener) => { handlers.set(channel, listener) } }, value => { seen.push(value); assert.equal(value, event) })
  registerValidatedIpc(ipc, 'writing-plugins:bundled-list', decodeNoArgs, () => ['official'])
  registerValidatedIpc(ipc, 'writing-plugins:market-status', decodeNoArgs, () => { throw new AppError('CONFLICT', '保留原状态。', { recoverable: true }) })
  assert.deepEqual(await handlers.get('writing-plugins:bundled-list')!(event), { ok: true, value: ['official'] })
  const failed = await handlers.get('writing-plugins:market-status')!(event) as { ok: boolean; error: { code: string } }
  assert.equal(failed.ok, false); assert.equal(failed.error.code, 'CONFLICT'); assert.equal(seen.length, 4)
})
