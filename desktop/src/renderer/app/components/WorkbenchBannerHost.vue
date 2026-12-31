<script setup lang="ts">
import UiBannerStack from '../../ui/feedback/UiBannerStack.vue'
import { useWorkspace } from '../workspace-context'

const workspace = useWorkspace()
const { workbenchRegistry } = workspace
</script>

<template>
  <UiBannerStack
    v-if="workbenchRegistry"
    :banners="workbenchRegistry.activeBanners.value"
    @dismiss="workbenchRegistry.dismissBanner($event)"
  />
</template>
