import assert from 'node:assert/strict'
import test from 'node:test'
import { typewriterStep } from '../../../src/renderer/app/composables/use-typewriter'

test('the typewriter reveals a growing stream in order and catches up', () => {
  assert.equal(typewriterStep('', 'abcdef', 2), 'ab')
  assert.equal(typewriterStep('ab', 'abcdef', 2), 'abcd')
  assert.equal(typewriterStep('abcd', 'abcdef', 2), 'abcdef')
  assert.equal(typewriterStep('abcdef', 'abcdef', 2), 'abcdef')
  // A stream that keeps growing is followed without dropping characters.
  let shown = ''
  let target = ''
  for (const chunk of ['第一段。', '第二段。', '第三段。']) {
    target += chunk
    for (let step = 0; step < 40 && shown !== target; step += 1) {
      const next = typewriterStep(shown, target, 2)
      assert.ok(target.startsWith(next), 'revealed text stays a prefix of the stream')
      assert.ok(next.length >= shown.length, 'the reveal never goes backwards')
      shown = next
    }
    assert.equal(shown, target)
  }
  // Unrelated new content restarts the reveal instead of appending garbage.
  assert.equal(typewriterStep('第一段', '完全不同的新内容', 2), '完全')
  // Long streams catch up faster than the minimum step.
  assert.ok(typewriterStep('', 'x'.repeat(300), 2).length > 2)
})
