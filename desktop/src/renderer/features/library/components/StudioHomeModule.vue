<script setup lang="ts">
import type { WorkspaceNavigationGroup } from '../services/workspace-navigation'
import type { StudioHomeArtwork } from './studio-home-artwork'

defineProps<{ group: WorkspaceNavigationGroup; artwork: StudioHomeArtwork }>()
defineEmits<{ open: [] }>()
</script>

<template>
  <button type="button" class="island-module" :class="[`island-module-${group.id}`]"
    :data-testid="`home-module-${group.id}`" :aria-label="`${group.label}，${group.description}`" @click="$emit('open')">
    <span class="island-module-backing" aria-hidden="true" />
    <span class="island-module-tape" aria-hidden="true" />
    <span class="island-module-recent" aria-hidden="true">本次选择</span>
    <span class="island-module-art-frame"><img class="island-module-illustration" :src="artwork.src" alt="" draggable="false" decoding="async" /></span>
    <span class="island-module-paper">
      <span class="island-module-number" aria-hidden="true">{{ group.sequence }}</span>
      <strong class="island-module-title">{{ group.label }}</strong>
      <span class="island-module-caption">{{ artwork.caption }}</span>
      <span class="island-module-arrow" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M4 12h15m-6-6 6 6-6 6" /></svg></span>
    </span>
  </button>
</template>
