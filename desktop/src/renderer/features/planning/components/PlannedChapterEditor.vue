<script setup lang="ts">
import { ref } from 'vue'
import AnnotatedDocumentEditor from '../../document-review/AnnotatedDocumentEditor.vue'
import UiAlert from '../../../ui/feedback/UiAlert.vue'
import type { PlannedChapterOutline } from '../../../../contracts/index'
import type { ManuscriptRecoveryDraft } from '../../manuscript/services/manuscript-recovery-store'

type DocumentView = Omit<PlannedChapterOutline, 'mirrorStatus'> & { mirrorStatus?: PlannedChapterOutline['mirrorStatus'] }
const props = defineProps<{
  workItemId: string
  document: DocumentView
  title: string
  content: string
  dirty: boolean
  busy: boolean
  starting: boolean
  error: string
  recovery: ManuscriptRecoveryDraft | null
  recoveryError: string
  assistantOpen?: boolean
  externalHistory?: boolean
}>()
const emit = defineEmits<{
  'update:title': [value: string]
  'update:content': [value: string]
  save: []
  history: []
  start: []
  reload: [checkSavedOnly?: boolean]
  restoreRecovery: []
  discardRecovery: []
  composing: [value: boolean]
  'focus-mode': [value: boolean]
  'assistant-toggle': []
  guidance: [event: MouseEvent]
}>()

const editor = ref<InstanceType<typeof AnnotatedDocumentEditor> | null>(null)
const composing = ref(false)
function setComposing(value: boolean) {
  composing.value = value
  emit('composing', value)
}
function insertTemplate(text: string) {
  return (!props.busy && !composing.value && (editor.value?.insertText(text) || false))
}
defineExpose({
  flush: () => editor.value?.flush(),
  insertText: insertTemplate,
  saveReviewedDraft: (value: { title?: string; content: string }) => editor.value?.saveReviewedDraft(value)
})
</script>

<template>
  <section
    class="planned-chapter-editor"
    :class="{ recovering: Boolean(recovery) }"
    data-testid="planned-chapter-editor"
    aria-label="章纲编辑"
  >
    <UiAlert v-if="recoveryError" tone="danger" density="compact" :description="recoveryError" />
    <UiAlert v-if="error" tone="danger" density="compact" :description="error">
      <template #actions>
        <button class="vsc-inline-btn" type="button" :disabled="busy" @click="emit('save')">重试保存</button>
        <button class="vsc-inline-btn" type="button" data-testid="reload-planned-chapter" :disabled="busy" @click="emit('reload')">
          重新读取
        </button>
      </template>
    </UiAlert>

    <section v-if="recovery" class="planned-recovery" data-testid="planned-outline-recovery" aria-label="章纲恢复对比">
      <header>
        <b>发现尚未保存的章纲草稿</b>
        <p>
          {{
            recovery.baseRevision === document.revision
              ? '正式版本没有变化，可恢复后继续编辑。'
              : '正式章纲已更新，请先对比两份内容；不会自动覆盖。'
          }}
        </p>
      </header>
      <div class="recovery-comparison">
        <section>
          <h3>当前正式章纲 · {{ document.title }}</h3>
          <pre>{{ document.content }}</pre>
        </section>
        <section>
          <h3>未保存草稿 · {{ recovery.title }}</h3>
          <pre>{{ recovery.content }}</pre>
        </section>
      </div>
      <div class="planned-actions">
        <button class="control-button secondary compact" :disabled="busy" data-testid="discard-planned-recovery" @click="emit('discardRecovery')">
          丢弃草稿
        </button>
        <button class="control-button primary compact" :disabled="busy" data-testid="restore-planned-recovery" @click="emit('restoreRecovery')">
          打开草稿
        </button>
      </div>
    </section>

    <AnnotatedDocumentEditor
      v-else
      ref="editor"
      :work-item-id="workItemId"
      kind="chapter-outline"
      :legacy-id="document.chapterId"
      :document-title="title"
      @update:document-title="emit('update:title', $event)"
      title-editable
      title-aria-label="章纲标题"
      document-label="章纲"
      :title-prefix="document.volume ? `第 ${document.volume} 卷 · 章纲` : '章纲'"
      save-button-id="save-planned-chapter"
      :save-state="error ? 'error' : busy ? 'saving' : dirty ? 'dirty' : 'saved'"
      :save-error-message="error"
      :save-disabled="busy || !title.trim()"
      :saved-label="document.mirrorStatus === 'synced' ? '已自动保存' : '章纲已保存'"
      :assistant-open="assistantOpen"
      :external-history="externalHistory" @history="emit('history')"
      @focus-mode="emit('focus-mode', $event)"
      @assistant-toggle="emit('assistant-toggle')"
      @guidance="emit('guidance', $event)"
      :assistant-field="{ id: 'PlannedChapterEditor.content', read: () => content, write: (value: any) => emit('update:content', String(value)) }"
      :model-value="content"
      :read-only="starting"
      :document-key="`planned-chapter:${document.chapterId}`"
      aria-label="章纲正文"
      placeholder="写下本章开场处境、关键剧情节点、人物互动与章末悬念……"
      comfortable-caret
      @update:model-value="emit('update:content', $event)"
      @save="emit('save')"
      @composition-start="setComposing(true)"
      @composition-end="emit('update:content', $event); setComposing(false)"
    />
  </section>
</template>

<style scoped>
.planned-chapter-editor {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-width: 0;
  min-height: 0;
  padding: 0;
  color: var(--ink);
  font-family: var(--sans);
}
.planned-chapter-editor > .annotated-document-editor,
.planned-recovery {
  flex: 1;
  min-height: 0;
}
.planned-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
}
.planned-recovery {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr) auto;
  gap: 14px;
  min-height: 0;
  padding: 14px 18px;
}
.planned-recovery header p {
  font-size: 12.5px;
  color: var(--vsc-fg-muted, var(--ink-soft));
}
.recovery-comparison {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
  min-height: 0;
  overflow: auto;
}
.recovery-comparison section {
  min-width: 0;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: 6px;
  padding: 14px;
  overflow: auto;
}
.recovery-comparison h3 {
  margin: 0 0 10px;
  font: 600 13.5px/1.4 var(--sans);
}
.recovery-comparison pre {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  font: 13.5px/1.75 var(--sans);
  margin: 0;
}
@media (max-width: 900px) {
  .recovery-comparison {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
