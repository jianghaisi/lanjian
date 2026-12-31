<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import DollyBubbleField from './DollyBubbleField.vue'
import dollyFrames from '../../../assets/floating-studio/dolly-breath-sprites.png'
const props = defineProps<{ title: string; phase: string; steps: { id: string; label: string; detail: string }[]; error?: string; preview?: boolean; reducedMotion?: boolean; quick?: boolean; slow?: boolean }>()
defineEmits<{ cancel: []; retry: [] }>()
const tips = [
  '小技巧：点击顶部目录图标，快速切换创作页面。',
  '小技巧：在作品首页的章节目录里，可以上下翻阅全书。',
  '小技巧：点击上方作品标签，可以切换已打开的作品。',
  '小技巧：点击“我的作品”，可以返回作品库。',
]
// One tip per opening, present from the first frame; a slow phase adds no row.
const tip = tips[Math.floor(Math.random() * tips.length)]
const breathFrame = ref(0)
const framePositions = ['0 0', '100% 0', '0 100%', '100% 100%']
const cancel = ref<HTMLButtonElement>()
const hidden = ref(false)
const index = computed(() => Math.max(0, props.steps.findIndex(step => step.id === props.phase)))
const completed = computed(() => props.phase === 'ready' && !props.error ? props.steps.length : index.value)
const progress = computed(() => props.steps.length ? completed.value / props.steps.length * 100 : 0)
const status = computed(() => props.error ? '多利停下来等一等' : props.phase === 'ready' ? '准备好了，一起进去吧。' : props.steps[index.value]?.label)
const stopped = computed(() => props.reducedMotion || hidden.value || !!props.error)
function visibility() { hidden.value = document.hidden }
onMounted(() => { visibility(); document.addEventListener('visibilitychange', visibility); cancel.value?.focus({ preventScroll: true }) })
onBeforeUnmount(() => document.removeEventListener('visibilitychange', visibility))
</script>
<template>
  <section class="sheep-loading" role="dialog" aria-modal="true" aria-labelledby="workspace-loading-title" data-testid="workspace-loading" :data-loading-phase="phase" :data-loading-quick="quick" :class="{ 'motion-off': stopped, 'has-error': !!error }" @keydown.esc.stop.prevent="$emit('cancel')">
    <header><span class="sheep-brand">岚笺 <small>STORY GARDEN</small></span><button ref="cancel" type="button" data-testid="cancel-workspace-loading" @click="$emit('cancel')">{{ preview ? '关闭预览' : '返回我的作品' }} ↗</button></header>
    <main>
      <p class="sheep-eyebrow">{{ preview ? '动画预览 · 非真实载入' : '让故事，轻轻浮起来。' }}</p>
      <h1 id="workspace-loading-title" :title="title">{{ title }}</h1>
      <div class="sheep-bubble-scene" :style="{ '--progress': progress + '%' }">
        <div class="bubble-dolly" role="img" aria-label="多利鼓起脸颊，吹出粉红色泡泡"><div class="dolly-sprite" :style="{ backgroundImage: 'url(' + dollyFrames + ')', backgroundPosition: framePositions[breathFrame] }" /></div>
        <div class="bubble-progress" role="progressbar" aria-label="作品载入进度" :aria-valuemin="0" :aria-valuemax="steps.length" :aria-valuenow="completed" :aria-valuetext="error || status" :data-completed="completed">
          <div class="bubble-track" aria-hidden="true" />
          <DollyBubbleField :progress="progress" :paused="Boolean(stopped)" :complete="phase === 'ready' && !error" @breath="breathFrame = $event" />
          <span class="bubble-end-spark" aria-hidden="true">✧</span>
        </div>
      </div>
      <div class="sheep-loading-note" role="status" aria-live="polite" aria-atomic="true"><strong>{{ status }}</strong><p>{{ error || steps[index]?.detail }}</p><button v-if="error" type="button" data-testid="workspace-loading-retry" @click="$emit('retry')">重新尝试</button></div>
      <p class="sheep-loading-tip" data-testid="workspace-loading-tip">{{ tip }}</p>
    </main>
    <footer>每一个泡泡，都装着一点新的灵感。</footer>
  </section>
</template>
<style scoped>
.sheep-loading{position:fixed;inset:0;z-index:5000;display:grid;grid-template-rows:auto minmax(0,1fr) auto;overflow:auto;background:radial-gradient(ellipse at 64% 48%,#fce1e480,transparent 50%),radial-gradient(ellipse at 15% 80%,#d6eee859,transparent 42%),var(--surface) url('../../../assets/floating-studio/home-v2/paper-grain.svg');color:var(--ink);font:14px/1.6 var(--sans)}
header,footer{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:22px 4vw}header{border-bottom:1px solid var(--line)}.sheep-brand{font:700 25px var(--serif)}.sheep-brand small{font:10px var(--sans);letter-spacing:.18em;margin-left:14px}button{padding:10px 18px;border:1px solid var(--line);border-radius:30px;background:var(--surface-raised);color:var(--ink);cursor:pointer;font:14px var(--sans)}button:focus-visible{outline:2px solid var(--gold);outline-offset:4px}
main{width:min(1040px,94%);margin:auto;text-align:center;padding:26px 0;box-sizing:border-box}.sheep-eyebrow{color:var(--muted);font-size:13px;letter-spacing:.12em}h1{font:800 clamp(24px,3.5vw,40px)/1.5 'Lanjian Studio Serif',var(--serif);margin:8px auto 0;max-width:900px;overflow-wrap:anywhere}
.sheep-bubble-scene{--dolly-size:clamp(200px,25vw,320px);position:relative;height:var(--dolly-size);margin:10px 14px 0;isolation:isolate}.bubble-dolly{position:absolute;left:0;top:0;width:var(--dolly-size);aspect-ratio:1;z-index:2;filter:drop-shadow(0 12px 9px #80677916)}.dolly-sprite{width:100%;height:100%;background-size:200% 200%;background-repeat:no-repeat}
.bubble-progress{position:absolute;z-index:3;left:calc(var(--dolly-size)*.75);right:24px;top:50%;height:64px;translate:0 -50%}.bubble-track{position:absolute;inset:7px -14px 7px 85px;border-radius:50px;border:1px solid #e2b9bd60;background:linear-gradient(180deg,#f5d6de33,#fffcf445);box-shadow:inset 0 2px 8px #d49aa41a,0 2px 0 #fff9}.bubble-end-spark{position:absolute;right:-30px;top:14px;color:#c08795;font-size:25px}
.sheep-loading-note{margin:0 auto;max-width:640px;padding:8px 24px}.sheep-loading-note strong{font:700 22px var(--serif)}.sheep-loading-note p{color:var(--muted);margin:10px 0 0;overflow-wrap:anywhere}.sheep-loading-note button{margin-top:16px}.has-error .sheep-loading-note p{color:var(--danger)}footer{justify-content:center;font-size:12px;color:var(--muted)}
.sheep-loading-tip{box-sizing:border-box;min-height:24px;line-height:24px;margin:12px auto 0;padding:0 12px;color:var(--muted);font-size:13px}
.motion-off *{animation:none!important;transition:none!important}.motion-off .dolly-sprite{background-position:0 0}@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}.dolly-sprite{background-position:0 0}}
@media(max-width:720px){.sheep-bubble-scene{--dolly-size:190px;margin-inline:0}.bubble-progress{right:18px;height:52px}.bubble-track{inset-block:5px}.sheep-brand small{display:none}main{padding:16px 0}h1{font-size:26px}.sheep-loading-note{padding:12px}.bubble-end-spark{right:-23px}}
@media(max-height:650px){.sheep-bubble-scene{--dolly-size:180px}header,footer{padding-block:12px}main{margin:0 auto;overflow:auto}h1{font-size:26px}}
</style>
