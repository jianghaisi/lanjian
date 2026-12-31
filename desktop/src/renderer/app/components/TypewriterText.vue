<script setup lang="ts">
import { computed } from 'vue'
import { useTypewriter } from '../composables/use-typewriter'

const props = defineProps<{ text: string; caret?: boolean }>()
const target = computed(() => props.text ?? '')

/** Motion off or reduced-motion must show the text at once instead of animating it. */
function prefersInstant() {
  if (typeof window === 'undefined') return true
  if (document.documentElement.dataset.motion === 'off') return true
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

const { visible } = useTypewriter(target, { instant: prefersInstant })
const typing = computed(() => visible.value.length < target.value.length)
</script>

<template>
  <span class="typewriter"><span class="typewriter-text">{{ visible }}</span><i v-if="caret !== false && typing" class="typewriter-caret" aria-hidden="true"></i></span>
</template>

<style scoped>
.typewriter{white-space:pre-wrap;overflow-wrap:anywhere}
.typewriter-caret{display:inline-block;inline-size:.45em;block-size:1em;margin-inline-start:.08em;vertical-align:-.12em;background:currentColor;opacity:.65;animation:typewriter-caret 1s steps(2,start) infinite}
@keyframes typewriter-caret{50%{opacity:0}}
@media(prefers-reduced-motion:reduce){.typewriter-caret{animation:none}}
</style>
