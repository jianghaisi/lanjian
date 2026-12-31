<script setup lang="ts">
import UiBanner from './UiBanner.vue'
import type { BannerItem } from './feedback-types'

defineProps<{
  banners: BannerItem[]
}>()

const emit = defineEmits<{ dismiss: [id: string] }>()
</script>

<template>
  <section
    v-if="banners.length"
    class="ui-banner-stack"
    aria-label="工作区全局通知栏"
    data-testid="ui-banner-stack"
  >
    <UiBanner
      v-for="banner in banners"
      :key="banner.id"
      :tone="banner.tone"
      :title="banner.title"
      :message="banner.message"
      :actions="banner.actions"
      :dismissible="banner.dismissible"
      :test-id="banner.testId || `ui-banner-${banner.id}`"
      @dismiss="banner.onDismiss?.(); emit('dismiss', banner.id)"
    />
  </section>
</template>
