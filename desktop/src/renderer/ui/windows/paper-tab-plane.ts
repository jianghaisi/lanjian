/** Cards share a vanishing point below the selected leaf, like a fan of petals. */
export const PAPER_TAB_DEPTH = .16
export function paperTabTilt(top: number, height: number, selectedTop: number, viewport?: { top: number; height: number }) {
  const desired = selectedTop + height * 1.45
  // A selected item outside a long menu must not pull visible cards into extreme angles.
  const focus = viewport ? Math.max(viewport.top + viewport.height * .35, Math.min(viewport.top + viewport.height * .75, desired)) : desired
  return (focus - top) * PAPER_TAB_DEPTH * 116 / height
}

/** Identical base paper dimensions; the focused face comes slightly forward. */
export function paperTabFace(tilt: number, _active = false) {
  const l = 13, r = 231
  const t = tilt, b = 116 * (1 - PAPER_TAB_DEPTH) + t
  return { l, r, t, b, path: `M ${l+4} 0 L ${r-4} ${t} Q ${r} ${t} ${r} ${t+4} L ${r} ${b-4} Q ${r} ${b} ${r-4} ${b} L ${l+4} 116 Q ${l} 116 ${l} 112 L ${l} 4 Q ${l} 0 ${l+4} 0 Z` }
}

/** Map real DOM type onto the exact four corners of its paper face. */
export function paperTabTextMatrix(tilt: number, active: boolean, width: number, height: number, x: number, y: number) {
  const { l, r, t } = paperTabFace(tilt, active)
  const left = (l + 4) * width / 244, span = (r - l - 8) * width / 244
  const depth = 1 - PAPER_TAB_DEPTH, g = (1 / depth - 1) / span
  const a = 1 / depth, b = t * height / 116 / depth / span, dx = x - left
  return [a-dx*g,b-y*g,0,g,0,1,0,0,0,0,1,0,dx*(a-1-g*dx),dx*(b-y*g),0,1+g*dx]
}
