import assert from 'node:assert/strict'
import test from 'node:test'
import { petalOrbit } from '../../../src/renderer/ui/windows/petal-orbit'
import { paperTabFace } from '../../../src/renderer/ui/windows/paper-tab-plane'

test('whole paper faces and rims stay inside the stage, including first and last leaves', () => {
  for (const [width, height] of [[272, 520], [225, 400], [192, 210], [192, 160]]) {
    for (const count of [1, 4, 6, 13, 24]) for (let focus = 0; focus <= count - 1; focus += .25) {
      const orbit = petalOrbit(width, height, count, focus)
      for (const card of orbit.cards.filter(card => card.visible)) {
        const face = paperTabFace(card.tilt, true)
        const top = card.top + Math.min(0, face.t) / 116 * orbit.cardHeight
        const bottom = card.top + Math.max(120, face.b + 4) / 116 * orbit.cardHeight
        assert.ok(top >= 8, JSON.stringify({ width, height, count, focus, top }))
        assert.ok(bottom <= orbit.stageHeight - 8, JSON.stringify({ width, height, count, focus, bottom, stage: orbit.stageHeight }))
      }
    }
  }
})
test('long lists rotate through a bounded visible set without making the selected leaf smaller', () => {
  const first = petalOrbit(225, 400, 24, 0), last = petalOrbit(225, 400, 24, 23)
  assert.equal(first.overflow, true)
  assert.equal(last.overflow, true)
  assert.equal(first.cards[0].top, last.cards[23].top)
  assert.equal(Math.abs(first.cards[0].rotation), 0)
  assert.equal(last.cards[23].opacity, 1)
  assert.equal(first.cardWidth, petalOrbit(225, 400, 1, 0).cardWidth)
  assert.ok(first.cards.filter(card => card.visible).length < 6)
  const middle = petalOrbit(225, 400, 24, 12)
  assert.ok(middle.cards[11].rotation > 0 && middle.cards[13].rotation < 0)
  assert.ok(middle.cards[12].order > middle.cards[11].order)
  assert.ok(middle.cards[12].edgeStrength > middle.cards[11].edgeStrength)
  assert.ok(middle.cards[11].edgeStrength > middle.cards[10].edgeStrength)
})

test('selecting a short-list leaf does not change any card position or angle', () => {
 const first=petalOrbit(225,650,4,0)
 for (const focus of [1,2,3]) {
  const next=petalOrbit(225,650,4,focus)
  assert.equal(next.overflow,false)
  next.cards.forEach((card,index)=>{
   for (const key of ['top','tilt','x','depth','rotation'] as const) assert.equal(card[key],first.cards[index][key])
  })
 }
})
