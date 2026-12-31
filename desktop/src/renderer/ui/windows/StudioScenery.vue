<script setup lang="ts">
import greenhouse from '../../assets/floating-studio/greenhouse.png'
defineProps<{ hero?: boolean }>()
</script>
<template>
  <div class="studio-scenery" :class="{ 'studio-scenery-hero': hero }" aria-hidden="true">
    <div class="studio-sky"/><div class="studio-sunlight"/>
    <img v-if="hero" :src="greenhouse" alt="" draggable="false" decoding="async"/>
    <svg v-else class="studio-botanical" viewBox="0 0 300 600" fill="none">
      <path d="M210-20C80 140 260 270 90 620" stroke="var(--studio-leaf-stem)" stroke-width="3"/>
      <g fill="var(--studio-leaf)">
        <path d="M165 90Q70 75 92 12Q165 18 165 90ZM164 114Q240 45 266 100Q246 158 164 114Z"/>
        <path d="M171 230Q72 210 83 148Q160 150 171 230ZM166 265Q236 175 267 226Q251 283 166 265Z"/>
        <path d="M145 380Q54 355 60 305Q132 301 145 380ZM134 412Q205 330 240 370Q223 430 134 412Z"/>
        <path d="M111 516Q30 471 38 434Q110 438 111 516Z"/>
      </g>
    </svg>
  </div>
</template>
