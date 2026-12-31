import { paperTabTilt } from './paper-tab-plane'

/** A bounded fan, not a scroll surface. Room includes the SVG rim and soft shadow. */
export function petalOrbit(width: number, height: number, count: number, focus: number) {
  const inset = 16, gap = 4
  const cardWidth = Math.max(1, width - 28), cardHeight = cardWidth * 112 / 244
  const overflow = count * (cardHeight + gap) - gap + inset * 2 > height
  const stageHeight = Math.max(1, height - (overflow ? 34 : 0))
  const angle = Math.PI / 7
  const stride = cardHeight + 8, fullRadius = stride / Math.sin(angle)
  const available = stageHeight - inset * 2 - cardHeight
  const half = [2, 1].find(n => 2 * Math.sin((n + .35) * angle) * fullRadius <= available) ?? 0
  const fade = half ? .35 : .8, reach = half + fade
  const radius = half ? fullRadius : Math.max(0, available / (2 * Math.sin(reach * angle)))
  const totalHeight = count * (cardHeight + gap) - gap
  const start = Math.max(inset, (stageHeight - totalHeight) / 2)
  const center = stageHeight / 2 - cardHeight / 2
  // Browsing may rotate a long fan. Selecting a visible leaf never moves its focal plane.
  const selectedTop = overflow ? center : start + (count - 1) / 2 * (cardHeight + gap)
  return { overflow, stageHeight, cardWidth, cardHeight, half,
    cards: Array.from({ length: count }, (_, index) => {
      const distance = index - focus, arc = Math.max(-reach, Math.min(reach, distance))
      const top = overflow ? center + Math.sin(arc * angle) * radius : start + index * (cardHeight + gap)
      const opacity = overflow ? Math.max(0, Math.min(1, (reach - Math.abs(distance)) / fade)) : 1
      return { top, tilt: paperTabTilt(top, cardHeight, selectedTop), opacity,
        edgeStrength: Math.max(.22, 1 - Math.abs(distance) * .28),
        x: overflow ? 12 + Math.abs(Math.sin(arc * angle)) * 7 : 12,
        depth: overflow ? -Math.abs(arc) * 18 : 0,
        rotation: overflow ? -arc * 16 : 0,
        order: count + 2 - Math.round(Math.abs(distance)),
        visible: opacity > .01, interactive: opacity > .65 }
    }) }
}
