<script setup lang="ts">
import { defineAsyncComponent } from 'vue'
import UiDialog from '../../ui/UiDialog.vue'
import UiButton from '../../ui/UiButton.vue'
import UiChoiceDialog from '../../ui/UiChoiceDialog.vue'
import AiTaskDialog from '../../ui/AiTaskDialog.vue'
import PlanningTaskModal from '../../features/planning/components/PlanningTaskModal.vue'
import { useWorkspace } from '../workspace-context'

/** 应用壳层的 AI 任务弹窗：总纲发起、生成方式选择、设定起草与章纲任务进度。 */
const workspace = useWorkspace()
const {
  planningConfigOpen,
  planningRunning,
  planningProgressVisible,
  busy,
  startAutomaticPlanning,
  planningStartError,
  planningOutlineChoiceOpen,
  totalOutlineChoiceOptions,
  chooseTotalOutlineDraft,
  chapterDetailChoice,
  chapterDetailChoiceOptions,
  choosePlanningChapterDetail,
  worldViewChoiceOpen,
  worldViewChoiceOptions,
  chooseWorldViewDraft,
  characterChoiceOpen,
  foundation,
  characterChoiceOptions,
  chooseCharacterDraft,
  foundationSectionProgressVisible,
  foundationTaskTitle,
  foundationTaskDescription,
  foundationTaskView,
  foundationTaskCancelable,
  foundationSectionRunning,
  foundationGenerationPreview,
  cancelFoundationSection,
  closeFoundationSectionProgress,
  dismissFoundationTask,
  handoffFailedFoundationSection,
  foundationSectionDraft,
  foundationTaskSection,
  foundationSectionError,
  acceptFoundationSection,
  discardFoundationSection,
  planningJob,
  volumeGenerationJob,
  volumeGenerationRunning,
  volumeGenerationTaskView,
  volumeGenerationDialogOpen,
  cancelVolumeGeneration,
  closeVolumeGeneration,
  backgroundVolumeGeneration,
  closeVolumePlanDialog,
  cancelAutomaticPlanning,
  recoverFailedPlanningDraft,
  discardFailedPlanningDraft,
  handoffFailedPlanningDraft,
  chapterDetailModalOpen,
  planningDetailJob,
  planningDetailRunning,
  chapterDetailTaskView,
  cancelPlanningChapterDetail
} = workspace
const FoundationSectionCandidate = defineAsyncComponent(() => import('../../features/worldbuilding/components/FoundationSectionCandidate.vue'))
</script>

<template>
<UiDialog :open="planningConfigOpen && !planningRunning && !planningProgressVisible" eyebrow="AI 自动谋篇" title="生成全书总纲" description="将依据本书定义与已保存资料生成总纲；卷名候选单独生成。" test-id="planning-config" close-label="关闭 AI 总纲设置" @close="planningConfigOpen = false">
  <p v-if="planningStartError" class="workspace-action-hint" role="alert">{{ planningStartError }}</p><p>空白总纲会由模型直接生成并保存。开始后可在居中任务窗口查看真实阶段进度、错误并停止任务。</p>
  <template #actions><UiButton variant="secondary" size="sm" type="button" @click="planningConfigOpen = false">关闭</UiButton><UiButton variant="primary" size="sm" type="button" :disabled="busy" data-testid="start-total-outline" @click="startAutomaticPlanning(); planningConfigOpen = false">开始生成</UiButton></template>
</UiDialog>

<UiChoiceDialog :open="planningOutlineChoiceOpen" eyebrow="AI 自动谋篇" title="总纲已有内容，如何生成？" description="直接覆盖会重新起草整篇总纲；根据现有总纲改写会保留关键事实与结构。生成期间的手动修改不会被覆盖。" test-id="planning-outline-choice" :options="totalOutlineChoiceOptions" @choose="chooseTotalOutlineDraft" @cancel="planningOutlineChoiceOpen = false">
  <p>卷名候选不会自动生成，需要你单独发起。</p>
</UiChoiceDialog>

<UiChoiceDialog :open="Boolean(chapterDetailChoice)" eyebrow="AI 生成章纲" :title="chapterDetailChoice ? `第 ${chapterDetailChoice.volume} 卷已有 ${chapterDetailChoice.existing} 章章纲` : ''" description="接着生成只补还没写的章节，已有章纲保持不变；覆盖生成会重新生成整卷。" test-id="chapter-detail-choice" :options="chapterDetailChoiceOptions" @choose="choosePlanningChapterDetail" @cancel="chapterDetailChoice = null">
  <p v-if="chapterDetailChoice">接着生成会从第 {{ chapterDetailChoice.existing + 1 }} 章继续；覆盖生成会从第 1 章重新开始，已生成的部分会被替换。</p>
</UiChoiceDialog>

<UiChoiceDialog :open="worldViewChoiceOpen" title="世界观已有内容，如何起草？" test-id="world-view-generation-dialog" :options="worldViewChoiceOptions" @choose="chooseWorldViewDraft" @cancel="worldViewChoiceOpen = false">
  <p>直接覆盖会重新起草整篇世界观；根据现有世界观改写会保留关键设定并整理补充。生成期间的手动修改不会被覆盖。</p>
</UiChoiceDialog>
<UiChoiceDialog :open="characterChoiceOpen" :title="`已有 ${foundation.characters?.length || 0} 位人物，如何生成？`" test-id="character-generation-dialog" :options="characterChoiceOptions" @choose="chooseCharacterDraft" @cancel="characterChoiceOpen = false">
  <p>覆盖会用新人物替换当前人物列表；保留并新增会保留现有人物，只加入不同姓名的新人物。</p>
</UiChoiceDialog>
<AiTaskDialog :open="foundationSectionProgressVisible" test-id="foundation-section-modal" action-test-id-prefix="foundation-section" :title="foundationTaskTitle" :description="foundationTaskDescription" :view="foundationTaskView" :cancelable="foundationTaskCancelable" :preview="foundationSectionRunning ? foundationGenerationPreview : null" handoff
  @cancel="cancelFoundationSection" @background="closeFoundationSectionProgress" @close="dismissFoundationTask" @handoff="handoffFailedFoundationSection">
  <FoundationSectionCandidate v-if="!foundationSectionError && foundationSectionDraft && foundationSectionDraft.section === foundationTaskSection" :draft="foundationSectionDraft" @accept="acceptFoundationSection" @discard="discardFoundationSection" />
  <template #extra-actions="{ active }"><UiButton v-if="!active && foundationSectionDraft?.section === foundationTaskSection" variant="secondary" size="sm" type="button" data-testid="background-foundation-section" @click="closeFoundationSectionProgress">稍后处理</UiButton></template>
</AiTaskDialog>

<PlanningTaskModal :visible="planningProgressVisible && Boolean(planningJob)" :job="planningProgressVisible ? planningJob : null" :busy="planningRunning" :title="planningJob?.stage === 'volumePlan' ? 'AI 生成卷名' : '生成全书总纲'" :completed-note="planningJob?.stage === 'volumePlan' ? '卷名和本卷大致内容候选已经生成。' : '总纲已经生成并直接保存。'" @close="planningJob?.stage === 'volumePlan' && !planningRunning ? closeVolumePlanDialog() : (planningProgressVisible = false)" @cancel="cancelAutomaticPlanning()" @background="planningProgressVisible = false" @recover="recoverFailedPlanningDraft" @discard="discardFailedPlanningDraft" @handoff-assistant="handoffFailedPlanningDraft" />

<AiTaskDialog :open="volumeGenerationDialogOpen && Boolean(volumeGenerationJob)" test-id="volume-outline-task-modal" action-test-id-prefix="volume-outline-task" title="AI 生成详细卷纲" :description="volumeGenerationRunning ? '任务正在后台逐卷生成；收起弹窗不会停止任务。' : '任务已结束。已完成的卷纲已写入正式卷纲。'" :view="volumeGenerationTaskView" :preview="volumeGenerationJob?.preview" @cancel="cancelVolumeGeneration" @background="backgroundVolumeGeneration" @close="closeVolumeGeneration" />

<AiTaskDialog :open="chapterDetailModalOpen && Boolean(planningDetailJob)" test-id="chapter-detail-task-modal" :title="planningDetailJob?.volume > 0 ? `第 ${planningDetailJob.volume} 卷详细章纲` : '详细章纲任务'" :description="planningDetailRunning ? '任务在后台逐批生成；收起弹窗不会中断。' : '任务已结束，可关闭弹窗查看候选。'" :view="chapterDetailTaskView" :preview="planningDetailJob?.preview"
  @background="chapterDetailModalOpen = false" @close="chapterDetailModalOpen = false" @cancel="cancelPlanningChapterDetail()">
  <details v-if="planningDetailJob?.status === 'failed' && planningDetailJob?.rawResult" class="chapter-detail-raw" data-testid="chapter-detail-raw-result">
    <summary>查看模型原文（{{ planningDetailJob.rawResult.length }} 字）</summary>
    <pre>{{ planningDetailJob.rawResult }}</pre>
  </details>
</AiTaskDialog>
</template>
