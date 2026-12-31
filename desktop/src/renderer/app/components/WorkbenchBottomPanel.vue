<script setup lang="ts">
import { computed } from 'vue'
import FactReviewPanel from '../../features/review/components/FactReviewPanel.vue'
import ContextFactPackLedger from '../../features/review/components/ContextFactPackLedger.vue'
import TaskCenterPanel from '../../features/assistant/components/TaskCenterPanel.vue'
import WorkbenchIcon from '../../ui/WorkbenchIcon.vue'
import UiDialog from '../../ui/UiDialog.vue'
import UiButton from '../../ui/UiButton.vue'
import UiAlert from '../../ui/feedback/UiAlert.vue'
import { useWorkspace } from '../workspace-context'

const workspace = useWorkspace()
const {
  current,
  workbenchRegistry,
  bottomPanelOpen,
  bottomPanelTab,
  bottomPanelHeight,
  bottomPanelResizing,
  openBottomPanelTab,
  toggleBottomPanel,
  beginBottomPanelResize,
  selectedId,
  chapterTitle,
  busy,
  recheckSavedManuscript,
  consistencyOverview,
  locateConsistencyFinding,
  decideContinuityFinding,
  decidingContinuityFindingId,
  factBatches,
  factReviewBusy,
  contextBudgetPreferences,
  decideFactChanges,
  continueAfterFactReview,
  contextFactPack,
  updateContextEvidencePreference,
  taskCenterItems,
  taskCenterLoading,
  taskCenterBusyId,
  loadTaskCenter,
  handleTaskCenterAction,
  characterStateIssue,
  chapterOrderIssue,
  openChapterCard,
  mirrorLayoutDialogOpen,
  mirrorLayoutPreview,
  mirrorLayoutResult,
  mirrorLayoutLoading,
  mirrorLayoutBusy,
  mirrorLayoutError,
  refreshMirrorLayoutPreview,
  confirmMirrorLayoutMigration
} = workspace

const panelTabs = computed(() => workbenchRegistry?.bottomPanelTabs?.value ?? [])
const activeCustomTab = computed(() =>
  panelTabs.value.find((tab: { id: string; component?: unknown }) => tab.id === bottomPanelTab.value && tab.component)
)

const actualProseFindings = computed(() => {
  const items = consistencyOverview.value?.items ?? []
  const list: Array<{
    key: string
    layerLabel: string
    finding: any
  }> = []
  for (const item of items) {
    if (!Array.isArray(item?.findings)) continue
    for (const [idx, finding] of item.findings.entries()) {
      list.push({
        key: `${item.id}:${finding.findingId || idx}`,
        layerLabel: item.label || '正文核对',
        finding
      })
    }
  }
  return list
})
</script>

<template>
  <div
    v-if="current && bottomPanelOpen"
    class="vsc-bottom-resizer"
    :class="{ 'is-resizing': bottomPanelResizing }"
    role="separator"
    aria-orientation="horizontal"
    aria-label="调整底部面板高度"
    @pointerdown="beginBottomPanelResize"
  />
  <section
    v-if="current && bottomPanelOpen"
    class="vsc-bottom-panel"
    :style="{ height: `${bottomPanelHeight}px` }"
    aria-label="底部审校与上下文账本面板"
    data-testid="vsc-bottom-panel"
  >
    <header class="vsc-bottom-header">
      <div class="vsc-bottom-tabs" role="tablist" aria-label="底部面板标签">
        <button
          v-for="tab in panelTabs"
          :key="tab.id"
          type="button"
          role="tab"
          class="vsc-bottom-tab"
          :class="{ active: bottomPanelTab === tab.id }"
          :aria-selected="bottomPanelTab === tab.id"
          :data-testid="tab.testId"
          @click="openBottomPanelTab(tab.id)"
        >
          <WorkbenchIcon :name="tab.icon" :size="14" />
          <span>{{ tab.label }}</span>
          <b v-if="tab.badge?.()" class="vsc-badge">{{ tab.badge() }}</b>
        </button>
      </div>
      <div class="vsc-bottom-actions">
        <button
          v-if="bottomPanelTab === 'review' && selectedId"
          type="button"
          class="vsc-inline-btn"
          data-testid="open-chapter-card"
          @click="openChapterCard"
        >
          查看本章章卡
        </button>
        <button
          v-if="bottomPanelTab === 'review'"
          type="button"
          class="vsc-inline-btn primary"
          :disabled="busy || !selectedId"
          @click="recheckSavedManuscript"
        >
          <WorkbenchIcon name="refresh" :size="13" />
          <span>检查当前正文</span>
        </button>
        <button
          type="button"
          class="vsc-icon-btn"
          aria-label="收起底部面板"
          title="收起底部面板 (Ctrl+J)"
          @click="toggleBottomPanel(false)"
        >
          <WorkbenchIcon name="close" :size="15" />
        </button>
      </div>
    </header>

    <div class="vsc-bottom-body">
      <component :is="activeCustomTab.component" v-if="activeCustomTab" />

      <div v-else-if="bottomPanelTab === 'review'" class="vsc-bottom-pane" data-testid="bottom-review-pane">
        <UiAlert
          v-if="characterStateIssue"
          tone="locked"
          title="人物状态账本待核对"
          test-id="character-state-ledger-locked"
        >
          正文仍可手写保存；人物连续性、事实包与 AI 正文已锁定，原文件未改动，请定位
          <code>.webnovel/story-state/characters.json</code> 后人工恢复。
        </UiAlert>

        <UiAlert
          v-if="chapterOrderIssue"
          tone="locked"
          title="章节顺序账本待核对"
          test-id="chapter-order-ledger-locked"
        >
          当前只按稳定文件编号列出独立正文；叙事顺序未知，保存、删除、重排、导入和 AI 写作均已暂停，请定位
          <code>.webnovel/manuscript/chapter-order.json</code> 后人工恢复。
        </UiAlert>

        <div v-if="actualProseFindings.length" class="vsc-review-findings-list" data-testid="vsc-review-findings-list">
          <article
            v-for="row in actualProseFindings"
            :key="row.key"
            class="vsc-review-finding-card"
            data-testid="vsc-review-finding-card"
          >
            <header>
              <span class="vsc-review-finding-badge">{{ row.layerLabel }}</span>
              <b>{{ row.finding.title || row.finding.summary || '检测到一致性差异' }}</b>
              <small v-if="row.finding.toChapter">第 {{ row.finding.toChapter }} 章</small>
            </header>
            <p v-if="row.finding.summary && row.finding.title">{{ row.finding.summary }}</p>
            <ul v-if="row.finding.evidence?.length" class="vsc-review-evidence">
              <li v-for="(ev, idx) in row.finding.evidence.slice(0, 3)" :key="idx">{{ ev }}</li>
            </ul>
            <footer>
              <button
                type="button"
                class="vsc-inline-btn"
                :disabled="busy"
                @click="locateConsistencyFinding?.(row.finding)"
              >
                定位原文
              </button>
              <button
                v-if="row.finding.findingId"
                type="button"
                class="vsc-inline-btn"
                :disabled="busy || decidingContinuityFindingId === row.finding.findingId"
                @click="decideContinuityFinding?.(row.finding, 'accepted')"
              >
                列入待改
              </button>
              <button
                v-if="row.finding.findingId"
                type="button"
                class="vsc-inline-btn"
                :disabled="busy || decidingContinuityFindingId === row.finding.findingId"
                @click="decideContinuityFinding?.(row.finding, 'ignored')"
              >
                忽略误报
              </button>
            </footer>
          </article>
        </div>

        <FactReviewPanel
          v-if="factBatches.length"
          :batches="factBatches"
          :busy="factReviewBusy"
          :minimum-importance="contextBudgetPreferences.minimumFactImportance"
          :show-confirmations="contextBudgetPreferences.showFactConfirmations"
          @decide="decideFactChanges"
          @continue-writing="continueAfterFactReview"
        />
        <div
          v-if="!actualProseFindings.length && !factBatches.length && !characterStateIssue && !chapterOrderIssue"
          class="vsc-empty-hint"
          data-testid="bottom-review-clean-empty"
        >
          <WorkbenchIcon name="review" :size="18" />
          <div>
            <b>按需检查正文（不自动拦截写作）</b>
            <p>
              当前章节：{{ chapterTitle || '未选择章节' }}。当前无待处理矛盾或遗漏记录；点击右上角「检查当前正文」，模型将结合详细章纲、纪事计划、设定与已写前文给出附原句依据的核对意见，作者自行决定是否修改。
            </p>
          </div>
        </div>
      </div>

      <div v-else-if="bottomPanelTab === 'facts'" class="vsc-bottom-pane" data-testid="bottom-facts-pane">
        <ContextFactPackLedger
          v-if="contextFactPack"
          :pack="contextFactPack"
          :pinned-evidence-keys="contextBudgetPreferences.pinnedEvidenceKeys"
          :excluded-evidence-keys="contextBudgetPreferences.excludedEvidenceKeys"
          @pin-evidence="updateContextEvidencePreference($event, 'pin')"
          @exclude-evidence="updateContextEvidencePreference($event, 'exclude')"
        />
        <div v-else class="vsc-empty-hint">
          <WorkbenchIcon name="layers" :size="18" />
          <div>
            <b>尚未载入章节上下文事实包</b>
            <p>打开具体章节正文后，这里会展示本次 AI 写作自动装配的设定、纪事计划与近期摘要依据，并支持固定或排除单条证据。</p>
          </div>
        </div>
      </div>

      <div v-else class="vsc-bottom-pane" data-testid="bottom-tasks-pane">
        <TaskCenterPanel
          :items="taskCenterItems"
          :loading="taskCenterLoading"
          :busy-id="taskCenterBusyId"
          @refresh="loadTaskCenter"
          @action="handleTaskCenterAction"
        />
      </div>
    </div>
  </section>

  <UiDialog
    :open="mirrorLayoutDialogOpen"
    title="升级为分卷 .md 镜像目录结构"
    test-id="mirror-layout-migration-dialog"
    @close="!mirrorLayoutBusy && (mirrorLayoutDialogOpen = false)"
  >
    <div class="vsc-migration-dialog">
      <p class="vsc-migration-lead">
        将旧版平铺镜像（<code>大纲/**</code>、<code>正文/第*章*.md</code>）按作品分卷关系重整为
        <code>总纲.md</code>、<code>卷纲/</code>、<code>章纲/第XX卷/</code>、<code>正文/第XX卷/</code>。
        <code>.webnovel/workspace.sqlite</code> 仍为唯一正式数据权威，迁移前自动完整备份且失败自动回滚。
      </p>
      <UiAlert v-if="mirrorLayoutLoading" tone="info" density="compact" description="正在生成零写入路径映射预览…" />
      <UiAlert v-if="mirrorLayoutError" tone="danger" :description="mirrorLayoutError" />
      <UiAlert v-if="mirrorLayoutResult" tone="success" title="分卷 .md 目录迁移已完成">
        共重定位 {{ mirrorLayoutResult.relocatedCount }} 份 `.md` 镜像<template v-if="mirrorLayoutResult.backupRelativeDirectory">，备份位于 <code>{{ mirrorLayoutResult.backupRelativeDirectory }}</code></template>。
      </UiAlert>

      <template v-if="mirrorLayoutPreview">
        <UiAlert
          v-if="mirrorLayoutPreview.conflicts?.length"
          tone="warning"
          title="检测到以下外部修改或路径冲突保护项，已暂停自动迁移："
        >
          <ul class="vsc-migration-blocker-list">
            <li v-for="conflict in mirrorLayoutPreview.conflicts" :key="`${conflict.kind}:${conflict.sourceId}`">
              <code>{{ conflict.fromRelativePath || conflict.toRelativePath }}</code>（{{
                conflict.status === 'external-conflict' ? '存在未同步外部编辑，已保护原文件' : '目标路径存在冲突'
              }}）
            </li>
          </ul>
        </UiAlert>
        <div v-if="mirrorLayoutPreview.items?.length" class="vsc-migration-table-wrap">
          <table class="vsc-migration-table">
            <thead>
              <tr>
                <th>文档</th>
                <th>原相对路径</th>
                <th>新分卷相对路径</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="item in mirrorLayoutPreview.items" :key="`${item.kind}:${item.sourceId}`">
                <td>{{ item.title || item.identityKey }}</td>
                <td><code>{{ item.fromRelativePath || '（尚未物化）' }}</code></td>
                <td><code>{{ item.toRelativePath }}</code></td>
              </tr>
            </tbody>
          </table>
        </div>
        <UiAlert
          v-else-if="!mirrorLayoutPreview.conflicts?.length"
          tone="success"
          density="compact"
          description="当前作品所有 .md 镜像均已符合分卷目录规范，无需迁移。"
        />
      </template>
    </div>
    <template #actions>
      <UiButton
        variant="secondary"
        type="button"
        :disabled="mirrorLayoutLoading || mirrorLayoutBusy"
        @click="refreshMirrorLayoutPreview"
      >
        重新检查
      </UiButton>
      <UiButton
        variant="secondary"
        type="button"
        :disabled="mirrorLayoutBusy"
        @click="mirrorLayoutDialogOpen = false"
      >
        关闭
      </UiButton>
      <UiButton
        v-if="mirrorLayoutPreview?.required"
        variant="primary"
        type="button"
        data-testid="confirm-mirror-layout-migration"
        :disabled="!mirrorLayoutPreview?.canMigrate || mirrorLayoutBusy"
        @click="confirmMirrorLayoutMigration"
      >
        {{ mirrorLayoutBusy ? '正在备份并原子迁移…' : `备份并迁移 (${mirrorLayoutPreview.items?.length ?? 0} 项)` }}
      </UiButton>
    </template>
  </UiDialog>
</template>

<style scoped>
.vsc-review-findings-list {
  display: grid;
  gap: 8px;
  margin-bottom: 10px;
}

.vsc-review-finding-card {
  display: grid;
  gap: 6px;
  padding: 10px 12px;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: 6px;
  background: var(--vsc-bg-sidebar, var(--surface-raised));
  font-size: 12.5px;
}

.vsc-review-finding-card > header {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.vsc-review-finding-badge {
  padding: 1px 7px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--jade) 12%, transparent);
  color: var(--vsc-accent, var(--jade));
  font-size: 11px;
  font-weight: 600;
}

.vsc-review-finding-card > header small {
  margin-left: auto;
  color: var(--vsc-fg-muted, var(--muted));
  font-size: 11px;
}

.vsc-review-finding-card > p {
  margin: 0;
  color: var(--vsc-fg, var(--ink));
  line-height: 1.55;
}

.vsc-review-evidence {
  margin: 0;
  padding-left: 16px;
  color: var(--vsc-fg-muted, var(--muted));
  font-size: 11.5px;
  line-height: 1.5;
}

.vsc-review-finding-card > footer {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  padding-top: 2px;
}
</style>
