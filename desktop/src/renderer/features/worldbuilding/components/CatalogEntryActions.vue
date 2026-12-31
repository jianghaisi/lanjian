<script setup>
import UiButton from '../../../ui/UiButton.vue'
import StudioIcon from '../../../ui/StudioIcon.vue'

defineProps({
  stage: { type: String, required: true, validator: (value) => ['draft', 'saved'].includes(value) },
  createLabel: { type: String, default: '' },
  createTestId: { type: String, default: '' },
  saveTestId: { type: String, default: '' },
  deleteTestId: { type: String, default: '' },
  createDisabled: { type: Boolean, default: false },
  saveDisabled: { type: Boolean, default: false },
  cancelDisabled: { type: Boolean, default: false },
  deleteDisabled: { type: Boolean, default: false }
})
const emit = defineEmits(['cancel', 'save', 'delete'])
</script>

<template>
  <div class="idea-action-group">
    <template v-if="stage === 'draft'">
      <UiButton variant="secondary" size="sm" type="button" :disabled="cancelDisabled" @click="emit('cancel')">取消</UiButton>
      <UiButton variant="primary" size="sm" type="submit" :disabled="createDisabled" :data-testid="createTestId || undefined">
        <StudioIcon name="save" :size="15" />{{ createLabel }}
      </UiButton>
    </template>
    <template v-else>
      <UiButton variant="secondary" size="sm" type="button" :disabled="saveDisabled" :data-testid="saveTestId || undefined" @click="emit('save')">
        <StudioIcon name="save" :size="14" />保存
      </UiButton>
      <UiButton variant="danger" size="sm" type="button" :disabled="deleteDisabled" :data-testid="deleteTestId || undefined" @click="emit('delete')">
        <StudioIcon name="trash" :size="14" />删除
      </UiButton>
    </template>
  </div>
</template>