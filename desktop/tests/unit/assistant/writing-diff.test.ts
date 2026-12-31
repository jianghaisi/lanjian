import assert from 'node:assert/strict'
import test from 'node:test'
import { buildStructuredDiff, buildWritingAgentDiff, mergeWritingAgentDiff } from '../../../src/contracts/assistant/writing-diff'

test('builds stable sentence-level change blocks and reconstructs both original and candidate exactly', () => {
  const before = '雨落在旧城。沈砚停下脚步。\n他没有回头。'
  const after = '雨落在旧城。沈砚握紧钥匙。\n他没有回头。'
  const blocks = buildWritingAgentDiff(before, after)
  const changes = blocks.filter((block) => block.kind === 'change')
  assert.equal(changes.length, 1)
  assert.equal(changes[0].before, '沈砚停下脚步。')
  assert.equal(changes[0].after, '沈砚握紧钥匙。')
  assert.equal(mergeWritingAgentDiff(blocks, new Set()), before)
  assert.equal(mergeWritingAgentDiff(blocks, new Set(changes.map((block) => block.id))), after)
})

test('supports partial acceptance across independent semantic changes', () => {
  const before = '第一句。第二句不变。第三句。'
  const after = '第一句已改。第二句不变。第三句也改。'
  const blocks = buildWritingAgentDiff(before, after)
  const changes = blocks.filter((block) => block.kind === 'change')
  assert.equal(changes.length, 2)
  assert.equal(mergeWritingAgentDiff(blocks, new Set([changes[0].id])), '第一句已改。第二句不变。第三句。')
  assert.equal(mergeWritingAgentDiff(blocks, new Set([changes[1].id])), '第一句。第二句不变。第三句也改。')
})

test('falls back to one bounded change block for oversized comparisons', () => {
  const before = Array.from({ length: 501 }, (_, index) => `原句${index}。`).join('')
  const after = Array.from({ length: 501 }, (_, index) => `新句${index}。`).join('')
  const blocks = buildWritingAgentDiff(before, after)
  assert.deepEqual(blocks, [{ id: 'diff-1', kind: 'change', before, after }])
})

test('长设定按行对齐后仍能指出具体改动，而不是整篇一块', () => {
  const lines = Array.from({ length: 40 }, (_, index) => `第 ${index} 条规则：力量来源于契约，代价是记忆。`)
  const changed = [...lines]
  changed[20] = '第 20 条规则：力量来源于血脉，代价是寿命。'
  const before = lines.join('\n')
  const after = changed.join('\n')
  const blocks = buildStructuredDiff(before, after)
  const changes = blocks.filter((block) => block.kind === 'change')
  assert.ok(changes.length >= 1, '至少标出一处变化')
  assert.ok(changes.length < blocks.length, '未变化的行仍是独立块，不会被整篇涂色')
  assert.ok(changes.every((block) => block.before.length < before.length), '每处变化都小于全文')
  assert.equal(mergeWritingAgentDiff(blocks, new Set()), before)
  assert.equal(mergeWritingAgentDiff(blocks, new Set(changes.map((block) => block.id))), after)
})

test('超长文本退化为单个变化块，避免界面卡住', () => {
  const before = Array.from({ length: 1501 }, (_, index) => `行${index}`).join('\n')
  const after = `${before}\n新行`
  const blocks = buildStructuredDiff(before, after)
  assert.deepEqual(blocks, [{ id: 'diff-1', kind: 'change', before, after }])
})
