<script setup lang="ts">
import AppearanceBackdropSettings from './AppearanceBackdropSettings.vue'
import AppearanceMotionSettings from './AppearanceMotionSettings.vue'
import AppearanceAccentSettings from './AppearanceAccentSettings.vue'
import AppearanceFileSettings from './AppearanceFileSettings.vue'
import type { ThemeChoice } from '../composables/theme-preferences'

defineProps<{ theme: ThemeChoice }>()
defineEmits<{ 'update:theme': [value: ThemeChoice]; save: [] }>()
</script>

<template>
  <div class="appearance-visual" data-testid="appearance-visual-settings">
    <AppearanceBackdropSettings @save="$emit('save')" />
    <AppearanceMotionSettings @save="$emit('save')" />
    <AppearanceAccentSettings @save="$emit('save')" />
    <AppearanceFileSettings :theme="theme" @update:theme="$emit('update:theme', $event)" @save="$emit('save')" />
  </div>
</template>


<style>
.appearance-visual{display:grid;gap:0;container:appearance-settings/inline-size}
.appearance-visual .appearance-block{min-inline-size:0}
.appearance-visual .appearance-block>.appearance-card-heading{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:1rem;margin:0 0 16px;min-inline-size:0}
.appearance-visual .appearance-block>.appearance-card-heading h3{margin:0;min-inline-size:0;border-inline-start:3px solid var(--settings-accent,var(--jade));padding-inline-start:.75rem;color:var(--ink);font:600 var(--form-heading,.875rem)/1.4 var(--sans)}
.appearance-visual .appearance-block>.appearance-card-heading button{min-block-size:var(--form-control-height,2rem);padding:.25rem .75rem;border:1px solid var(--line);border-radius:var(--radius-control,.25rem);background:var(--surface-raised);color:var(--muted);font:500 var(--form-text,.8125rem)/1.4 var(--sans);cursor:pointer}
.appearance-backdrop-summary{margin:.25rem 0 .625rem;color:var(--muted);font:400 var(--form-help,.75rem)/1.5 var(--sans)}
.appearance-backdrop-summary::before{content:'▣';margin-right:.4rem;color:var(--jade)}
.appearance-block>.appearance-card-heading button[aria-pressed=true]{border-color:var(--jade);color:var(--jade)}
.appearance-hint{margin:.5rem 0 0;color:var(--muted);font:400 var(--form-help,.75rem)/1.5 var(--sans)}
.appearance-error{margin:.5rem 0 0;color:var(--danger);font:400 var(--form-help,.75rem)/1.5 var(--sans)}
.appearance-segmented{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:.5rem;margin-block-start:.5rem}
.appearance-segmented>button{display:grid;gap:.125rem;padding:.5rem .625rem;border:1px solid var(--line);background:var(--surface);color:var(--ink);text-align:left;cursor:pointer}
.appearance-segmented>button[aria-checked=true]{border-color:var(--jade);box-shadow:inset 0 -.125rem var(--jade)}
.appearance-segmented b{font:600 var(--form-text,.8125rem)/1.35 var(--sans)}.appearance-segmented small{color:var(--muted);font:400 var(--form-help,.75rem)/1.45 var(--sans)}
.appearance-accent-row{display:flex;flex-wrap:wrap;align-items:center;gap:.5rem;margin-block-start:.625rem}
.appearance-swatch{inline-size:1.75rem;block-size:1.75rem;border:1px solid var(--line);border-radius:50%;cursor:pointer}
.appearance-swatch[aria-pressed=true]{outline:2px solid var(--ink);outline-offset:2px}
.appearance-accent-custom{display:inline-flex;align-items:center;gap:.375rem;color:var(--muted);font:400 var(--form-help,.75rem)/1.4 var(--sans);cursor:pointer}
.appearance-accent-custom input{inline-size:1.75rem;block-size:1.75rem;padding:0;border:1px solid var(--line);background:none;cursor:pointer}
.appearance-accent-value{margin-inline-start:auto;color:var(--muted);font:400 var(--form-help,.75rem)/1.4 var(--sans);font-variant-numeric:tabular-nums}
.appearance-slider{display:grid;grid-template-columns:5.5rem minmax(0,1fr) 4.5rem;align-items:center;gap:.625rem;margin-block-start:.75rem;color:var(--ink);font:400 var(--form-text,.8125rem)/1.45 var(--sans)}
.appearance-slider input{min-inline-size:0;inline-size:100%;accent-color:var(--jade)}
.appearance-slider output{min-inline-size:4.5rem;text-align:end;color:var(--jade);font-size:var(--form-help,.75rem);font-variant-numeric:tabular-nums}
.appearance-slider select{min-inline-size:0;padding:.1875rem .375rem;border:1px solid var(--line);background:var(--surface);color:var(--ink);font:400 var(--form-text,.8125rem)/1.4 var(--sans)}
.appearance-fit{grid-template-columns:5rem minmax(0,1fr)}
.appearance-backdrop-row{display:flex;flex-wrap:wrap;align-items:center;gap:.625rem;margin-block-start:.625rem}
.appearance-backdrop-import{position:relative;display:inline-flex;align-items:center;min-block-size:var(--form-control-height,2rem);padding:.25rem .75rem;border:1px dashed var(--line-strong);border-radius:var(--radius-control,.25rem);color:var(--ink);font:500 var(--form-text,.8125rem)/1.4 var(--sans);cursor:pointer}
.appearance-backdrop-import.busy{opacity:.6;cursor:progress}
.appearance-backdrop-import input{position:absolute;inline-size:1px;block-size:1px;opacity:0}
.appearance-backdrop-thumb{inline-size:4rem;block-size:2.25rem;object-fit:cover;border:1px solid var(--line)}
.appearance-backdrop-remove{min-block-size:var(--form-control-height,2rem);padding:.25rem .75rem;border:1px solid var(--line);border-radius:var(--radius-control,.25rem);background:var(--surface-raised);color:var(--muted);font:500 var(--form-text,.8125rem)/1.4 var(--sans);cursor:pointer}
.appearance-backdrop-remove:hover{border-color:var(--danger);color:var(--danger)}
.appearance-backdrop-state{margin-inline-start:auto;color:var(--muted);font:400 var(--form-help,.75rem)/1.5 var(--sans)}
/* 背景图三个控制（不透明度/模糊/适配）同一行铺开；窄卡再折行，滑杆行保持同一网格。 */
.appearance-backdrop-controls{display:flex;flex-wrap:wrap;align-items:center;gap:0 1.5rem}
.appearance-backdrop-controls .appearance-slider{flex:1 1 15rem;min-inline-size:0}
.appearance-backdrop-controls .appearance-fit{flex:0 1 auto;min-inline-size:11rem}
.appearance-backdrop-controls.muted{opacity:.55}
.appearance-file-row{display:flex;flex-wrap:wrap;align-items:center;gap:.625rem;margin-block-start:.625rem}
.appearance-file-action{position:relative;display:inline-flex;align-items:center;min-block-size:var(--form-control-height,2rem);padding:.25rem .75rem;border:1px solid var(--line);border-radius:var(--radius-control,.25rem);background:var(--surface-raised);color:var(--ink);font:500 var(--form-text,.8125rem)/1.4 var(--sans);cursor:pointer}
.appearance-file-action:focus-within{outline:2px solid var(--focus);outline-offset:2px}
.appearance-file-action input{position:absolute;inline-size:1px;block-size:1px;opacity:0}
.appearance-visual :is(input,button,select,label):focus-visible{outline:2px solid var(--focus);outline-offset:2px}
/* 四张外观卡各占整行、纵向排列：「动效强度」与「配色微调」不再并排——
   一行里放两块功能会让每块都变窄，用户要求改回上下排列。 */
@media(max-width:52rem){.appearance-segmented{grid-template-columns:minmax(0,1fr)}}
.appearance-segmented--4{grid-template-columns:repeat(4,minmax(0,1fr))}
.appearance-card-hint{margin:.25rem 0 0;color:var(--muted);font:400 var(--form-help,.75rem)/1.5 var(--sans)}
.appearance-button-hover-preview{display:flex;flex-wrap:wrap;align-items:center;gap:.5rem;margin-block-start:.75rem;padding:.75rem;border:1px dashed var(--line);border-radius:6px;background:var(--surface)}
@media(max-width:64rem){.appearance-segmented--4{grid-template-columns:repeat(2,minmax(0,1fr))}}
</style>
