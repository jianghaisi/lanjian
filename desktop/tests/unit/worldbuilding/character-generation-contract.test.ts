import assert from 'node:assert/strict'
import test from 'node:test'
import { parseFoundationSectionDraft } from '../../../src/main/modules/planning/application/foundation-draft-service'
import { workspaceConfigIpcValueDecoders } from '../../../src/contracts/library/ipc-workspace-config-result-contracts'

import { createDesktopApi } from '../../../src/contracts/core/create-desktop-api'
import { decodeFoundationSectionArgs } from '../../../src/contracts/worldbuilding/ipc'

test('preload 桥接将世界观起草模式和运行 ID 原样传给 IPC', async () => {
  const calls: unknown[][] = []
  const api = createDesktopApi(async (channel, ...args) => {
    calls.push([channel, ...args])
    return {} as never
  }, {} as any)
  await api.workspace.generateFoundationSection('worldView', 'append', '7c77765a-18b1-46fe-9e1e-d1f38b96b856')
  assert.deepEqual(calls, [[
    'workspace:generate-foundation-section',
    'worldView',
    'append',
    '7c77765a-18b1-46fe-9e1e-d1f38b96b856'
  ]])
})

test('世界观起草允许改写或覆盖，其他设定分块仍拒绝生成方式', () => {
  assert.deepEqual(decodeFoundationSectionArgs(['worldView', 'append']), ['worldView', 'append'])
  assert.deepEqual(decodeFoundationSectionArgs(['worldView', 'replace']), ['worldView', 'replace'])
  assert.deepEqual(decodeFoundationSectionArgs(['characters', 'append']), ['characters', 'append'])
  assert.throws(() => decodeFoundationSectionArgs(['realms', 'append']), /只适用于人物或世界观生成/)
})
test('AI 人物候选通过 IPC 出站校验后可以交给确认界面', () => {
  const draft = parseFoundationSectionDraft(JSON.stringify({
    characters: [{ name: '楚小菲', introduction: '女主角，有自己的决定与边界。' }],
    rationale: '用人物的行动推动开篇冲突。'
  }), 'characters')
  const decoded = workspaceConfigIpcValueDecoders['workspace:generate-foundation-section'](draft, 'result') as typeof draft
  assert.equal(decoded.section, 'characters')
  assert.ok(decoded.characters)
  assert.equal(decoded.characters.length, 1)
  assert.equal(decoded.characters[0].name, '楚小菲')
  assert.ok(decoded.characters[0].id)
})

test('人物候选的无效内容在出站时被拒绝', () => {
  const decode = workspaceConfigIpcValueDecoders['workspace:generate-foundation-section']
  assert.throws(() => decode({ section: 'characters', rationale: '理由', characters: [{ name: '', introduction: '' }] }, 'result'))
})
