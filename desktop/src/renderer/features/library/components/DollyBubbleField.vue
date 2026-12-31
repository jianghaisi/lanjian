<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'

const props = defineProps<{ progress: number; paused: boolean; complete: boolean }>()
const emit = defineEmits<{ breath: [frame: number] }>()
const canvas = ref<HTMLCanvasElement>()
let dispose = () => {}
// Emission, lifespan, drag and a gentle flow field; progress remains an input, never a clock.
onMounted(() => {
  const el = canvas.value!, ctx = el.getContext('2d')
  if (!ctx) return
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  type Bubble = { x: number; y: number; vx: number; vy: number; radius: number; age: number; life: number; seed: number }
  const particles: Bubble[] = []
  const random = (seed: number) => { const n = Math.sin(seed * 127.1 + 311.7) * 43758.5453; return n - Math.floor(n) }
  let frame = 0, time = 0, last = performance.now(), width = 1, height = 1, serial = 0, birth = 0, pose = -1
  let shown = 0, from = 0, target = 0, elapsed = 0, duration = .95, previousCycle = 0
  let disposed = false
  const still = () => props.paused || motion.matches || document.hidden
  function bubble(x: number, y: number, radius: number, opacity: number, seed: number) {
    if (!ctx || radius < .3) return
    ctx.save(); ctx.globalAlpha = opacity
    ctx.translate(x, y); ctx.rotate(Math.sin(time * 1.7 + seed) * .06)
    ctx.scale(1 + Math.sin(time * 2 + seed) * .035, 1 - Math.sin(time * 2 + seed) * .035)
    const fill = ctx.createRadialGradient(-radius * .35, -radius * .4, radius * .05, 0, 0, radius)
    fill.addColorStop(0, '#fff9ed'); fill.addColorStop(.16, '#ffe9f4a8'); fill.addColorStop(.63, '#fca2c372'); fill.addColorStop(.88, '#ed81b58c'); fill.addColorStop(1, '#c9689a94')
    ctx.fillStyle = fill; ctx.beginPath(); ctx.arc(0, 0, radius, 0, Math.PI * 2); ctx.fill()
    ctx.strokeStyle = '#db8db38c'; ctx.lineWidth = .8; ctx.stroke()
    ctx.strokeStyle = '#fffdf3d9'; ctx.lineWidth = Math.max(1, radius * .075); ctx.lineCap = 'round'
    ctx.beginPath(); ctx.arc(0, 0, radius * .77, Math.PI * 1.1, Math.PI * 1.52); ctx.stroke()
    ctx.strokeStyle = '#f8e9b97a'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(0, 0, radius * .8, .16, 1.12); ctx.stroke()
    ctx.restore()
  }
  function draw(now: number) {
    frame = 0
    if (disposed) return
    const frozen = still(), dt = Math.min(Math.max((now - last) / 1000, 0), .04)
    last = now
    const requested = Math.max(0, Math.min(100, props.progress))
    if (requested !== target) { from = shown; target = requested; elapsed = 0; duration = target === 100 ? .72 : .95 }
    if (motion.matches) shown = target
    else if (!frozen) {
      elapsed = Math.min(duration, elapsed + dt)
      const t = elapsed / duration
      shown = from + (target - from) * t * t * (3 - 2 * t)
    }
    const trackWidth = Math.max(1, width - 165), extent = shown / 100 * trackWidth
    if (!frozen) time += dt
    const cycle = (time % 2.6) / 2.6
    const settled = props.complete && Math.abs(shown - 100) < .01
    const nextPose = frozen || settled ? 0 : cycle < .14 ? 0 : cycle < .22 ? 1 : cycle < .68 ? 2 : cycle < .88 ? 3 : 0
    if (pose !== nextPose) { pose = nextPose; emit('breath', pose) }
    ctx!.clearRect(0, 0, width, height)
    const ox = 30, oy = height / 2
    if (frozen || settled) particles.length = 0
    // A continuous cloud of different-sized bubbles, rather than numbered stages.
    if (extent > .5) {
      const count = Math.ceil(trackWidth / 20)
      for (let i = 0; i <= count; i++) {
        const x = i * 20, r = 17 + random(i + 9) * 12, growth = Math.max(0, Math.min(1, (extent - x) / 28))
        bubble(ox + 85 + x, oy + Math.sin(time * 1.35 + i * .85) * 5 + (random(i + 12) - .5) * 16, r * growth, .8 * growth, i)
        if (i % 3 === 1) bubble(ox + 85 + x - 7, oy + 18 + Math.sin(time * 1.9 + i) * 3, r * .44 * growth, .55 * growth, i + 4)
      }
    }
    if (!frozen && !settled && nextPose === 2) {
      birth += dt
      if (cycle >= .44 && previousCycle < .44) {
        serial++; particles.push({ x: 24, y: -2, vx: 70, vy: -30, radius: 26, age: .18, life: 3.4, seed: serial })
      }
      if (cycle > .46 && birth > .17 && particles.length < 30) {
        birth = 0; serial++
        particles.push({ x: 4, y: -2, vx: 75 + random(serial) * 70, vy: -28 - random(serial + 3) * 30, radius: 6 + random(serial + 6) * 11, age: 0, life: 2.3 + random(serial + 2) * 1.1, seed: serial })
      }
      // The first bubble inflates while still attached to Dolly's pursed mouth.
      if (cycle < .44) { const r = 3 + (cycle - .22) / .22 * 23; bubble(ox + r - 2, oy - 2, r, .95, 1) }
    } else birth = 0
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i]; p.age += dt
      const destination = 85 + Math.max(10, extent), remaining = destination - p.x
      p.vx += (remaining * .55 - p.vx * .42) * dt
      p.vy += (Math.sin(time * 2.2 + p.seed) * 22 - p.y * 1.7 - p.vy * .8) * dt
      p.x += p.vx * dt; p.y += p.vy * dt
      const life = Math.max(0, 1 - p.age / p.life), scale = Math.min(1, p.age * 7)
      bubble(ox + p.x, oy + p.y, p.radius * scale, Math.min(1, life * 3), p.seed)
      if (p.age >= p.life || p.x > destination + 20) particles.splice(i, 1)
    }
    el.dataset.liveParticles = String(particles.length)
    el.dataset.drawnProgress = String(Math.round(shown * 100) / 100)
    previousCycle = cycle
    if (!frozen && !settled) frame = requestAnimationFrame(draw)
  }
  function wake() { if (frame) cancelAnimationFrame(frame); frame = 0; last = performance.now(); if (!disposed) draw(last) }
  const resize = new ResizeObserver(() => {
    const size = el.getBoundingClientRect(), ratio = Math.min(devicePixelRatio, 1.5)
    width = size.width; height = size.height; el.width = Math.max(1, Math.round(width * ratio)); el.height = Math.max(1, Math.round(height * ratio))
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0); wake()
  })
  const unwatch = watch(() => [props.progress, props.paused, props.complete], wake)
  resize.observe(el); motion.addEventListener('change', wake); document.addEventListener('visibilitychange', wake)
  dispose = () => { disposed = true; cancelAnimationFrame(frame); resize.disconnect(); unwatch(); particles.length = 0; motion.removeEventListener('change', wake); document.removeEventListener('visibilitychange', wake) }
})
onBeforeUnmount(() => dispose())
</script>
<template><canvas ref="canvas" class="dolly-bubble-field" aria-hidden="true" /></template>
<style scoped>.dolly-bubble-field{position:absolute;inset:-90px -50px -90px -30px;width:calc(100% + 80px);height:calc(100% + 180px);pointer-events:none}</style>
