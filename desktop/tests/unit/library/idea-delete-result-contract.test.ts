import assert from 'node:assert/strict'
import test from 'node:test'
import { workspaceDataIpcValueDecoders } from '../../../src/contracts/library/ipc-workspace-data-result-contracts'
import { researchIpcValueDecoders } from '../../../src/contracts/worldbuilding/ipc-research-result-contracts'

test('idea deletion accepts the same { deleted: true } receipt as material deletion', () => {
  for (const [decoders, channel] of [
    [workspaceDataIpcValueDecoders, 'workspace:delete-idea'],
    [researchIpcValueDecoders, 'research:delete-source']
  ] as const) {
    const receipt = { deleted: true }
    assert.equal(decoders[channel]!(receipt, 'result'), receipt)
    assert.throws(() => decoders[channel]!({ deleted: false }, 'result'))
    assert.throws(() => decoders[channel]!(undefined, 'result'))
  }
})