<script setup lang="ts">
import type { LibrarySurface } from '../composables/library-appearance'

withDefaults(defineProps<{ surface: LibrarySurface; depth?: number }>(), { depth: -1 })
</script>

<template>
  <div class="library-surface-layer" :style="{ backgroundColor: surface.color, zIndex: depth }" aria-hidden="true"/>
</template>

<style scoped>
.library-surface-layer{position:absolute;inset:0;overflow:hidden;pointer-events:none;user-select:none}
</style>
