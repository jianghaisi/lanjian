import { onBeforeUnmount, ref, watch, type Ref } from 'vue'

export type TypewriterOptions = {
  /** Minimum characters revealed per frame; long streams catch up faster than this. */
  charsPerFrame?: number
  /** True when the reveal must be instant (reduced motion, motion off, no rAF). */
  instant?: () => boolean
}

/**
 * One reveal step: keep what is already shown, append a slice of the target, and catch up
 * faster the further behind the stream is. Pure so the behaviour is testable without rAF.
 */
export function typewriterStep(shown: string, target: string, charsPerFrame = 4): string {
  if (!target.startsWith(shown)) return target.slice(0, Math.max(1, charsPerFrame))
  if (shown.length >= target.length) return target
  const remaining = target.length - shown.length
  const step = Math.max(1, charsPerFrame, Math.ceil(remaining / 30))
  return target.slice(0, Math.min(target.length, shown.length + step))
}

/**
 * Reveals `text` progressively. The target may grow while a model keeps streaming, so the
 * reveal keeps following it; new content that does not continue the shown text restarts.
 */
export function useTypewriter(text: Ref<string>, options: TypewriterOptions = {}) {
  const visible = ref('')
  const charsPerFrame = options.charsPerFrame ?? 4
  const animated = typeof requestAnimationFrame === 'function'
  let frame = 0

  function stop() {
    if (frame && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(frame)
    frame = 0
  }

  function finish() {
    stop()
    visible.value = text.value
  }

  function tick() {
    frame = 0
    visible.value = typewriterStep(visible.value, text.value, charsPerFrame)
    if (visible.value.length < text.value.length) frame = requestAnimationFrame(tick)
  }

  function start() {
    if (!animated || options.instant?.()) {
      finish()
      return
    }
    if (!frame) frame = requestAnimationFrame(tick)
  }

  watch(text, start, { immediate: true })
  onBeforeUnmount(stop)
  return { visible, finish, stop }
}
