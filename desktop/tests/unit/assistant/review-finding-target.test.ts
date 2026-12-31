import assert from 'node:assert/strict'
import test from 'node:test'
import { locateFindingTarget, polishFindingInstruction } from '../../../src/renderer/features/assistant/services/review-finding-target'

const draft = '开头一句。她把门推开，屋里没有人。结尾一句。'
const quote = '她把门推开，屋里没有人。'

test('批注引文在正文中唯一时定位成可直接润色的选段', () => {
  const target = locateFindingTarget(draft, quote)
  assert.equal(target.kind, 'located')
  if (target.kind !== 'located') return
  assert.equal(draft.slice(target.selection.start, target.selection.end), quote)
  assert.equal(target.selection.text, quote)
  assert.equal(target.selection.start, draft.indexOf(quote))
})

test('引文前后空白不影响定位，选段仍落在正文的逐字原文上', () => {
  const target = locateFindingTarget(draft, `  ${quote}\n`)
  assert.equal(target.kind, 'located')
  if (target.kind !== 'located') return
  assert.equal(draft.slice(target.selection.start, target.selection.end), quote)
})

test('引文不在正文时不猜位置', () => {
  assert.deepEqual(locateFindingTarget(draft, '这句话不在正文里。'), { kind: 'missing' })
  assert.deepEqual(locateFindingTarget(draft, '   '), { kind: 'missing' })
})

test('引文出现多次时判为歧义，交给作者手动选中', () => {
  assert.deepEqual(locateFindingTarget(`${quote}${quote}`, quote), { kind: 'ambiguous' })
})

test('润色指令只携带批注自身的问题与修改方向', () => {
  const instruction = polishFindingInstruction({ reason: '动作太抽象', correction: '写成可见动作' })
  assert.match(instruction, /动作太抽象/)
  assert.match(instruction, /写成可见动作/)
  assert.match(instruction, /保持原有事实/)
})

test('缺少修改方向时指令仍然可用，不会留下空标题', () => {
  const instruction = polishFindingInstruction({ reason: '节奏拖沓', correction: '  ' })
  assert.match(instruction, /节奏拖沓/)
  assert.doesNotMatch(instruction, /【修改方向】/)
})
