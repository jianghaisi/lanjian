<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import StudioIcon from '../../../ui/StudioIcon.vue'
import VolumeGenerationControls from './VolumeGenerationControls.vue'
import AnnotatedDocumentEditor from '../../document-review/AnnotatedDocumentEditor.vue'
import UiButton from '../../../ui/UiButton.vue'
import UiAlert from '../../../ui/feedback/UiAlert.vue'
import { useWorkspace } from '../../../app/workspace-context'

/** 纯净大纲编辑器：总纲、卷纲、章纲统一使用同一个无干扰编辑器画布。 */
const workspace = useWorkspace()
const {
  outlineAutosaveError,
  outlineSaveRace,
  expansionOpen,
  outlineMode,
  outlinePlanning,
  selectedVolumeMeta,
  selectedId,
  selectedChapterPosition,
  selectWorkspaceLeaf,
  planningStartState,
  handleTotalOutlineAi,
  planningRunning,
  totalOutline,
  startVolumePlan,
  outlineDocumentLocked,
  outlinePlanningIssue,
  selectedVolume,
  outlineStorageKey,
  volumeOutline,
  chapterOutline,
  outlineComposing,
  openPlanningVolumeCreator,
  createPlanningChapter,
  planningDraft,
  bookProfile,
  planningAdoptionBusy,
  volumeGeneration,
  openPlanningVolumeOutlineAdoption,
  current,
  chapterOutlineDirty,
  assistantPresented,
  editorFocusMode,
  toggleGuidance,
  outlineStorageFeedback,
  planningOutlineDirty,
  outlineStorageDescription,
  openOutlineHistory,
  planningJob,
  planningGenerationPreview,
  saveCurrentOutlineImmediately,
  volumeGenerationControls,
  planningDetailRunning,
  requestPlanningChapterDetail,
  chapterTitle,
  planningDetailGenerationPreview,
  renameOutlineVolume,
  askAiForActiveDocument,
  // 模板里的 ref="outlineEditor" 绑定到本组件 setup 同名 ref
  outlineEditor
} = workspace

const volumeTitleDraft = ref('')
let volumeTitleTimer: ReturnType<typeof setTimeout> | null = null

watch(
  [selectedVolume, () => selectedVolumeMeta.value?.title ?? ''],
  ([nextVol, metaTitle], prev) => {
    const prevVol = prev?.[0]
    if (nextVol !== prevVol) {
      if (volumeTitleTimer) {
        clearTimeout(volumeTitleTimer)
        volumeTitleTimer = null
      }
      volumeTitleDraft.value = String(metaTitle || '')
      return
    }
    if (!volumeTitleTimer) {
      volumeTitleDraft.value = String(metaTitle || '')
    }
  },
  { immediate: true }
)

async function commitVolumeTitleNow() {
  if (volumeTitleTimer) {
    clearTimeout(volumeTitleTimer)
    volumeTitleTimer = null
  }
  const volNo = selectedVolume.value
  const next = volumeTitleDraft.value.trim()
  const cur = String(selectedVolumeMeta.value?.title || '').trim()
  if (!volNo || !next || next === cur) return
  await renameOutlineVolume?.(volNo, next)
}

function onVolumeTitleUpdate(nextValue: string) {
  volumeTitleDraft.value = nextValue
  if (volumeTitleTimer) clearTimeout(volumeTitleTimer)
  volumeTitleTimer = setTimeout(() => {
    volumeTitleTimer = null
    void commitVolumeTitleNow()
  }, 450)
}

async function handleVolumeOutlineSave() {
  await commitVolumeTitleNow()
  await saveCurrentOutlineImmediately()
}

onBeforeUnmount(() => {
  if (volumeTitleTimer) {
    clearTimeout(volumeTitleTimer)
    volumeTitleTimer = null
    void commitVolumeTitleNow()
  }
})

function triggerVolumeOutlineAi() {
  if (planningDraft.value && volumeGenerationControls.value) {
    volumeGenerationControls.value.requestSelected()
    return
  }
  const volNo = selectedVolume.value || 1
  void askAiForActiveDocument?.(
    `请结合本书《总纲.md》与作品定义，起草或深化第 ${volNo} 卷详细卷纲（包含本卷主线目标、阶段冲突与卷末落点）：`
  )
}

function triggerVolumeChaptersAi() {
  const volNo = selectedVolume.value || 1
  if (planningDraft.value) {
    requestPlanningChapterDetail(volNo)
    return
  }
  const perVol = bookProfile.value?.chaptersPerVolume || 30
  void askAiForActiveDocument?.(
    `请结合本书总纲与第 ${volNo} 卷卷纲，按每卷 ${perVol} 章规格规划第 ${volNo} 卷的分章章纲列表：`
  )
}
</script>

<template>
  <UiAlert v-if="outlineAutosaveError" tone="danger" density="compact" :description="outlineAutosaveError" />
  <UiAlert v-if="outlineSaveRace" tone="info" density="compact" :description="outlineSaveRace" />

  <div v-if="outlinePlanningIssue" class="material-source-locked outline-ledger-locked" data-testid="outline-planning-ledger-locked">
    <i>锁</i>
    <div>
      <b>谋篇版本与确认暂时锁定</b>
      <p>总纲、卷纲、章纲原文仍可查看，但在版本账本核对完成前不能保存谋篇或调用 AI 改写。</p>
      <small>原文件没有被改动；请定位 `.webnovel/planning/outline-state.json` 后人工恢复。</small>
    </div>
  </div>

  <section
    v-if="!expansionOpen && ((outlineMode === 'volume' && !selectedVolume) || (outlineMode === 'chapter' && !selectedId))"
    class="planning-empty-editor"
  >
    <button
      type="button"
      class="control-button primary"
      @click="outlineMode === 'volume' ? openPlanningVolumeCreator() : createPlanningChapter()"
    >
      {{ outlineMode === 'volume' ? '新建分卷' : '新建章纲' }}
    </button>
  </section>

  <VolumeGenerationControls
    ref="volumeGenerationControls"
    v-if="!expansionOpen"
    :draft="planningDraft"
    :planned-volumes="bookProfile.plannedVolumes"
    :selected-volume="selectedVolume"
    :mode="outlineMode"
    :disabled="Boolean(outlinePlanningIssue) || planningAdoptionBusy"
    :job="volumeGeneration.job.value"
    :review="volumeGeneration.review.value"
    :busy="volumeGeneration.busy.value"
    :material-index="volumeGeneration.materialIndex.value"
    :estimate="volumeGeneration.estimate.value"
    :occupied-volumes="volumeGeneration.occupiedVolumes.value"
    @prepare="volumeGeneration.prepareAndStart"
    @dismiss="volumeGeneration.review.value = null"
    @start="volumeGeneration.start"
    @cancel="volumeGeneration.cancel"
    @adopt="openPlanningVolumeOutlineAdoption"
    @preparation="selectWorkspaceLeaf('preparation')"
  />

  <AnnotatedDocumentEditor ref="outlineEditor" :assistant-open="assistantPresented" @focus-mode="editorFocusMode = $event" @assistant-toggle="assistantPresented = !assistantPresented" @guidance="toggleGuidance" :save-state="outlineStorageFeedback.saveStatus(outlineStorageKey).pending ? 'saving' : outlineStorageFeedback.saveStatus(outlineStorageKey).error ? 'error' : (outlineMode === 'chapter' ? chapterOutlineDirty : planningOutlineDirty) ? 'dirty' : 'saved'" :save-error-message="outlineStorageFeedback.saveStatus(outlineStorageKey).error" :save-revision="outlineStorageFeedback.saveStatus(outlineStorageKey).revision" :saved-label="outlineStorageDescription.text" :saved-warning="outlineStorageDescription.warning" :work-item-id="current.id" @composition-start="outlineComposing = true" @composition-end="totalOutline = $event; outlineComposing = false" :assistant-field="{ id: 'AppShell.totalOutline', read: () => totalOutline, write: (value: any) => { totalOutline = String(value) } }" v-if="outlineMode === 'total'" v-show="!expansionOpen" :external-history="true" @history="openOutlineHistory" kind="total" document-label="总纲" title-prefix="全书总纲" :document-title="current.title" v-model="totalOutline" :document-key="`${current?.path}:total`" aria-label="全局总纲正文" :document-revision="`第 ${outlinePlanning.totalRevision || '—'} 版`" :preview-content="planningRunning && planningJob?.stage !== 'volumePlan' && planningGenerationPreview?.transport === 'stream' ? planningGenerationPreview.content : null" :read-only="Boolean(outlinePlanningIssue)" placeholder="写下整本书的故事核心、主线冲突、阶段变化与最终结局……" @save="saveCurrentOutlineImmediately" />

  <AnnotatedDocumentEditor ref="outlineEditor" :assistant-open="assistantPresented" @focus-mode="editorFocusMode = $event" @assistant-toggle="assistantPresented = !assistantPresented" @guidance="toggleGuidance" :save-state="outlineStorageFeedback.saveStatus(outlineStorageKey).pending ? 'saving' : outlineStorageFeedback.saveStatus(outlineStorageKey).error ? 'error' : (outlineMode === 'chapter' ? chapterOutlineDirty : planningOutlineDirty) ? 'dirty' : 'saved'" :save-error-message="outlineStorageFeedback.saveStatus(outlineStorageKey).error" :save-revision="outlineStorageFeedback.saveStatus(outlineStorageKey).revision" :saved-label="outlineStorageDescription.text" :saved-warning="outlineStorageDescription.warning" :work-item-id="current.id" @composition-start="outlineComposing = true" @composition-end="volumeOutline = $event; outlineComposing = false" :assistant-field="{ id: 'AppShell.volumeOutline', read: () => volumeOutline, write: (value: any) => { volumeOutline = String(value) } }" v-else-if="outlineMode === 'volume'" v-show="!expansionOpen && selectedVolume" :external-history="true" @history="openOutlineHistory" kind="volume" document-label="卷纲" :title-prefix="'第 ' + selectedVolume + ' 卷'" :document-title="volumeTitleDraft" title-editable title-aria-label="本卷卷名" title-placeholder="填写本卷卷名" @update:document-title="onVolumeTitleUpdate" :legacy-id="selectedVolume" v-model="volumeOutline" :document-key="`${current?.path}:volume:${selectedVolume}`" aria-label="当前卷纲正文" :preview-content="volumeGeneration.job.value?.status === 'running' && volumeGeneration.job.value?.preview?.transport === 'stream' ? volumeGeneration.job.value.preview.content : null" :read-only="Boolean(outlinePlanningIssue) || !selectedVolume" placeholder="写下本卷目标、阶段冲突、事件顺序、人物状态变化和卷末落点……" @save="handleVolumeOutlineSave" />

  <AnnotatedDocumentEditor ref="outlineEditor" :assistant-open="assistantPresented" @focus-mode="editorFocusMode = $event" @assistant-toggle="assistantPresented = !assistantPresented" @guidance="toggleGuidance" :save-state="outlineStorageFeedback.saveStatus(outlineStorageKey).pending ? 'saving' : outlineStorageFeedback.saveStatus(outlineStorageKey).error ? 'error' : (outlineMode === 'chapter' ? chapterOutlineDirty : planningOutlineDirty) ? 'dirty' : 'saved'" :save-error-message="outlineStorageFeedback.saveStatus(outlineStorageKey).error" :save-revision="outlineStorageFeedback.saveStatus(outlineStorageKey).revision" :saved-label="outlineStorageDescription.text" :saved-warning="outlineStorageDescription.warning" :work-item-id="current.id" @composition-start="outlineComposing = true" @composition-end="chapterOutline = $event; outlineComposing = false" :assistant-field="{ id: 'AppShell.chapterOutline', read: () => chapterOutline, write: (value: any) => { chapterOutline = String(value) } }" v-else v-show="!expansionOpen && selectedId" :external-history="true" @history="openOutlineHistory" kind="chapter-outline" document-label="章纲" :title-prefix="'第 ' + selectedChapterPosition + ' 章'" :document-title="chapterTitle || ''" title-editable @update:document-title="chapterTitle = $event" :legacy-id="selectedId" v-model="chapterOutline" :document-key="`${current?.path}:chapter:${selectedId}`" aria-label="当前章纲正文" :preview-content="planningDetailRunning && planningDetailGenerationPreview?.transport === 'stream' ? planningDetailGenerationPreview.content : null" :read-only="outlineDocumentLocked || !selectedId" placeholder="写下本章开场处境、关键剧情节点、人物互动与章末悬念……" @save="saveCurrentOutlineImmediately" />
</template>
