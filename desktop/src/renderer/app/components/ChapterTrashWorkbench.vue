<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { DeletedChapterSummary } from '../../../contracts'
import StudioIcon from '../../ui/StudioIcon.vue'
import UiButton from '../../ui/UiButton.vue'

const props = defineProps<{
  entries: DeletedChapterSummary[]
  busy: boolean
  orderLocked: boolean
  formatTime: (value: string) => string
}>()
const emit = defineEmits<{
  close: []
  restore: [entry: DeletedChapterSummary]
}>()

const dialog = ref<HTMLDialogElement | null>(null)
const restoreTarget = ref<number | null>(null)
const selected = computed(() => props.entries.find(entry => entry.id === restoreTarget.value) ?? null)

watch(() => props.entries, entries => {
  if (restoreTarget.value !== null && !entries.some(entry => entry.id === restoreTarget.value)) restoreTarget.value = null
}, { deep: true })

function close() {
  if (!props.busy) dialog.value?.close()
}

function preventCancel(event: Event) {
  if (props.busy) event.preventDefault()
}

function restore(entry: DeletedChapterSummary) {
  if (props.busy || props.orderLocked) return
  restoreTarget.value = entry.id
  emit('restore', entry)
}

onMounted(() => { void dialog.value?.showModal() })
onBeforeUnmount(() => { if (dialog.value?.open) dialog.value.close() })
</script>

<template>
  <dialog
    ref="dialog"
    class="chapter-trash-dialog"
    data-testid="chapter-trash-workbench"
    aria-modal="true"
    aria-labelledby="chapter-trash-title"
    @cancel="preventCancel"
    @close="emit('close')"
  >
    <header class="trash-dialog-head">
      <h2 id="chapter-trash-title">回收站</h2>
      <span>{{ entries.length }} 章</span>
      <button type="button" aria-label="关闭回收站" data-testid="close-chapter-trash" :disabled="busy" @click="close">
        <StudioIcon name="close" :size="17" />
      </button>
    </header>

    <div v-if="entries.length" class="trash-dialog-list" data-testid="chapter-trash-list">
      <article v-for="entry in entries" :key="entry.id" class="trash-dialog-row" :data-trash-entry="entry.id">
        <div class="trash-dialog-copy">
          <strong :title="entry.title">{{ entry.title || '未命名章节' }}</strong>
          <small>第 {{ entry.position }} 章 · {{ entry.word_count.toLocaleString('zh-CN') }} 字 · {{ formatTime(entry.deletedAt) }} 删除</small>
        </div>
        <UiButton
          variant="secondary"
          size="sm"
          :data-testid="`restore-deleted-chapter-${entry.id}`"
          :loading="busy && restoreTarget === entry.id"
          :disabled="busy || orderLocked"
          @click="restore(entry)"
        >
          <StudioIcon name="restore" :size="14" />恢复
        </UiButton>
      </article>
    </div>

    <div v-else class="trash-dialog-empty" data-testid="chapter-trash-empty">
      <span>回收站是空的</span>
    </div>

    <footer v-if="orderLocked" class="trash-dialog-foot" role="status">
      章节顺序账本需先核对，暂不能恢复。
    </footer>
  </dialog>
</template>

<style scoped>
.chapter-trash-dialog {
  position: fixed;
  inset: 0;
  width: min(620px, calc(100vw - 40px));
  max-height: min(560px, calc(100dvh - 64px));
  margin: auto;
  padding: 0;
  overflow: hidden;
  border: 1px solid var(--vsc-border-strong, var(--line-strong, #b9ae9b));
  border-radius: 8px;
  background: var(--vsc-bg-editor, var(--surface-raised, #fffdf7));
  color: var(--vsc-fg, var(--ink, #1b211e));
  box-shadow: 0 20px 56px rgba(19, 25, 22, .28);
  font-family: var(--sans, sans-serif);
}
.chapter-trash-dialog::backdrop { background: rgba(15, 19, 17, .38); backdrop-filter: blur(2px); }
.trash-dialog-head { display: flex; align-items: center; gap: 10px; min-height: 40px; padding: 0 10px 0 14px; border-bottom: 1px solid var(--vsc-border, var(--line, #d5cebf)); background: var(--vsc-bg-sidebar, var(--surface, #faf7ef)); }
.trash-dialog-head h2 { flex: 1; margin: 0; font: 600 13.5px/1.3 var(--sans, sans-serif); }
.trash-dialog-head > span { color: var(--muted, #79817b); font-size: 11px; font-variant-numeric: tabular-nums; }
.trash-dialog-head button { display: grid; width: 28px; height: 28px; place-items: center; border: 0; background: transparent; color: var(--muted, #79817b); cursor: pointer; }
.trash-dialog-head button:hover:not(:disabled) { background: color-mix(in srgb, var(--ink) 7%, transparent); color: var(--ink); }
.trash-dialog-head button:focus-visible { outline: 2px solid var(--jade); outline-offset: 1px; }
.trash-dialog-list { max-height: min(500px, calc(100dvh - 120px)); overflow: auto; padding: 6px 14px; }
.trash-dialog-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 48px; padding: 6px 2px; border-bottom: 1px solid var(--line, #d5cebf); }
.trash-dialog-copy { display: grid; min-width: 0; gap: 3px; }
.trash-dialog-copy strong { overflow: hidden; font: 550 13px/1.4 var(--sans, sans-serif); text-overflow: ellipsis; white-space: nowrap; }
.trash-dialog-copy small { color: var(--muted, #79817b); font-size: 10px; line-height: 1.4; }
.trash-dialog-row :deep(.ui-btn) { flex: none; }
.trash-dialog-empty { display: grid; min-height: 112px; place-items: center; color: var(--muted, #79817b); font-size: 12px; }
.trash-dialog-foot { padding: 9px 16px; border-top: 1px solid var(--line, #d5cebf); color: var(--cinnabar, #9f3d30); font-size: 11px; }
@media (max-width: 640px) {
  .chapter-trash-dialog { width: calc(100vw - 24px); max-height: calc(100dvh - 24px); }
  .trash-dialog-row { gap: 6px; }
  .trash-dialog-copy small { white-space: normal; }
}
</style>
