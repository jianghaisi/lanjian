<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import StudioIcon from '../../../ui/StudioIcon.vue'
import UiButton from '../../../ui/UiButton.vue'
import { timelineEventTitle } from '../timeline-workbench'
import {
  emptyEventSubjectSelection,
  eventSubjectIdsFromSelection,
  eventSubjectOptions,
  eventSubjectSelection,
  eventSubjectSlots,
  toggleEventSubject
} from '../event-subject-refs'

type SubjectIds = { characters: string[]; location: string | null; items: string[]; organizations: string[] }
type Entry = { settlement?: import('../../../../contracts/timeline/prose-event-settlement-contracts').SettlementStatus; subjectIds?: SubjectIds; id: string; title?: string; time: string; characters: string | string[]; location: string; event: string; result: string; phase?: string; chapterId?: number; chapterTitle?: string; _new?: boolean; _unifiedCandidate?: boolean; _planned?: boolean }
type Kind = 'plan' | 'formal' | 'direct' | 'candidate'
type Field = 'title' | 'time' | 'characters' | 'location' | 'event' | 'result'
const props = defineProps<{
  plans?: Entry[]; formal: Entry[]; direct: Entry[]; candidates: Entry[]; archived: Entry[]; selected: string; busy: boolean; issue: boolean; unified: boolean; generating: boolean
  placements: Array<{ eventId: string; chapterId: number }>; chapters: Array<{ id: number; title: string; position?: number }>
}>()
const emit = defineEmits<{
  select: [kind: Kind, id: string]; update: [kind: Kind, id: string, field: Field, value: string]
  subjectIds: [kind: Kind, id: string, subjectIds: SubjectIds | null]
  add: []; generate: []; draftPlan: []; stopGenerate: []; save: []; review: []; map: [location: string]; foreshadows: []; chapter: [id: number]
  move: [kind: Kind, id: string, direction: number]; remove: [kind: Kind, index: number]; archive: [id: string]; restore: [id: string]
  adopt: [item: Entry]; discard: [id: string]
}>()
const query = ref('')
const origin = ref('all')
const editing = ref(false)
const dossierScroll = ref<HTMLElement>()

// 事件四槽位身份：本地草稿随选中事件回填，勾选后立刻按稳定 ID 提交（不写姓名文本）。
type SubjectSelection = { characters: string[]; location: string; items: string[]; organizations: string[] }
const subjectDraft = ref<SubjectSelection>(emptyEventSubjectSelection() as SubjectSelection)
const entities = ref<Array<{ id: string; entityType: string; canonicalName: string; status: string; nameStatus?: string }>>([])
const subjectReady = ref(false)
const subjectSelectionKey = computed(() => `${selectedRow.value?.kind ?? ''}:${selectedRow.value?.item.id ?? ''}`)
const subjectSlots = computed(() => eventSubjectSlots.map(({ slot, label }) => ({
  slot, label, options: eventSubjectOptions(entities.value, subjectDraft.value, slot)
})))
const hasSubjectDraft = computed(() => subjectDraft.value.characters.length > 0)
async function loadSubjectEntities() {
  if (subjectReady.value) return
  const api = window.novelDesktop
  if (!api?.workspace?.listStoryEntities) return
  try {
    entities.value = await api.workspace.listStoryEntities()
    subjectReady.value = true
  } catch {
    // 档案读不到时只展示空列表：身份编辑仍可按历史姓名进行，不伪造候选。
  }
}
function toggleSubject(slot: string, entityId: string) {
  const row = selectedRow.value
  if (!row || !editable.value) return
  const next = toggleEventSubject(subjectDraft.value, slot, entityId)
  subjectDraft.value = next
  emit('subjectIds', row.kind, row.item.id, eventSubjectIdsFromSelection(next))
}
const rows = computed(() => [
  ...(props.plans || []).map(item => ({ kind: 'plan' as Kind, item })),
  ...(!props.issue ? props.formal : []).map(item => ({ kind: 'formal' as Kind, item })),
  ...props.direct.map(item => ({ kind: 'direct' as Kind, item }))
])
const matches = (item: Entry) => [item.title, item.time, item.characters, item.location, item.event, item.result].join(' ').toLocaleLowerCase().includes(query.value.trim().toLocaleLowerCase())
const historical = (item: Entry) => item.settlement && !['current','untracked'].includes(item.settlement.state)
const settlementLabel = (item: Entry) => item.settlement ? ({current:'与正文一致','needs-review':'正文改过，待复核',withdrawn:'正文里已没有',superseded:'旧版本',untracked:'还没和正文比对'})[item.settlement.state] : ''
const visible = computed(() => rows.value.filter(row => (origin.value === 'history' ? historical(row.item) : !historical(row.item) && (origin.value === 'all' || origin.value === row.kind)) && matches(row.item)))
const selectedRow = computed(() => [...rows.value, ...props.candidates.map(item => ({ kind: 'candidate' as Kind, item }))].find(row => `${row.kind}:${row.item.id}` === props.selected) ?? null)
const selectedChapter = computed(() => {
  if (selectedRow.value?.kind === 'plan') return props.chapters.find(item => item.id === selectedRow.value?.item.chapterId) ?? null
  if (selectedRow.value?.kind !== 'formal') return null
  const placement = props.placements.find(item => item.eventId === selectedRow.value?.item.id)
  return props.chapters.find(item => item.id === (selectedRow.value?.item.settlement?.chapterId || placement?.chapterId)) ?? null
})
const activeIndex = computed(() => (selectedRow.value?.kind === 'formal' ? props.formal : props.direct).findIndex(item => item.id === selectedRow.value?.item.id))
const activeLength = computed(() => selectedRow.value?.kind === 'formal' ? props.formal.length : props.direct.length)
const sourceLabel = (kind: Kind, item?: Entry) => kind === 'plan' ? '章纲计划' : kind === 'formal' && item?.phase === 'planned' ? '计划事件' : kind === 'formal' && props.unified ? '既有事件' : ({ formal: '既有事件', direct: '我记的', candidate: item?._planned ? '计划草稿' : 'AI 草稿' })[kind]
const editable = computed(() => (selectedRow.value?.kind === 'candidate' && !selectedRow.value.item._unifiedCandidate)
  || selectedRow.value?.kind === 'direct' || (props.unified && selectedRow.value?.kind === 'formal'))
const characters = (item: Entry) => Array.isArray(item.characters) ? item.characters.join('、') : item.characters
const fields: Array<{ key: Field; label: string; limit: number }> = [
  { key: 'title', label: '事件标题', limit: 200 }, { key: 'time', label: '时间或阶段', limit: 200 },
  { key: 'characters', label: '人物', limit: 1000 }, { key: 'location', label: '地点', limit: 500 }
]
watch(() => props.selected, async () => {
  editing.value = selectedRow.value?.kind === 'candidate' || (editable.value && !selectedRow.value?.item.event)
  await nextTick()
  if (dossierScroll.value) dossierScroll.value.scrollTop = 0
}, { immediate: true })
watch(subjectSelectionKey, () => {
  // 换选事件时按该行自己的 subjectIds 回填；没有 ID 身份就是空选择（历史姓名照样可编辑）。
  subjectDraft.value = (eventSubjectSelection(selectedRow.value?.item.subjectIds ?? null) ?? emptyEventSubjectSelection()) as SubjectSelection
  void loadSubjectEntities()
}, { immediate: true })
function update(field: Field, event: Event) {
  if ('isComposing' in event && event.isComposing) return
  if (!selectedRow.value || !editable.value) return
  emit('update', selectedRow.value.kind, selectedRow.value.item.id, field, (event.target as HTMLInputElement).value)
}
function pick(kind: Kind, id: string) { emit('select', kind, id) }
function fieldBinding(field: Field) {
  return {
    id: `ChronicleEvents.${field}`,
    read: () => selectedRow.value ? field === 'characters' ? characters(selectedRow.value.item) : selectedRow.value.item[field] || '' : '',
    write: (value: string | number | boolean) => { const row = selectedRow.value;if (row && editable.value) emit('update', row.kind, row.item.id, field, String(value)) },
    identity: () => selectedRow.value?.item,
    label: () => `${fields.find(item => item.key === field)?.label || (field === 'event' ? '事件经过' : '结果与后续影响')} · ${selectedRow.value?.item.title || '当前事件'}`,
    available: () => !props.busy && editable.value
  }
}
</script>

<template>
  <section class="chronicle-events" data-testid="chronicle-events">
    <div class="chronicle-list-pane">
      <div class="chronicle-filter"><label><StudioIcon name="search" :size="16"/><input v-assist-field="{ id: 'ChronicleEvents.query', read: () => query, write: value => { query = String(value) } }" v-model="query" class="vsc-bare-search-input" type="search" aria-label="搜索纪事事件" placeholder="搜索事件、人物或地点…" maxlength="200"></label><select v-assist-field="{ id: 'ChronicleEvents.origin', read: () => origin, write: value => { origin = String(value) } }" v-model="origin" aria-label="事件来源"><option value="all">全部</option><option value="plan">章纲计划</option><option value="direct">我记的</option><option value="formal">既有事件</option><option value="history">历史记录</option></select></div>
      <div class="chronicle-list-caption"><span>共 <b>{{ visible.length }}</b> 件事</span><small>按记录顺序</small></div>
      <div v-if="issue" class="chronicle-warning" role="alert" data-testid="timeline-event-ledger-locked">素材事件读取失败，不是没有事件。你自己记的事件仍可编辑。<button type="button" @click="emit('review')">检查素材</button></div>
      <div class="chronicle-list-scroll">
        <section v-if="candidates.length" class="chronicle-candidates" data-testid="timeline-candidate-drawer"><header><b>{{ candidates.some(item => item._planned) ? '计划草稿' : '待处理草稿' }}</b><span>{{ candidates.length }} 条 · 编辑后保存</span></header><button v-for="item in candidates" :key="item.id" type="button" class="chronicle-candidate-row" :aria-pressed="selected === `candidate:${item.id}`" @click="pick('candidate', item.id)"><StudioIcon name="spark" :size="15"/><span>{{ timelineEventTitle(item.event, item.title) }}</span><small>{{ item._planned ? '计划' : '草稿' }} →</small></button></section>
        <section v-if="unified && archived.length" class="chronicle-candidates" data-testid="timeline-archive-drawer"><header><b>已归档</b><span>{{ archived.length }} 条 · 可恢复</span></header><button v-for="item in archived" :key="item.id" type="button" class="chronicle-candidate-row" :disabled="busy" @click="emit('restore', item.id)"><StudioIcon name="history" :size="15"/><span>{{ timelineEventTitle(item.event, item.title) }}</span><small>恢复</small></button></section>
        <ol v-if="visible.length" class="chronicle-records" aria-label="全书事件时间线">
          <li v-for="(row, index) in visible" :key="`${row.kind}:${row.item.id}`" class="timeline-node" :class="{ open: selected === `${row.kind}:${row.item.id}` }" data-testid="timeline-event-node">
            <button type="button" class="chronicle-record" :aria-pressed="selected === `${row.kind}:${row.item.id}`" @click="pick(row.kind, row.item.id)"><span class="chronicle-record-index">{{ String(index + 1).padStart(2, '0') }}</span><i class="chronicle-record-dot" aria-hidden="true"></i><span class="chronicle-record-copy"><small>{{ row.item.time || '时间待定' }}<em>{{ row.kind === 'plan' || row.item.phase === 'planned' ? sourceLabel(row.kind, row.item) : settlementLabel(row.item) || sourceLabel(row.kind, row.item) }}</em></small><b>{{ timelineEventTitle(row.item.event, row.item.title) }}</b><span>{{ row.item.event || '尚未填写事件经过' }}</span><small class="chronicle-record-meta">{{ row.item.location || '地点待补充' }}<span aria-hidden="true"> / </span>{{ characters(row.item) || '人物待补充' }}</small></span><StudioIcon name="chevron-right" :size="16"/></button>
          </li>
        </ol>
        <div v-else class="chronicle-empty"><StudioIcon name="events" :size="26"/><h3>{{ rows.length ? '没有匹配的记录' : '还没有事件记录' }}</h3><p>{{ rows.length ? '换个关键词，或切换上方事件来源筛选。' : '生成详细章纲会自动附带本章纪事计划；也可以按总纲/章纲一键起草候选，或手动补记一条。' }}</p><div class="chronicle-empty-actions"><button v-if="rows.length" type="button" @click="query = ''; origin = 'all'">清除筛选</button><template v-else><button type="button" class="chronicle-primary" :disabled="busy" @click="emit('add')">手动补一条</button><button v-if="generating" type="button" data-testid="stop-timeline-generate" @click="emit('stopGenerate')">停止整理</button><button v-else type="button" :disabled="busy" data-testid="generate-timeline-candidates" @click="emit('generate')"><StudioIcon name="spark" :size="14"/>AI 按总纲提炼候选</button><button v-if="unified && !generating" type="button" :disabled="busy" data-testid="draft-plan-chronicle" @click="emit('draftPlan')">按现有章纲起草计划</button></template></div></div>
      </div>
      <footer class="chronicle-list-footer"><span>保存后的事件会作为写作参考。</span><small>本地存档</small></footer>
    </div>
    <aside class="chronicle-dossier" aria-label="事件详情">
      <header class="chronicle-dossier-heading"><b>事件详情</b></header>
      <div v-if="selectedRow" ref="dossierScroll" class="chronicle-dossier-scroll" data-testid="timeline-event-detail">
        <div class="chronicle-dossier-title"><small>{{ sourceLabel(selectedRow.kind, selectedRow.item) }}{{ selectedRow.kind === 'plan' && selectedRow.item.chapterTitle ? ` · 第 ${selectedRow.item.chapterId} 章 ${selectedRow.item.chapterTitle}` : '' }}</small><h3>{{ timelineEventTitle(selectedRow.item.event, selectedRow.item.title) }}</h3></div>
        <p v-if="selectedRow.item.settlement" class="chronicle-source-note">{{ settlementLabel(selectedRow.item) }}：{{ selectedRow.item.settlement.reason }}。可到对应章节复核。</p>
        <form v-if="editing && editable" class="chronicle-edit" :data-testid="selectedRow.kind === 'candidate' ? 'timeline-candidate-detail' : 'chronicle-event-editor'" @submit.prevent="selectedRow.kind !== 'candidate' && emit('save')">
          <label v-for="field in fields" :key="field.key">{{ field.label }}<input v-assist-field="fieldBinding(field.key)" :value="field.key === 'characters' ? characters(selectedRow.item) : selectedRow.item[field.key]" :maxlength="field.limit" :aria-label="field.label" @input="update(field.key, $event)" @compositionend="update(field.key, $event)"></label>
          <fieldset class="chronicle-subjects" data-testid="chronicle-event-subjects">
            <legend>按档案引用（人物/地点/物品/组织）</legend>
            <p v-if="!hasSubjectDraft" class="chronicle-subject-hint">先选人物，再补物品与组织；只提交档案 ID，改名后自动显示新名。</p>
            <div v-for="entry in subjectSlots" :key="entry.slot" class="chronicle-subject-slot">
              <b>{{ entry.label }}</b>
              <p v-if="!entry.options.length" class="chronicle-subject-hint">还没有{{ entry.label }}档案。</p>
              <label v-for="option in entry.options" :key="option.entityId" class="chronicle-subject-option">
                <input
                  :type="entry.slot === 'location' ? 'radio' : 'checkbox'"
                  :checked="option.selected"
                  :data-testid="`event-ref-${entry.slot}-${option.entityId}`"
                  @change="toggleSubject(entry.slot, option.entityId)"
                >
                <span>{{ option.label }}</span>
                <em v-if="option.nameStatus === 'unnamed'">待命名</em>
              </label>
            </div>
          </fieldset>
          <label>发生了什么<textarea v-assist-field="fieldBinding('event')" :value="selectedRow.item.event" maxlength="20000" aria-label="事件内容" @input="update('event', $event)" @compositionend="update('event', $event)"></textarea></label><label>结果与后续影响<textarea v-assist-field="fieldBinding('result')" :value="selectedRow.item.result" maxlength="20000" aria-label="结果与后续影响" @input="update('result', $event)" @compositionend="update('result', $event)"></textarea></label>
          <div v-if="selectedRow.kind === 'direct' || (unified && selectedRow.kind === 'formal')" class="chronicle-edit-order"><button type="button" :disabled="busy || activeIndex <= 0" @click="emit('move', selectedRow.kind, selectedRow.item.id, -1)">上移</button><button type="button" :disabled="busy || activeIndex === activeLength - 1" @click="emit('move', selectedRow.kind, selectedRow.item.id, 1)">下移</button><button v-if="unified && selectedRow.kind === 'formal' && !selectedRow.item._new" type="button" class="chronicle-delete" :disabled="busy" @click="emit('archive', selectedRow.item.id)">归档事件</button><button v-else type="button" class="chronicle-delete" :disabled="busy" @click="emit('remove', selectedRow.kind, activeIndex)">{{ selectedRow.item._new ? '放弃草稿' : '删除事件' }}</button></div>
        </form>
        <template v-else><dl class="chronicle-facts"><div><dt>时间</dt><dd>{{ selectedRow.item.time || '尚未记录' }}</dd></div><div><dt>人物</dt><dd>{{ characters(selectedRow.item) || '尚未记录' }}</dd></div><div><dt>地点</dt><dd>{{ selectedRow.item.location || '尚未记录' }}<button v-if="selectedRow.item.location" type="button" class="chronicle-inline-link" @click="emit('map', selectedRow.item.location)">在地图中查看 <StudioIcon name="arrow" :size="12"/></button></dd></div></dl><section class="chronicle-prose"><h4>发生了什么</h4><p>{{ selectedRow.item.event || '尚未补充' }}</p></section><section class="chronicle-prose"><h4>结果与后续影响</h4><p>{{ selectedRow.item.result || '尚未记录后续影响。' }}</p><button type="button" class="chronicle-inline-link" @click="emit('foreshadows')">查看伏笔备忘 <StudioIcon name="arrow" :size="12"/></button></section></template>
        <div class="chronicle-source-note">{{ selectedRow.kind === 'plan' ? '来自生成时保存的详细章纲。手工改写章纲后，这条生成记录不会自动同步；写作以当前章纲为准。' : selectedRow.kind === 'formal' ? selectedRow.item.phase === 'planned' ? '这是计划，不代表正文已经发生；编辑会保存新版本。' : unified ? '既有事件；编辑会保存新版本。' : '旧来源记录只读。' : selectedRow.kind === 'candidate' ? selectedRow.item._planned ? '根据已有章纲起草，仅表示计划；修改并保存后可作为写作参考。' : '这是 AI 草稿，保存前不会成为正式事件。' : '完整编辑会自动保存，也可以点击保存。这里不会改动正文。' }}</div>
      </div>
      <div v-else class="chronicle-empty chronicle-dossier-empty"><StudioIcon name="events" :size="30"/><h3>还没有选中事件</h3><p>在左边选一条记录，查看它的详情。</p></div>
      <footer v-if="selectedRow" class="chronicle-dossier-actions">
        <template v-if="selectedRow.kind === 'candidate'"><button v-if="!selectedRow.item._unifiedCandidate" type="button" @click="emit('discard', selectedRow.item.id)">舍弃</button><UiButton v-if="selectedRow.item._planned" variant="primary" size="sm" data-testid="save-plan-chronicle" :disabled="busy || !selectedRow.item.time.trim() || !characters(selectedRow.item).trim() || !selectedRow.item.location.trim() || !selectedRow.item.event.trim()" @click="emit('adopt', selectedRow.item)"><StudioIcon name="save" :size="15" />保存计划</UiButton><button v-else type="button" class="chronicle-primary" data-testid="adopt-timeline-candidate" :disabled="busy || !selectedRow.item.time.trim() || !characters(selectedRow.item).trim() || !selectedRow.item.location.trim() || !selectedRow.item.event.trim()" @click="emit('adopt', selectedRow.item)">采用这条草稿</button></template>
        <template v-else><button v-if="selectedChapter" type="button" class="chronicle-primary" @click="emit('chapter', selectedChapter.id)">打开这一章 <StudioIcon name="arrow" :size="16"/></button><small v-else>还没关联章节</small><small v-if="selectedRow.kind === 'plan'">随章纲保存</small><small v-else-if="selectedRow.kind === 'formal' && !unified">旧来源记录只读</small><button v-else-if="!editing" type="button" @click="editing = true">编辑记录</button><button v-else type="button" class="chronicle-primary" :disabled="busy" @click="emit('save')">保存</button></template>
      </footer>
    </aside>
  </section>
</template>

<style scoped>
.chronicle-events {
  flex: 1 1 auto;
  display: grid;
  grid-template-columns: minmax(280px, 360px) minmax(0, 1fr);
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  background: var(--vsc-bg-editor, var(--surface));
  color: var(--vsc-fg, var(--ink));
  font: 13px/1.55 var(--sans);
}

.chronicle-list-pane {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  border-right: 1px solid var(--vsc-border, var(--line));
  background: var(--vsc-bg-sidebar, var(--surface-raised));
}

.chronicle-filter {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 8px;
  padding: 10px 12px;
  border-bottom: 1px solid var(--vsc-border, var(--line));
}

.chronicle-filter > label {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 0 9px;
  height: 30px;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: 5px;
  background: var(--vsc-bg-input, var(--surface));
  color: var(--vsc-fg-muted, var(--muted));
}

.chronicle-filter > label input {
  flex: 1;
  min-width: 0;
  border: 0;
  background: transparent;
  color: var(--vsc-fg, var(--ink));
  font: 12.5px var(--sans);
  outline: none;
}

.chronicle-filter > select {
  height: 30px;
  padding: 0 8px;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: 5px;
  background: var(--vsc-bg-input, var(--surface));
  color: var(--vsc-fg, var(--ink));
  font: 12px var(--sans);
}

.chronicle-list-caption,
.chronicle-list-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 12px;
  font-size: 11.5px;
  color: var(--vsc-fg-muted, var(--muted));
}

.chronicle-list-caption {
  border-bottom: 1px solid var(--vsc-border, var(--line));
}

.chronicle-list-footer {
  border-top: 1px solid var(--vsc-border, var(--line));
}

.chronicle-warning {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin: 8px 12px 0;
  padding: 8px 10px;
  border: 1px solid color-mix(in srgb, var(--cinnabar, #c25744) 40%, var(--vsc-border, var(--line)));
  border-radius: 5px;
  background: color-mix(in srgb, var(--cinnabar, #c25744) 8%, var(--vsc-bg-editor, var(--surface)));
  font-size: 12px;
}

.chronicle-list-scroll {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  padding: 8px 10px 14px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.chronicle-candidates {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 8px;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: 6px;
  background: var(--vsc-bg-editor, var(--surface));
}

.chronicle-candidates > header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 11.5px;
  padding: 0 4px 4px;
}

.chronicle-candidates > header span {
  color: var(--vsc-fg-muted, var(--muted));
}

.chronicle-candidate-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 8px;
  border: 1px solid transparent;
  border-radius: 4px;
  background: transparent;
  color: var(--vsc-fg, var(--ink));
  font: 12.5px var(--sans);
  text-align: left;
  cursor: pointer;
}

.chronicle-candidate-row > span {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.chronicle-candidate-row > small {
  color: var(--vsc-accent, var(--jade));
  font-size: 11px;
}

.chronicle-candidate-row[aria-pressed='true'],
.chronicle-candidate-row:hover:not(:disabled) {
  background: var(--vsc-bg-active, color-mix(in srgb, var(--jade) 10%, transparent));
  border-color: color-mix(in srgb, var(--jade) 30%, var(--vsc-border, var(--line)));
}

.chronicle-records {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.chronicle-record {
  width: 100%;
  display: grid;
  grid-template-columns: 24px 8px minmax(0, 1fr) 16px;
  align-items: start;
  gap: 8px;
  padding: 9px 10px;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: 6px;
  background: var(--vsc-bg-editor, var(--surface));
  color: var(--vsc-fg, var(--ink));
  text-align: left;
  cursor: pointer;
  transition: border-color 120ms ease, background 120ms ease;
}

.chronicle-record:hover {
  border-color: color-mix(in srgb, var(--jade) 45%, var(--vsc-border, var(--line)));
}

.timeline-node.open .chronicle-record,
.chronicle-record[aria-pressed='true'] {
  border-color: var(--vsc-accent, var(--jade));
  background: color-mix(in srgb, var(--jade) 7%, var(--vsc-bg-editor, var(--surface)));
}

.chronicle-record-index {
  font: 600 11px/1.6 Consolas, monospace;
  color: var(--vsc-fg-muted, var(--muted));
}

.chronicle-record-dot {
  width: 7px;
  height: 7px;
  margin-top: 6px;
  border-radius: 50%;
  background: var(--vsc-accent, var(--jade));
}

.chronicle-record-copy {
  display: grid;
  gap: 3px;
  min-width: 0;
}

.chronicle-record-copy > small {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  font-size: 11px;
  color: var(--vsc-fg-muted, var(--muted));
}

.chronicle-record-copy > small em {
  font-style: normal;
  padding: 1px 6px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--jade) 10%, transparent);
  color: var(--vsc-accent, var(--jade));
  font-size: 10.5px;
}

.chronicle-record-copy > b {
  font-size: 13px;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.chronicle-record-copy > span {
  font-size: 12px;
  color: var(--vsc-fg-muted, var(--muted));
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.chronicle-record-meta {
  font-size: 11px;
  color: var(--vsc-fg-muted, var(--muted));
}

.chronicle-dossier {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  background: var(--vsc-bg-editor, var(--surface));
}

.chronicle-dossier-heading {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  height: 40px;
  padding: 0 18px;
  border-bottom: 1px solid var(--vsc-border, var(--line));
  font-size: 12.5px;
  color: var(--vsc-fg-muted, var(--muted));
}

.chronicle-dossier-scroll {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  padding: 18px 22px 24px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  max-width: 860px;
}

.chronicle-dossier-title small {
  display: inline-block;
  padding: 2px 8px;
  border-radius: 4px;
  background: color-mix(in srgb, var(--jade) 10%, transparent);
  color: var(--vsc-accent, var(--jade));
  font-size: 11.5px;
  margin-bottom: 6px;
}

.chronicle-dossier-title h3 {
  margin: 0;
  font: 600 18px/1.4 var(--sans);
}

.chronicle-edit {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.chronicle-edit > label {
  display: grid;
  gap: 5px;
  font-size: 12px;
  color: var(--vsc-fg-muted, var(--muted));
}

.chronicle-edit > label:has(textarea),
.chronicle-subjects,
.chronicle-edit-order {
  grid-column: 1 / -1;
}

.chronicle-edit input:not([type='checkbox']):not([type='radio']),
.chronicle-edit textarea {
  width: 100%;
  box-sizing: border-box;
  padding: 7px 10px;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: 5px;
  background: var(--vsc-bg-input, var(--surface));
  color: var(--vsc-fg, var(--ink));
  font: 13px/1.55 var(--sans);
}

.chronicle-edit textarea {
  min-height: 84px;
  resize: vertical;
}

.chronicle-subjects {
  margin: 2px 0;
  padding: 10px 12px;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: 6px;
  background: var(--vsc-bg-sidebar, var(--surface-raised));
  display: grid;
  gap: 8px;
}

.chronicle-subjects legend {
  padding: 0 6px;
  font-size: 12px;
  font-weight: 600;
  color: var(--vsc-fg, var(--ink));
}

.chronicle-subject-hint {
  margin: 0;
  font-size: 11.5px;
  color: var(--vsc-fg-muted, var(--muted));
}

.chronicle-subject-slot {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.chronicle-subject-slot > b {
  font-size: 12px;
  min-width: 38px;
}

.chronicle-subject-option {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 8px;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: 999px;
  background: var(--vsc-bg-editor, var(--surface));
  font-size: 12px;
  cursor: pointer;
}

.chronicle-subject-option em {
  font-style: normal;
  font-size: 10.5px;
  color: var(--vsc-fg-muted, var(--muted));
}

.chronicle-edit-order {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.chronicle-facts {
  margin: 0;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}

.chronicle-facts > div {
  padding: 10px 12px;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: 6px;
  background: var(--vsc-bg-sidebar, var(--surface-raised));
}

.chronicle-facts dt {
  font-size: 11px;
  color: var(--vsc-fg-muted, var(--muted));
  margin-bottom: 4px;
}

.chronicle-facts dd {
  margin: 0;
  font-size: 13px;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}

.chronicle-prose {
  padding: 12px 14px;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: 6px;
  background: var(--vsc-bg-sidebar, var(--surface-raised));
}

.chronicle-prose h4 {
  margin: 0 0 6px;
  font-size: 12.5px;
  color: var(--vsc-fg-muted, var(--muted));
}

.chronicle-prose p {
  margin: 0;
  white-space: pre-wrap;
  line-height: 1.65;
}

.chronicle-inline-link {
  border: 0 !important;
  background: transparent !important;
  padding: 0 !important;
  color: var(--vsc-accent, var(--jade)) !important;
  font-size: 12px;
  cursor: pointer;
}

.chronicle-inline-link:hover {
  text-decoration: underline;
}

.chronicle-source-note {
  margin: 0;
  padding: 8px 12px;
  border-left: 2px solid var(--vsc-accent, var(--jade));
  background: color-mix(in srgb, var(--jade) 5%, var(--vsc-bg-sidebar, var(--surface-raised)));
  color: var(--vsc-fg-muted, var(--muted));
  font-size: 12px;
  border-radius: 0 4px 4px 0;
}

.chronicle-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  text-align: center;
  padding: 36px 20px;
  color: var(--vsc-fg-muted, var(--muted));
}

.chronicle-empty h3 {
  margin: 4px 0 0;
  font: 600 15px/1.4 var(--sans);
  color: var(--vsc-fg, var(--ink));
}

.chronicle-empty p {
  margin: 0;
  max-width: 300px;
  font-size: 12.5px;
}

.chronicle-empty-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 8px;
  margin-top: 6px;
}

.chronicle-dossier-empty {
  flex: 1 1 auto;
}

.chronicle-dossier-actions {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 10px;
  padding: 10px 18px;
  border-top: 1px solid var(--vsc-border, var(--line));
  background: var(--vsc-bg-sidebar, var(--surface-raised));
}

.chronicle-events button:not(.chronicle-record):not(.chronicle-candidate-row):not(.chronicle-inline-link):not(.ui-btn) {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 30px;
  padding: 0 12px;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: 5px;
  background: var(--vsc-bg-editor, var(--surface));
  color: var(--vsc-fg, var(--ink));
  font: 500 12.5px/1 var(--sans);
  cursor: pointer;
}

.chronicle-events button.chronicle-primary {
  background: var(--vsc-accent, var(--jade));
  border-color: var(--vsc-accent, var(--jade));
  color: var(--paper, #fff);
}

.chronicle-events button.chronicle-delete {
  color: var(--cinnabar, #c25744);
  border-color: color-mix(in srgb, var(--cinnabar, #c25744) 40%, var(--vsc-border, var(--line)));
}

.chronicle-events button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

@media (max-width: 860px) {
  .chronicle-events {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: minmax(220px, 42%) minmax(0, 1fr);
  }
  .chronicle-list-pane {
    border-right: 0;
    border-bottom: 1px solid var(--vsc-border, var(--line));
  }
  .chronicle-facts,
  .chronicle-edit {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
