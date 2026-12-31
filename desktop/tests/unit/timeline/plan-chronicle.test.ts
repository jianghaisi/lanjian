import assert from 'node:assert/strict'
import test from 'node:test'
import {
  existingOutlineScope,
  parsePlanChronicleDrafts,
  planChronicleInstruction
} from '../../../src/renderer/features/timeline/timeline-workbench'

const outlines = [
  { chapterId: 3, position: 3, title: '第三章', content: '' },
  { chapterId: 2, position: 2, title: '第二章', content: '他回到旧城，发现信封。' },
  { chapterId: 1, position: 1, title: '第一章', content: '她在雨里出现。' }
]

test('plan chronicle only drafts chapters that already have outline content', () => {
  const scope = existingOutlineScope(outlines)
  assert.deepEqual(scope.map(item => item.chapterId), [1, 2])
})

test('plan chronicle scope respects the batch limit without requiring a whole volume', () => {
  assert.deepEqual(existingOutlineScope(outlines, 1).map(item => item.chapterId), [1])
})

test('plan chronicle instruction keeps the plan boundary explicit', () => {
  const instruction = planChronicleInstruction(existingOutlineScope(outlines))
  assert.match(instruction, /计划纪事/)
  assert.match(instruction, /不是已经发生的事实/)
  assert.match(instruction, /第一章/)
  assert.doesNotMatch(instruction, /第三章/)
})

test('plan chronicle drafts stay editable candidates rather than saved facts', () => {
  const drafts = parsePlanChronicleDrafts(JSON.stringify([
    { title: '雨夜重逢', time: '第一日', characters: ['林舟', '苏晚'], location: '旧城车站', event: '她提出要一个解释。', result: '' }
  ]))
  assert.equal(drafts.length, 1)
  assert.equal(drafts[0].title, '雨夜重逢')
  assert.equal(drafts[0].location, '旧城车站')
})
