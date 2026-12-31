<script setup lang="ts">
import StudioIcon from '../../../ui/StudioIcon.vue'

// The synopsis is shown in full: no line clamp and no expand / collapse state. When the text
// is taller than the space the card leaves it scrolls inside its own box, so nothing is cut
// away and the resume entry below keeps its place. The parent re-creates this component for
// every book (`:key="project.path"`), so no per-book state is left to reset here.
defineProps<{ synopsis?: string }>()
defineEmits<{ definition: [] }>()
</script>

<template>
  <section class="home-synopsis" aria-labelledby="home-synopsis-title">
    <header>
      <h2 id="home-synopsis-title"><StudioIcon name="definition" :size="22" />作品简介</h2>
      <button type="button" @click="$emit('definition')">编辑简介 <span aria-hidden="true">↗</span></button>
    </header>
    <p v-if="synopsis?.trim()" class="home-synopsis-text" data-testid="home-synopsis">{{ synopsis }}</p>
    <p v-else class="home-reading-empty" data-testid="home-synopsis">还没有作品简介。写下故事的核心设想，让每次创作都有一个起点。</p>
  </section>
</template>

<style scoped>
/* The synopsis is a block inside the paper overview card: it keeps the card's own surface
   and text hierarchy and only adds its heading and its own scroll box. Colours come from
   the --home-* / --jade palette tokens in studio-book-home.css. */
.home-synopsis{position:relative;z-index:1;display:flex;flex:1 1 auto;flex-direction:column;min-width:0;min-height:0;overflow:hidden;color:var(--home-ink)}
.home-synopsis header{display:flex;flex:none;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:2px 10px;min-width:0}
.home-synopsis h2{display:flex;align-items:center;gap:8px;margin:0;font:700 clamp(14px,1.1cqi,17px)/1.4 var(--home-serif);color:var(--home-ink)}
.home-synopsis h2 :deep(svg){width:clamp(16px,1.1cqi,19px);height:clamp(16px,1.1cqi,19px)}
.home-synopsis button{border:0;border-radius:6px;background:none;color:color-mix(in srgb,var(--home-ink) 72%,var(--home-mint));font:13px/1.6 var(--home-sans);cursor:pointer;padding:2px 0;transition:color .18s}
.home-synopsis button:is(:hover,:focus-visible){color:color-mix(in srgb,var(--home-coral) 72%,var(--home-ink));text-decoration:underline;text-underline-offset:3px}
/* The full text: no -webkit-line-clamp, no hidden overflow. It scrolls inside the space the
   card leaves for it, with a palette scrollbar, so long synopses are never cut short. */
.home-synopsis-text{margin:clamp(4px,.6cqi,8px) 0 0;flex:1 1 auto;min-height:0;overflow-y:auto;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:color-mix(in srgb,var(--jade) 34%,transparent) transparent;padding-bottom:1px;white-space:pre-wrap;overflow-wrap:anywhere;font:clamp(13.5px,1.08cqi,17px)/1.72 var(--home-sans);color:var(--home-ink)}
.home-synopsis-text::-webkit-scrollbar{width:8px}
.home-synopsis-text::-webkit-scrollbar-thumb{border-radius:8px;background:color-mix(in srgb,var(--jade) 34%,transparent)}
.home-synopsis-text::-webkit-scrollbar-track{background:transparent}
.home-reading-empty{margin:clamp(4px,.6cqi,8px) 0 0;flex:0 1 auto;min-height:0;overflow-y:auto;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:color-mix(in srgb,var(--jade) 34%,transparent) transparent;color:var(--home-muted);font:clamp(13.5px,1.08cqi,17px)/1.72 var(--home-sans)}
.home-synopsis button:focus-visible{outline:2px solid var(--home-ink);outline-offset:3px}
@media(prefers-reduced-motion:reduce){.home-synopsis button{transition:none}}
</style>
