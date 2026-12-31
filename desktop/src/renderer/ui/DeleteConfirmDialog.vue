<script setup>
import { nextTick, onBeforeUnmount, ref, watch } from 'vue'
import UiButton from './UiButton.vue'

const props = defineProps({
  open: { type: Boolean, default: false },
  title: { type: String, required: true },
  message: { type: String, required: true },
  busy: { type: Boolean, default: false },
  error: { type: String, default: '' },
  testId: { type: String, default: 'delete-confirm-dialog' },
  confirmTestId: { type: String, default: '' }
})
const emit = defineEmits(['cancel', 'confirm'])
const dialog = ref(null)
const returnFocus = ref(null)

function cancel() {
  if (!props.busy) emit('cancel')
}

watch(() => props.open, async (open) => {
  if (open) {
    returnFocus.value = document.activeElement instanceof HTMLElement ? document.activeElement : null
    await nextTick()
    if (!props.open) return
    if (!dialog.value?.open) dialog.value?.showModal()
    dialog.value?.querySelector('[autofocus]')?.focus()
  } else if (dialog.value?.open) {
    dialog.value.close()
  }
}, { flush: 'sync' })

function restoreFocus() {
  if (returnFocus.value?.isConnected && !returnFocus.value.closest('[inert]')) returnFocus.value.focus({ preventScroll: true })
  returnFocus.value = null
}

onBeforeUnmount(() => {
  if (dialog.value?.open) dialog.value.close()
})
</script>

<template>
  <dialog
    ref="dialog"
    class="idea-delete-dialog"
    :aria-labelledby="`${testId}-title`"
    :data-testid="testId"
    @cancel.prevent="cancel"
    @close="restoreFocus"
  >
    <h3 :id="`${testId}-title`">{{ title }}</h3>
    <p>{{ message }}</p>
    <p v-if="error" role="alert" data-testid="delete-confirm-error">{{ error }}</p>
    <footer>
      <UiButton variant="secondary" autofocus type="button" :disabled="busy" @click="cancel">取消</UiButton>
      <UiButton variant="danger" type="button" :loading="busy" :disabled="busy" :data-testid="confirmTestId || undefined" @click="emit('confirm')">{{ busy ? '正在删除…' : '删除' }}</UiButton>
    </footer>
  </dialog>
</template>
