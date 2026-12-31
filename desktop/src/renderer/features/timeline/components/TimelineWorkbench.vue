<script setup>
import { isLocalConnection } from '../../../../contracts/models/local-model-contracts'
import WorldMap from '../../world-map/components/WorldMap.vue'
import ChronicleTopBar from './ChronicleTopBar.vue'
import ChronicleEvents from './ChronicleEvents.vue'
import EventMigrationPanel from './EventMigrationPanel.vue'
import StudioIcon from '../../../ui/StudioIcon.vue'
import WorkbenchIcon from '../../../ui/WorkbenchIcon.vue'
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { createEventAutosave, canAutosaveEventRows } from '../composables/create-event-autosave'
import { eventContentFromRow } from '../event-projection-view'
import { useWorkspace } from '../../../app/workspace-context'

const workspace = useWorkspace()
const {
  addTimeline,
  adoptTimelineCandidate,
  archiveTimelineEvent,
  archivedUnifiedEvents,
  approvedEvents,
  busy,
  cancelTimelineCandidates,
  chapterPosition,
  chapters,
  chooseForeshadow,
  chronicleMapLocation,
  closeEventMigration,
  commitEventMigration,
  current,
  discardTimelineCandidate,
  draftPlanChronicle,
  expandedTimelineEntry,
  eventMigrationBusy,
  eventMigrationError,
  eventMigrationState,
  eventProjection,
  foreshadowDraft,
  foreshadowLedger,
  generateTimelineCandidates,
  loadForeshadowLedger,
  moveTimelineEvent,
  migrationReady,
  oneOffConnections,
  openCharacterAtlasChapter,
  openChronicleMap,
  openEventMigration,
  openForeshadowChapter,
  openForeshadows,
  openWorldMapCharacter,
  openWorldMapEvent,
  outlinePlanning,
  planningDraft,
  recordForeshadowAction,
  removeTimelineEvent,
  researchEventsIssue,
  reviewCanonicalEvents,
  restoreTimelineEvent,
  retryEventMirror,
  saveTimeline,
  selectWorkspaceLeaf,
  selectedForeshadow,
  selectedForeshadowActions,
  timeline,
  timelineAiCandidates,
  timelineAiGenerating,
  timelineEntryId,
  timelineMode,
  unifiedEventMode,
  unifiedEventCandidates,
  updateChronicleField,
  updateEventSubjectIds,
  toggleMigrationAcknowledgement,
  worldMapAdopting,
  worldMapBackground,
  worldMapBackgroundError,
  worldMapCandidate,
  worldMapDirty,
  worldMapError,
  worldMapGenerating,
  worldMapGenerationError,
  worldMapLoading,
  worldMapSaveError,
  worldMapSaving,
  worldMapView,
  worldMapWorkspace
} = workspace

// A chapter plan is part of its generated outline, not another approved event to settle.
const chapterPlans = computed(() => (planningDraft.value?.chapterDetails || []).flatMap(volume =>
  volume.chapters.flatMap(chapter => {
    const adopted = planningDraft.value?.adoption?.chapterOutlines?.some(item => item.chapter === chapter.chapter)
    return adopted ? (chapter.plannedEvents || []).map((event, index) => ({
      ...event, id: `${chapter.chapter}:${index}`, chapterId: chapter.chapter, chapterTitle: chapter.title,
      result: event.result || ''
    })) : []
  })
))

const autoSaveError = ref('')
const foreshadowStatusFilter = ref('all')
const foreshadowSearch = ref('')
const foreshadowDescInput = ref(null)

const sortedChapters = computed(() =>
  [...(chapters.value || [])].sort((a, b) => (a.position ?? a.id) - (b.position ?? b.id))
)

const visibleForeshadows = computed(() => {
  const list = foreshadowLedger.value?.foreshadows || []
  const term = foreshadowSearch.value.trim().toLocaleLowerCase()
  return list.filter(item => {
    if (foreshadowStatusFilter.value !== 'all' && item.status !== foreshadowStatusFilter.value) return false
    if (!term) return true
    return String(item.title || '').toLocaleLowerCase().includes(term)
  })
})

function prepareForeshadowQuickAction(action, item = selectedForeshadow.value) {
  if (!item) return
  chooseForeshadow(item)
  foreshadowDraft.value.action = action
  foreshadowDraft.value.foreshadowId = item.id
  foreshadowDescInput.value?.focus?.()
}

function startNewForeshadowPlant() {
  foreshadowDraft.value.action = 'plant'
  foreshadowDraft.value.foreshadowId = ''
  foreshadowDescInput.value?.focus?.()
}
const autosave = createEventAutosave({
  identity: () => `${current.value?.path || ''}:${unifiedEventMode.value}`,
  eligible: eventId => {
    if (!current.value?.path || busy.value || timelineMode.value !== 'events') return false
    const rows = unifiedEventMode.value ? approvedEvents.value : timeline.value
    return canAutosaveEventRows(rows, eventId, unifiedEventMode.value, Boolean(eventProjection.value), eventContentFromRow)
  },
  save: () => saveTimeline({ silent: true }),
  onError: message => { autoSaveError.value = message }
})
function updateEvent(kind, id, field, value) {
  updateChronicleField(kind, id, field, value)
  if (kind === 'direct' || (kind === 'formal' && unifiedEventMode.value)) autosave.changed(id)
}
/** 事件身份改成稳定 ID（PRD R8）：直接写回行上的 subjectIds，保存时只提交 ID。 */
function changeEventSubjectIds(kind, id, subjectIds) {
  updateEventSubjectIds(kind, id, subjectIds)
  if (kind === 'direct' || (kind === 'formal' && unifiedEventMode.value)) autosave.changed(id)
}
function saveNow() {
  autosave.cancel()
  autoSaveError.value = ''
  return saveTimeline()
}
watch(() => current.value?.path, () => { autosave.cancel(); autoSaveError.value = '' }, { flush: 'sync' })
watch(unifiedEventMode, () => { autosave.cancel(); autoSaveError.value = '' }, { flush: 'sync' })
watch(
  () => [timelineMode.value, current.value?.path],
  ([mode]) => {
    if (mode === 'foreshadows') void loadForeshadowLedger?.()
  },
  { immediate: true }
)
onMounted(() => {
  if (timelineMode.value === 'foreshadows') void loadForeshadowLedger?.()
})
onUnmounted(() => autosave.dispose())
</script>
<template>
  <div
    class="timeline-editor timeline-workbench archive-page"
    :class="{ 'world-map-workbench': timelineMode === 'map' }"
  >
    <ChronicleTopBar :mode="timelineMode === 'map' ? 'map' : timelineMode === 'foreshadows' ? 'foreshadows' : 'events'">
      <template #actions>
        <div v-if="timelineMode === 'events'" class="timeline-primary-actions">
          <button v-if="!unifiedEventMode" class="vsc-tl-btn" type="button" data-testid="open-event-migration" title="把旧版分开记录的事件合并成一套，通常只需做一次" :disabled="busy || eventMigrationBusy" @click="openEventMigration">整理旧记录</button>
          <button v-else-if="eventProjection?.mirror && eventProjection.mirror.status !== 'synced'" class="vsc-tl-btn" type="button" data-testid="retry-event-mirror" :disabled="busy || eventMigrationBusy" @click="retryEventMirror">重新同步</button>
          <button
            v-if="timelineAiGenerating"
            class="vsc-tl-btn"
            type="button"
            data-testid="top-cancel-timeline-ai"
            @click="cancelTimelineCandidates"
          >
            <span>停止整理</span>
          </button>
          <template v-else>
            <button
              v-if="unifiedEventMode"
              class="vsc-tl-btn"
              type="button"
              :disabled="busy"
              data-testid="top-draft-plan-chronicle"
              title="根据本书已写好的详细章纲起草计划纪事草稿"
              @click="draftPlanChronicle"
            >
              <WorkbenchIcon name="layers" :size="13" />
              <span>按章纲起草计划</span>
            </button>
            <button
              class="vsc-tl-btn"
              type="button"
              :disabled="busy"
              data-testid="top-generate-timeline"
              title="按作品定义、世界观与总纲提炼候选事件"
              @click="generateTimelineCandidates"
            >
              <WorkbenchIcon name="spark" :size="13" />
              <span>AI 提炼候选</span>
            </button>
          </template>
          <button class="vsc-tl-btn" type="button" data-testid="add-timeline-event" @click="addTimeline">
            <WorkbenchIcon name="plus" :size="13" />
            <span>手动补一条</span>
          </button>
          <button class="vsc-tl-btn primary" type="button" :disabled="busy" @click="saveNow">
            <WorkbenchIcon name="check" :size="13" />
            <span>立即保存</span>
          </button>
        </div>
        <div v-else-if="timelineMode === 'foreshadows'" class="timeline-primary-actions">
          <span class="vsc-foreshadow-summary-pill">
            {{ openForeshadows.length }} 项待回收 · 共 {{ foreshadowLedger.foreshadows.length }} 项
          </span>
          <button class="vsc-tl-btn primary" type="button" data-testid="top-new-foreshadow" @click="startNewForeshadowPlant">
            <WorkbenchIcon name="plus" :size="13" />
            <span>埋设新伏笔</span>
          </button>
        </div>
      </template>
    </ChronicleTopBar>

    <p v-if="timelineMode === 'events' && autoSaveError" class="chronicle-warning" role="alert" data-testid="timeline-autosave-error">{{ autoSaveError }}</p>
    <EventMigrationPanel
      v-if="timelineMode === 'events' && eventMigrationState"
      :state="eventMigrationState"
      :busy="eventMigrationBusy"
      :error="eventMigrationError"
      :ready="migrationReady(eventMigrationState)"
      @close="closeEventMigration"
      @commit="commitEventMigration"
      @page="eventMigrationState.page = $event"
      @acknowledge="toggleMigrationAcknowledgement"
    />
    <p v-else-if="timelineMode === 'events' && eventMigrationError" class="chronicle-warning" role="alert">{{ eventMigrationError }}</p>

    <ChronicleEvents
      v-if="timelineMode === 'events'"
      :key="current.path"
      :formal="approvedEvents"
      :plans="chapterPlans"
      :direct="timeline"
      :candidates="unifiedEventMode ? [...unifiedEventCandidates, ...timelineAiCandidates] : timelineAiCandidates"
      :archived="archivedUnifiedEvents"
      :unified="unifiedEventMode"
      :selected="expandedTimelineEntry"
      :busy="busy"
      :issue="Boolean(researchEventsIssue)"
      :generating="timelineAiGenerating"
      :placements="outlinePlanning.eventChapterPlacements"
      :chapters="chapters"
      @select="(kind, id) => (expandedTimelineEntry = timelineEntryId(kind, id))"
      @update="updateEvent"
      @subject-ids="changeEventSubjectIds"
      @add="addTimeline"
      @generate="generateTimelineCandidates"
      @draft-plan="draftPlanChronicle"
      @stop-generate="cancelTimelineCandidates"
      @save="saveNow"
      @review="reviewCanonicalEvents"
      @map="openChronicleMap"
      @foreshadows="selectWorkspaceLeaf('foreshadows')"
      @chapter="openCharacterAtlasChapter"
      @move="moveTimelineEvent"
      @remove="(kind, index) => { autosave.cancel(); removeTimelineEvent(kind, index) }"
      @archive="archiveTimelineEvent"
      @restore="restoreTimelineEvent"
      @adopt="adoptTimelineCandidate"
      @discard="discardTimelineCandidate"
    />

    <WorldMap
      v-else-if="timelineMode === 'map'"
      :key="current.path"
      :focus-location="chronicleMapLocation"
      :view="worldMapView"
      :loading="worldMapLoading"
      :error="worldMapError"
      :saving="worldMapSaving"
      :save-error="worldMapSaveError"
      :background="worldMapBackground"
      :background-error="worldMapBackgroundError"
      :candidate="worldMapCandidate"
      :generating="worldMapGenerating"
      :adopting="worldMapAdopting"
      :generation-error="worldMapGenerationError"
      :ai-connections="
        oneOffConnections
          .filter((c) => !isLocalConnection(c.id))
          .map(({ id, name, apiKeyConfigured }) => ({ id, name, apiKeyConfigured }))
      "
      @dirty="worldMapDirty = $event"
      @save="worldMapWorkspace.save"
      @retry="worldMapWorkspace.load"
      @generate="worldMapWorkspace.generate"
      @cancel-generation="worldMapWorkspace.cancelGeneration"
      @adopt="worldMapWorkspace.adopt"
      @discard-candidate="worldMapWorkspace.discardCandidate"
      @open-chapter="openCharacterAtlasChapter"
      @open-event="openWorldMapEvent"
      @open-character="openWorldMapCharacter"
    />
    <section
      v-else-if="timelineMode === 'foreshadows'"
      class="timeline-readonly-shell foreshadow-ledger-view"
      data-testid="timeline-foreshadows-view"
    >
      <div class="foreshadow-workbench">
        <aside class="foreshadow-catalog-pane" aria-label="伏笔清单目录">
          <header class="foreshadow-pane-header">
            <b>伏笔清单</b>
            <small>{{ openForeshadows.length }} 待回收 / {{ foreshadowLedger.foreshadows.length }} 总计</small>
          </header>
          <div class="foreshadow-filter-box">
            <input
              v-model="foreshadowSearch"
              type="search"
              class="foreshadow-search-input"
              placeholder="搜索伏笔线索…"
              aria-label="搜索伏笔线索"
            />
            <div class="foreshadow-status-tabs" role="tablist" aria-label="伏笔状态筛选">
              <button type="button" :class="{ active: foreshadowStatusFilter === 'all' }" @click="foreshadowStatusFilter = 'all'">全部</button>
              <button type="button" :class="{ active: foreshadowStatusFilter === 'open' }" @click="foreshadowStatusFilter = 'open'">待回收</button>
              <button type="button" :class="{ active: foreshadowStatusFilter === 'resolved' }" @click="foreshadowStatusFilter = 'resolved'">已回收</button>
              <button type="button" :class="{ active: foreshadowStatusFilter === 'discarded' }" @click="foreshadowStatusFilter = 'discarded'">已废弃</button>
            </div>
          </div>
          <div v-if="visibleForeshadows.length" class="foreshadow-catalog-list">
            <button
              v-for="item in visibleForeshadows"
              :key="item.id"
              type="button"
              class="foreshadow-catalog-item"
              :class="{ selected: selectedForeshadow?.id === item.id }"
              @click="chooseForeshadow(item)"
            >
              <span class="foreshadow-status-dot" :class="`status-${item.status}`" />
              <span class="foreshadow-catalog-title">{{ item.title }}</span>
              <em :class="`status-${item.status}`">{{
                item.status === 'open' ? '待回收' : item.status === 'resolved' ? '已回收' : '已废弃'
              }}</em>
            </button>
          </div>
          <p v-else class="foreshadow-catalog-empty">
            {{ foreshadowLedger.foreshadows.length ? '当前筛选下没有匹配的伏笔。' : '尚无伏笔记录，可在右侧登记第一条线索。' }}
          </p>
        </aside>

        <article v-if="selectedForeshadow" class="foreshadow-sheet">
          <header>
            <div>
              <WorkbenchIcon name="lightbulb" :size="16" />
              <span>
                <small>{{
                  selectedForeshadow.status === 'open'
                    ? '待回收伏笔'
                    : selectedForeshadow.status === 'resolved'
                      ? '已经回收'
                      : '已经废弃'
                }}</small>
                <h3>{{ selectedForeshadow.title }}</h3>
              </span>
            </div>
            <div class="foreshadow-sheet-header-right">
              <div v-if="selectedForeshadow.status === 'open'" class="foreshadow-quick-actions">
                <button type="button" class="vsc-tl-btn" @click="prepareForeshadowQuickAction('advance')">推进线索</button>
                <button type="button" class="vsc-tl-btn primary" @click="prepareForeshadowQuickAction('resolve')">正式回收</button>
                <button type="button" class="vsc-tl-btn" @click="prepareForeshadowQuickAction('discard')">废弃</button>
              </div>
              <em v-else :class="`status-${selectedForeshadow.status}`">{{
                selectedForeshadow.status === 'resolved' ? '已回收' : '已废弃'
              }}</em>
            </div>
          </header>
          <dl>
            <div>
              <dt>埋设章节</dt>
              <dd>
                <button
                  v-if="selectedForeshadow.plantedChapterId"
                  type="button"
                  class="foreshadow-chapter-link"
                  @click="openForeshadowChapter(selectedForeshadow.plantedChapterId)"
                >
                  第 {{ chapterPosition(selectedForeshadow.plantedChapterId) }} 章
                </button>
                <span v-else>未绑定章节</span>
              </dd>
            </div>
            <div>
              <dt>回收章节</dt>
              <dd>
                <button
                  v-if="selectedForeshadow.payoffChapterId"
                  type="button"
                  class="foreshadow-chapter-link"
                  @click="openForeshadowChapter(selectedForeshadow.payoffChapterId)"
                >
                  第 {{ chapterPosition(selectedForeshadow.payoffChapterId) }} 章
                </button>
                <span v-else>尚未回收</span>
              </dd>
            </div>
          </dl>
          <ol class="foreshadow-history">
            <li v-for="item in selectedForeshadowActions" :key="item.id">
              <i>{{
                { plant: '埋', advance: '推', misdirect: '误', resolve: '收', hold: '留', discard: '弃' }[item.action]
              }}</i>
              <div>
                <header>
                  <b>{{
                    {
                      plant: '埋设',
                      advance: '推进',
                      misdirect: '误导',
                      resolve: '回收',
                      hold: '保持',
                      discard: '废弃'
                    }[item.action]
                  }}</b>
                  <span>{{ item.chapterId ? `第 ${chapterPosition(item.chapterId)} 章` : '手动记录' }}</span>
                </header>
                <p>{{ item.description || '没有补充说明' }}</p>
                <small>{{
                  item.sourceType === 'manual'
                    ? '你自己记的'
                    : item.sourceType === 'chapter_draft'
                      ? '从正文整理，采用后记入'
                      : 'AI 整理，采用后记入'
                }}</small>
              </div>
            </li>
          </ol>
        </article>
        <div v-else class="timeline-readonly-empty">
          <WorkbenchIcon name="lightbulb" :size="28" />
          <h3>还没有伏笔记录</h3>
          <p>在右侧写下一条故事线索，后续可随时追加推进、误导或正式回收动作。</p>
        </div>

        <form class="foreshadow-action-form" @submit.prevent="recordForeshadowAction">
          <header><b>记一条伏笔动作</b><small>账目追加保留，可随时追踪来龙去脉</small></header>
          <label
            >动作<select
              v-assist-field="{
                id: 'AppShell.foreshadowDraft.action',
                read: () => foreshadowDraft.action,
                write: (value) => {
                  foreshadowDraft.action = String(value)
                },
                identity: () => foreshadowDraft
              }"
              v-model="foreshadowDraft.action"
            >
              <option value="plant">埋设新伏笔</option>
              <option value="advance">推进 / 强化</option>
              <option value="misdirect">误导读者</option>
              <option value="hold">保持未揭晓</option>
              <option value="resolve">正式回收</option>
              <option value="discard">废弃伏笔</option>
            </select></label
          >
          <label v-if="foreshadowDraft.action === 'plant'"
            >伏笔名称<input
              v-assist-field="{
                id: 'AppShell.foreshadowDraft.title',
                read: () => foreshadowDraft.title,
                write: (value) => {
                  foreshadowDraft.title = String(value)
                },
                identity: () => foreshadowDraft
              }"
              v-model="foreshadowDraft.title"
              maxlength="500"
              placeholder="例如：信封边缘残留海盐"
          /></label>
          <label v-else
            >选择待回收伏笔<select v-model="foreshadowDraft.foreshadowId">
              <option value="">请选择</option>
              <option v-for="item in openForeshadows" :key="item.id" :value="item.id">{{ item.title }}</option>
            </select></label
          >
          <label
            >来源章节（可选）<select v-model="foreshadowDraft.legacyChapterId" data-testid="foreshadow-chapter-select">
              <option value="">不绑定具体章节</option>
              <option v-for="ch in sortedChapters" :key="ch.id" :value="String(ch.position ?? ch.id)">
                第 {{ ch.position ?? ch.id }} 章 · {{ ch.title || '未命名章节' }}
              </option>
            </select></label
          >
          <label
            >动作说明<textarea
              ref="foreshadowDescInput"
              v-assist-field="{
                id: 'AppShell.foreshadowDraft.description',
                read: () => foreshadowDraft.description,
                write: (value) => {
                  foreshadowDraft.description = String(value)
                },
                identity: () => foreshadowDraft
              }"
              v-model="foreshadowDraft.description"
              maxlength="5000"
              placeholder="本章怎样埋设、推进、误导或回收"
            ></textarea>
          </label>
          <button class="vsc-tl-btn primary submit-btn" type="submit" :disabled="busy" data-testid="record-foreshadow-action">
            <StudioIcon name="save" :size="15" />保存这条伏笔
          </button>
        </form>
      </div>
    </section>
  </div>
</template>

<style scoped>
.timeline-workbench {
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: none;
  margin: 0;
  padding: 0;
  min-width: 0;
  min-height: 0;
  height: 100%;
  overflow: hidden;
  background: var(--vsc-bg-editor, var(--surface));
  color: var(--vsc-fg, var(--ink));
  font: 13px/1.55 var(--sans);
}

.timeline-primary-actions {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.vsc-tl-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 28px;
  padding: 0 10px;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: 5px;
  background: var(--vsc-bg-editor, var(--surface));
  color: var(--vsc-fg, var(--ink));
  font: 500 12px/1 var(--sans);
  cursor: pointer;
}

.vsc-tl-btn:hover:not(:disabled) {
  border-color: var(--vsc-accent, var(--jade));
  color: var(--vsc-accent, var(--jade));
}

.vsc-tl-btn.primary {
  background: var(--vsc-accent, var(--jade));
  border-color: var(--vsc-accent, var(--jade));
  color: var(--paper, #fff);
}

.vsc-tl-btn.primary:hover:not(:disabled) {
  color: var(--paper, #fff);
  opacity: 0.92;
}

.vsc-tl-btn.submit-btn {
  height: 32px;
  width: 100%;
}

.vsc-tl-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.vsc-foreshadow-summary-pill {
  padding: 3px 9px;
  border-radius: 999px;
  border: 1px solid var(--vsc-border, var(--line));
  background: var(--vsc-bg-editor, var(--surface));
  color: var(--vsc-fg-muted, var(--muted));
  font-size: 11.5px;
}

.chronicle-warning {
  margin: 8px 14px 0;
  padding: 8px 12px;
  border: 1px solid color-mix(in srgb, var(--cinnabar, #c25744) 40%, var(--vsc-border, var(--line)));
  border-radius: 5px;
  background: color-mix(in srgb, var(--cinnabar, #c25744) 8%, var(--vsc-bg-editor, var(--surface)));
  font-size: 12px;
}

.timeline-workbench :deep(.event-migration-panel) {
  margin: 10px 14px;
  padding: 14px 16px;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: 8px;
  background: var(--vsc-bg-sidebar, var(--surface-raised));
  display: grid;
  gap: 10px;
}

.foreshadow-ledger-view {
  flex: 1 1 auto;
  min-height: 0;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.foreshadow-workbench {
  flex: 1 1 auto;
  min-height: 0;
  display: grid;
  grid-template-columns: 250px minmax(260px, 1fr) 296px;
  overflow: hidden;
}

.foreshadow-filter-box {
  display: grid;
  gap: 6px;
  padding: 8px 10px;
  border-bottom: 1px solid var(--vsc-border, var(--line));
}

.foreshadow-search-input {
  width: 100%;
  box-sizing: border-box;
  height: 28px;
  padding: 0 9px;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: 5px;
  background: var(--vsc-bg-input, var(--surface));
  color: var(--vsc-fg, var(--ink));
  font: 12px var(--sans);
}

.foreshadow-status-tabs {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 4px;
}

.foreshadow-status-tabs > button {
  height: 24px;
  padding: 0 4px;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: 4px;
  background: var(--vsc-bg-editor, var(--surface));
  color: var(--vsc-fg-muted, var(--muted));
  font: 500 11px/1 var(--sans);
  cursor: pointer;
}

.foreshadow-status-tabs > button.active {
  border-color: var(--vsc-accent, var(--jade));
  color: var(--vsc-accent, var(--jade));
  background: color-mix(in srgb, var(--jade) 10%, transparent);
  font-weight: 600;
}

.foreshadow-sheet-header-right {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.foreshadow-quick-actions {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.foreshadow-catalog-pane {
  display: flex;
  flex-direction: column;
  min-height: 0;
  border-right: 1px solid var(--vsc-border, var(--line));
  background: var(--vsc-bg-sidebar, var(--surface-raised));
}

.foreshadow-pane-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 12px;
  border-bottom: 1px solid var(--vsc-border, var(--line));
  font-size: 12.5px;
}

.foreshadow-pane-header small {
  color: var(--vsc-fg-muted, var(--muted));
  font-size: 11px;
}

.foreshadow-catalog-list {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  padding: 8px;
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.foreshadow-catalog-item {
  display: grid;
  grid-template-columns: 8px minmax(0, 1fr) auto;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: 6px;
  background: var(--vsc-bg-editor, var(--surface));
  color: var(--vsc-fg, var(--ink));
  text-align: left;
  cursor: pointer;
}

.foreshadow-catalog-item.selected {
  border-color: var(--vsc-accent, var(--jade));
  background: color-mix(in srgb, var(--jade) 8%, var(--vsc-bg-editor, var(--surface)));
}

.foreshadow-status-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--vsc-accent, var(--jade));
}

.foreshadow-status-dot.status-resolved {
  background: var(--vsc-fg-muted, var(--muted));
}

.foreshadow-status-dot.status-discarded {
  background: var(--cinnabar, #c25744);
}

.foreshadow-catalog-title {
  font-size: 12.5px;
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.foreshadow-catalog-item em,
.foreshadow-sheet > header em {
  font-style: normal;
  font-size: 11px;
  padding: 1px 6px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--jade) 10%, transparent);
  color: var(--vsc-accent, var(--jade));
}

.foreshadow-catalog-empty {
  margin: 0;
  padding: 20px 14px;
  color: var(--vsc-fg-muted, var(--muted));
  font-size: 12px;
  text-align: center;
}

.foreshadow-sheet {
  align-self: stretch !important;
  max-width: none !important;
  width: auto !important;
  margin: 0 !important;
  border: 0 !important;
  border-radius: 0 !important;
  box-shadow: none !important;
  background: var(--vsc-bg-editor, var(--surface)) !important;
  min-height: 0;
  overflow-y: auto;
  padding: 18px 24px 28px !important;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.foreshadow-sheet > header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--vsc-border, var(--line));
}

.foreshadow-sheet > header > div {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  flex: 1 1 220px;
}

.foreshadow-sheet > header small {
  display: block;
  font-size: 11.5px;
  color: var(--vsc-fg-muted, var(--muted));
}

.foreshadow-sheet > header h3 {
  margin: 2px 0 0;
  font: 600 16.5px/1.4 var(--sans) !important;
  white-space: normal !important;
  overflow: visible !important;
  text-overflow: clip !important;
  overflow-wrap: anywhere;
}

.foreshadow-sheet > dl {
  margin: 0;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.foreshadow-sheet > dl > div {
  padding: 10px 12px;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: 6px;
  background: var(--vsc-bg-sidebar, var(--surface-raised));
}

.foreshadow-sheet dt {
  font-size: 11px;
  color: var(--vsc-fg-muted, var(--muted));
  margin-bottom: 4px;
}

.foreshadow-sheet dd {
  margin: 0;
  font-size: 13px;
}

.foreshadow-chapter-link {
  border: 0;
  background: transparent;
  padding: 0;
  color: var(--vsc-accent, var(--jade));
  font: 500 13px var(--sans);
  cursor: pointer;
}

.foreshadow-chapter-link:hover {
  text-decoration: underline;
}

.foreshadow-history {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.foreshadow-history li {
  display: grid;
  grid-template-columns: 24px minmax(0, 1fr);
  gap: 10px;
  padding: 10px 12px;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: 6px;
  background: var(--vsc-bg-sidebar, var(--surface-raised));
}

.foreshadow-history li > i {
  font-style: normal;
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  border-radius: 4px;
  background: color-mix(in srgb, var(--jade) 12%, transparent);
  color: var(--vsc-accent, var(--jade));
  font-size: 11.5px;
  font-weight: 600;
}

.foreshadow-history li header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 12.5px;
}

.foreshadow-history li header span,
.foreshadow-history li small {
  color: var(--vsc-fg-muted, var(--muted));
  font-size: 11.5px;
}

.foreshadow-history li p {
  margin: 4px 0;
  white-space: pre-wrap;
  line-height: 1.6;
}

.timeline-readonly-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 36px 20px;
  text-align: center;
  color: var(--vsc-fg-muted, var(--muted));
}

.timeline-readonly-empty h3 {
  margin: 4px 0 0;
  font: 600 15px/1.4 var(--sans);
  color: var(--vsc-fg, var(--ink));
}

.timeline-readonly-empty p {
  margin: 0;
  max-width: 280px;
  font-size: 12.5px;
}

.foreshadow-action-form {
  min-height: 0;
  overflow-y: auto;
  padding: 14px 16px 24px;
  border-left: 1px solid var(--vsc-border, var(--line));
  background: var(--vsc-bg-sidebar, var(--surface-raised));
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.foreshadow-action-form > header {
  display: grid;
  gap: 2px;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--vsc-border, var(--line));
}

.foreshadow-action-form > header small {
  color: var(--vsc-fg-muted, var(--muted));
  font-size: 11.5px;
}

.foreshadow-action-form > label {
  display: grid;
  gap: 5px;
  font-size: 12px;
  color: var(--vsc-fg-muted, var(--muted));
}

.foreshadow-action-form input,
.foreshadow-action-form select,
.foreshadow-action-form textarea {
  width: 100%;
  box-sizing: border-box;
  padding: 7px 10px;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: 5px;
  background: var(--vsc-bg-input, var(--surface));
  color: var(--vsc-fg, var(--ink));
  font: 12.5px/1.5 var(--sans);
}

.foreshadow-action-form textarea {
  min-height: 92px;
  resize: vertical;
}

@media (max-width: 960px) {
  .foreshadow-workbench {
    grid-template-columns: minmax(0, 1fr);
    overflow-y: auto;
  }
  .foreshadow-catalog-pane {
    border-right: 0;
    border-bottom: 1px solid var(--vsc-border, var(--line));
    max-height: 200px;
  }
  .foreshadow-action-form {
    border-left: 0;
    border-top: 1px solid var(--vsc-border, var(--line));
  }
}
</style>
