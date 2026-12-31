<script setup lang="ts">
// Keep the existing library entry point while review sheets share the lifecycle.
import DialogTransition from '../../../ui/DialogTransition.vue'
defineOptions({ inheritAttrs: false })
const emit = defineEmits<{ escape: [] }>()
</script>
<template>
  <DialogTransition v-bind="$attrs" @escape="emit('escape')">
    <slot />
  </DialogTransition>
</template>
