<script setup lang="ts">
import ManuscriptEditor from './ManuscriptEditor.vue'
import WorkbenchIcon from '../../../ui/WorkbenchIcon.vue'
import ChapterTrashWorkbench from '../../../app/components/ChapterTrashWorkbench.vue'
import { useWorkspace } from '../../../app/workspace-context'

/** 正文编辑器容器：回收站、错误态、CodeMirror 6 正文编辑器与空状态严格四选一互斥挂载。 */
const workspace = useWorkspace()
const {
  workspaceLoadError,
  migrationPreview,
  active,
  closeProject,
  selectedId,
  settlementSourceComposing,
  current,
  chapterTitle,
  chapterContent,
  selectedChapterPosition,
  liveProjectWordCount,
  saveState,
  manuscriptSaveErrorMessage,
  manuscriptConflictView,
  lastSavedAt,
  chapterOrderIssue,
  selectedChapterRecord,
  sqliteStorageStatus,
  assistantPresented,
  chapterPlanning,
  chapterCardSaving,
  writingAgentRunning,
  activeWritingAgentTask,
  saveChapter,
  refreshSavedChapterInfo,
  confirmCurrentChapter,
  backupDraftAndReloadExternal,
  recoverExternalMarkdownMirror,
  openRevisions,
  requestDeleteChapter,
  editorFocusMode,
  openWritingAgentQuickAction,
  openManuscriptSelectionAiMenu,
  updateManuscriptSelection,
  updateManuscriptAnchor,
  markManuscriptAsManualEdit,
  announceManuscriptHistory,
  toggleGuidance,
  chapterTrashOpen,
  chapterTrashEntries,
  busy,
  formatChapterTrashTime,
  restoreDeletedChapter,
  newChapter,
  // 模板里的 ref="manuscriptEditor" 只会绑定到本组件 setup 中的同名 ref；控制器靠它调用 flush / 定位 / 插入。
  manuscriptEditor
} = workspace
</script>

<template>
  <ChapterTrashWorkbench
    v-if="chapterTrashOpen"
    :entries="chapterTrashEntries"
    :busy="busy"
    :order-locked="Boolean(chapterOrderIssue)"
    :format-time="formatChapterTrashTime"
    @close="chapterTrashOpen = false"
    @restore="restoreDeletedChapter"
  />

  <article
    v-else-if="workspaceLoadError"
    class="vsc-editor-empty-state manuscript-load-blocked"
    data-testid="manuscript-load-blocked"
  >
    <div class="vsc-editor-empty-card">
      <WorkbenchIcon name="alert" :size="24" />
      <h2>作品暂时无法读取</h2>
      <p>{{ workspaceLoadError }}。岚笺没有创建空章，也没有改动原稿。</p>
      <div class="vsc-editor-empty-actions">
        <button v-if="migrationPreview" class="vsc-inline-btn" type="button" @click="active = 'settings'">查看项目诊断</button>
        <button class="vsc-inline-btn primary" type="button" @click="closeProject">返回我的作品</button>
      </div>
    </div>
  </article>

  <ManuscriptEditor
    v-else-if="selectedId"
    :key="current.id"
    ref="manuscriptEditor"
    v-model:title="chapterTitle"
    v-model:content="chapterContent"
    :work-item-id="current.id"
    :chapter-id="selectedId"
    :position="selectedChapterPosition"
    :project-word-count="liveProjectWordCount"
    :save-state="saveState"
    :save-error-message="manuscriptSaveErrorMessage"
    :conflict="manuscriptConflictView"
    :last-saved-at="lastSavedAt"
    :read-only="Boolean(chapterOrderIssue)"
    :storage-mode="selectedChapterRecord?.storageMode"
    :text-authority="sqliteStorageStatus?.textAuthority"
    :mirror-status="selectedChapterRecord?.mirrorStatus"
    :assistant-open="assistantPresented"
    :lifecycle-status="chapterPlanning?.lifecycleStatus"
    :has-unconfirmed-changes="chapterPlanning?.hasUnconfirmedChanges"
    :chapter-confirming="chapterCardSaving"
    :chrome-tools="false"
    :preview-content="
      writingAgentRunning && activeWritingAgentTask?.status === 'streaming' && activeWritingAgentTask.chapterId === selectedId
        ? activeWritingAgentTask.partial?.content ?? null
        : null
    "
    @composition-start="settlementSourceComposing = true"
    @composition-end="settlementSourceComposing = false"
    @save="saveChapter"
    @check-saved-info="refreshSavedChapterInfo"
    @confirm="confirmCurrentChapter"
    @recover-conflict="backupDraftAndReloadExternal"
    @recover-mirror="recoverExternalMarkdownMirror"
    @history="openRevisions"
    @delete="requestDeleteChapter"
    @focus-mode="editorFocusMode = $event"
    @assistant-toggle="assistantPresented = !assistantPresented"
    @selection-ai="openWritingAgentQuickAction"
    @selection-ai-menu="openManuscriptSelectionAiMenu"
    @selection-change="updateManuscriptSelection"
    @anchor-change="updateManuscriptAnchor"
    @manual-edit="markManuscriptAsManualEdit"
    @history-restore="announceManuscriptHistory"
    @guidance="toggleGuidance"
  />

  <article v-else class="vsc-editor-empty-state">
    <div class="vsc-editor-empty-card">
      <WorkbenchIcon name="file-md" :size="26" />
      <h2>{{ chapterOrderIssue ? '章序账本需要核对' : '尚未打开章节正文' }}</h2>
      <p>{{ chapterOrderIssue ? '正文文件没有被改动；请先定位并恢复章序账本。' : '新建第一章正文 .md，或从左侧资源管理器选择已有章节。' }}</p>
      <div v-if="!chapterOrderIssue" class="vsc-editor-empty-actions">
        <button class="vsc-inline-btn primary" type="button" @click="newChapter()">
          <WorkbenchIcon name="plus" :size="14" />
          <span>新建第一章</span>
        </button>
      </div>
    </div>
  </article>
</template>
