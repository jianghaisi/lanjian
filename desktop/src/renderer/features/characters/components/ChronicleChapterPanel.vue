<script setup>
import ChronicleTopBar from '../../timeline/components/ChronicleTopBar.vue'
import WorkbenchIcon from '../../../ui/WorkbenchIcon.vue'
import { computed, onMounted, ref, toRefs } from 'vue'
import { buildChapterPanel } from '../services/chapter-panel'
import { useWorkspace } from '../../../app/workspace-context'

/**
 * 纪事「档案馆总览」。
 *
 * 资料就是全部资料：进入即按全书拉取一次主进程的综合快照，不选时点、不按章截断。
 * 每一行都标自己的来源章节（人物「记录于第 N 章」、地点/组织「首次出现 / 最近变化」、
 * 物品逐笔变化的章节序）；没有定位的统一标「暂无章节定位」。
 *
 * 按章截断仍保留在主进程 `chapterPanelSnapshot(throughPosition)` 里，
 * 只用于生成正文时防止提前写入未来信息；作者看的这个总览不再有时点下拉。
 *
 * 字段可见性（公开 / 作者专用）随数据一起返回：
 * 公开字段可进生成提示；作者专用只在界面显示，不进入生成提示。
 */
const workspace = useWorkspace()
const {
  chapterPanelSnapshot,
  chapterPanelLoading,
  chapterPanelError,
  loadChapterPanel
} = toRefs(workspace)

const panel = computed(() => buildChapterPanel({
  snapshot: chapterPanelSnapshot.value || null,
  loading: Boolean(chapterPanelLoading.value),
  error: String(chapterPanelError.value || '')
}))
const loading = computed(() => Boolean(chapterPanelLoading.value))
const error = computed(() => String(chapterPanelError.value || ''))
const panelQuery = ref('')
const panelCategory = ref('all')

const totalRecords = computed(
  () =>
    panel.value.characters.length +
    panel.value.locations.length +
    panel.value.items.length +
    panel.value.organizations.length +
    panel.value.relations.length
)

const matchesQuery = (...parts) => {
  const term = panelQuery.value.trim().toLocaleLowerCase()
  if (!term) return true
  return parts.flat().filter(Boolean).join(' ').toLocaleLowerCase().includes(term)
}

const filteredCharacters = computed(() =>
  panel.value.characters.filter(row =>
    matchesQuery(
      row.visibleName,
      row.sourceLabel,
      ...(row.abilities || []).map(f => `${f.label} ${f.value}`),
      ...(row.possessions || []).map(f => `${f.label} ${f.value}`),
      ...(row.fields || []).map(f => `${f.label} ${f.value}`)
    )
  )
)
const filteredLocations = computed(() =>
  panel.value.locations.filter(row => matchesQuery(row.name, row.kind, row.description, row.authorNotes))
)
const filteredItems = computed(() =>
  panel.value.items.filter(row => matchesQuery(row.name, row.kind, row.balanceLabel))
)
const filteredOrganizations = computed(() =>
  panel.value.organizations.filter(row => matchesQuery(row.name, row.kind, row.description, row.authorNotes))
)
const filteredRelations = computed(() =>
  panel.value.relations.filter(rel => matchesQuery(rel.subjectName, rel.predicate, rel.objectName, rel.notes))
)

/** 总览只有一次读取：全书范围，不带截至章节。 */
function reload() {
  return loadChapterPanel?.value?.()
}

function retry() {
  return reload()
}

function openChapter(chapterId) {
  if (!chapterId) return
  return workspace.openCharacterAtlasChapter?.(chapterId)
}

function fieldVisibilityLabel(visibility) {
  if (visibility === 'author') return '作者专用'
  return '公开'
}

function deltaLabel(delta) {
  return delta > 0 ? `+${delta}` : String(delta)
}

onMounted(() => {
  void reload()
})
</script>

<template>
  <section class="chapter-panel archive-page" data-testid="chronicle-chapter-panel" aria-label="档案馆总览">
    <ChronicleTopBar mode="panel">
      <template #actions>
        <button type="button" class="chapter-panel-top-btn" :disabled="loading" @click="reload">
          <WorkbenchIcon name="refresh" :size="13" />
          <span>刷新快照</span>
        </button>
        <button type="button" class="chapter-panel-top-btn primary" data-testid="chapter-panel-back" @click="workspace.selectWorkspaceLeaf?.('characters')">
          <WorkbenchIcon name="users" :size="13" />
          <span>去档案馆维护</span>
        </button>
      </template>
    </ChronicleTopBar>
    <div class="chapter-panel-scroll">

    <p v-if="loading" class="chapter-panel-state" role="status" data-testid="chapter-panel-loading">正在读取这本书的全部资料…</p>
    <p v-else-if="error" class="chapter-panel-state is-error" role="alert" data-testid="chapter-panel-error">
      {{ error }}
      <button type="button" data-testid="chapter-panel-retry" @click="retry">重新读取</button>
    </p>

    <template v-if="!loading && !error">
      <div class="chapter-panel-toolbar">
        <label class="chapter-panel-search">
          <WorkbenchIcon name="search" :size="14" />
          <input v-model="panelQuery" class="vsc-bare-search-input" type="search" placeholder="筛选人物、地点、物品、组织或关系…" />
        </label>
        <div class="chapter-panel-pills" role="tablist" aria-label="档案分类筛选">
          <button type="button" :class="{ active: panelCategory === 'all' }" @click="panelCategory = 'all'">全部 ({{ totalRecords }})</button>
          <button type="button" :class="{ active: panelCategory === 'characters' }" @click="panelCategory = 'characters'">人物 ({{ panel.characters.length }})</button>
          <button type="button" :class="{ active: panelCategory === 'locations' }" @click="panelCategory = 'locations'">地点 ({{ panel.locations.length }})</button>
          <button type="button" :class="{ active: panelCategory === 'items' }" @click="panelCategory = 'items'">物品 ({{ panel.items.length }})</button>
          <button type="button" :class="{ active: panelCategory === 'organizations' }" @click="panelCategory = 'organizations'">组织 ({{ panel.organizations.length }})</button>
          <button type="button" :class="{ active: panelCategory === 'relations' }" @click="panelCategory = 'relations'">关系 ({{ panel.relations.length }})</button>
        </div>
      </div>

      <div v-if="totalRecords === 0" class="chapter-panel-empty-callout" data-testid="chapter-panel-empty">
        <WorkbenchIcon name="layers" :size="24" />
        <div>
          <b>全书档案总览尚无已确认条目</b>
          <p>这里汇总展示本书已确认的人物状态、地点变迁、物品收支与关系网。你可以前往「设定与关系档案」一键从人物设定和纪事中提取候选并确认。</p>
        </div>
        <button type="button" class="chapter-panel-top-btn primary" @click="workspace.selectWorkspaceLeaf?.('characters')">
          前往设定与关系档案
        </button>
      </div>

      <section v-show="panelCategory === 'all' || panelCategory === 'characters'" class="chapter-panel-section" data-testid="chapter-panel-characters">
        <header>
          <div><h3>人物</h3></div>
          <span>{{ filteredCharacters.length }} 位人物</span>
        </header>
        <ul v-if="filteredCharacters.length" class="chapter-panel-grid">
          <li v-for="row in filteredCharacters" :key="row.characterId" data-testid="chapter-panel-character" :data-character-id="row.characterId">
            <header>
              <b>{{ row.visibleName }}</b>
              <small data-testid="chapter-panel-character-source" :data-character-id="row.characterId">{{ row.sourceLabel }}</small>
              <small v-if="row.chapterPosition">{{ row.present ? '该章有出场' : '承接此前状态' }}</small>
              <button v-if="row.chapterId" type="button" class="chapter-panel-link" data-testid="chapter-panel-open-chapter" :data-chapter-id="row.chapterId" @click="openChapter(row.chapterId)">查看记录所在章节</button>
            </header>
            <dl v-if="row.abilities.length || row.possessions.length">
              <div v-for="field in [...row.abilities, ...row.possessions]" :key="`${field.label}-${field.value}`">
                <dt>{{ field.label }}</dt>
                <dd>{{ field.value }}<span class="chapter-panel-visibility">{{ fieldVisibilityLabel(field.visibility) }}</span></dd>
              </div>
            </dl>
            <dl v-if="row.fields.length">
              <div v-for="field in row.fields" :key="`${field.label}-${field.value}`">
                <dt>{{ field.label }}</dt>
                <dd>{{ field.value }}<span class="chapter-panel-visibility">{{ fieldVisibilityLabel(field.visibility) }}</span></dd>
              </div>
            </dl>
            <ul v-if="row.relations.length" class="chapter-panel-inline-relations">
              <li v-for="relation in row.relations" :key="`${relation.subjectName}-${relation.predicate}-${relation.objectName}`">
                {{ relation.subjectName }} · {{ relation.predicate }} · {{ relation.objectName }}
              </li>
            </ul>
          </li>
        </ul>
        <p v-else class="chapter-panel-no-fields">暂无匹配的人物档案。</p>
      </section>

      <section v-show="panelCategory === 'all' || panelCategory === 'locations'" class="chapter-panel-section" data-testid="chapter-panel-locations">
        <header>
          <div><h3>地点</h3></div>
          <span>{{ filteredLocations.length }} 个地点</span>
        </header>
        <ul v-if="filteredLocations.length" class="chapter-panel-grid">
          <li v-for="row in filteredLocations" :key="row.entityId" data-testid="chapter-panel-location" :data-entity-id="row.entityId">
            <header>
              <b>{{ row.name || '待命名地点' }}</b>
              <small data-testid="chapter-panel-location-provenance" :data-entity-id="row.entityId">{{ row.firstLabel }}<template v-if="row.lastChangeLabel"> · {{ row.lastChangeLabel }}</template><template v-if="row.kind"> · {{ row.kind }}</template></small>
            </header>
            <p v-if="row.description" class="chapter-panel-description">{{ row.description }}</p>
            <p v-if="row.authorNotes" class="chapter-panel-author" data-testid="chapter-panel-author-notes"><em>作者专用</em>{{ row.authorNotes }}</p>
          </li>
        </ul>
        <p v-else class="chapter-panel-no-fields">暂无匹配的地点档案。</p>
      </section>

      <section v-show="panelCategory === 'all' || panelCategory === 'items'" class="chapter-panel-section" data-testid="chapter-panel-items">
        <header>
          <div><h3>物品</h3></div>
          <span>{{ filteredItems.length }} 件物品</span>
        </header>
        <ul v-if="filteredItems.length" class="chapter-panel-grid">
          <li v-for="row in filteredItems" :key="row.entityId" data-testid="chapter-panel-item" :data-entity-id="row.entityId">
            <header>
              <b>物品 · {{ row.name }}</b>
              <small data-testid="chapter-panel-item-provenance" :data-entity-id="row.entityId">{{ row.firstLabel }}<template v-if="row.kind"> · {{ row.kind }}</template></small>
              <small data-testid="chapter-panel-item-balance" :data-entity-id="row.entityId">余额 {{ row.balanceLabel }}</small>
              <small v-if="row.plannedDelta" class="chapter-panel-planned" data-testid="chapter-panel-item-planned" :data-entity-id="row.entityId">章纲定额待记账 {{ deltaLabel(row.plannedDelta) }}</small>
            </header>
            <ol v-if="row.changes.length" class="chapter-panel-changes">
              <li v-for="(change, index) in row.changes" :key="`${row.entityId}-${index}`" data-testid="chapter-panel-item-change">
                <span>{{ change.chapterLabel }}</span>
                <b>{{ deltaLabel(change.delta) }}</b>
                <span>余额 {{ change.balance }}</span>
                <em v-if="change.note">{{ change.note }}</em>
              </li>
            </ol>
          </li>
        </ul>
        <p v-else class="chapter-panel-no-fields">暂无匹配的物品或资源账目。</p>
      </section>

      <section v-show="panelCategory === 'all' || panelCategory === 'organizations'" class="chapter-panel-section" data-testid="chapter-panel-organizations">
        <header>
          <div><h3>组织</h3></div>
          <span>{{ filteredOrganizations.length }} 个组织</span>
        </header>
        <ul v-if="filteredOrganizations.length" class="chapter-panel-grid">
          <li v-for="row in filteredOrganizations" :key="row.entityId" data-testid="chapter-panel-organization" :data-entity-id="row.entityId">
            <header>
              <b>{{ row.name || '待命名组织' }}</b>
              <small data-testid="chapter-panel-organization-provenance" :data-entity-id="row.entityId">{{ row.firstLabel }}<template v-if="row.lastChangeLabel"> · {{ row.lastChangeLabel }}</template><template v-if="row.kind"> · {{ row.kind }}</template></small>
            </header>
            <p v-if="row.description" class="chapter-panel-description">{{ row.description }}</p>
            <p v-if="row.authorNotes" class="chapter-panel-author"><em>作者专用</em>{{ row.authorNotes }}</p>
          </li>
        </ul>
        <p v-else class="chapter-panel-no-fields">暂无匹配的组织档案。</p>
      </section>

      <section v-show="panelCategory === 'all' || panelCategory === 'relations'" class="chapter-panel-section" data-testid="chapter-panel-relations">
        <header>
          <div><h3>关系</h3></div>
          <span>{{ filteredRelations.length }} 条关系</span>
        </header>
        <ul v-if="filteredRelations.length" class="chapter-panel-relations">
          <li v-for="relation in filteredRelations" :key="`${relation.subjectName}-${relation.predicate}-${relation.objectName}`" data-testid="chapter-panel-relation">
            <b>{{ relation.subjectName }}</b><span>{{ relation.predicate }}</span><b>{{ relation.objectName }}</b>
            <em v-if="relation.notes">{{ relation.notes }}</em>
          </li>
        </ul>
        <p v-else class="chapter-panel-no-fields">暂无匹配的关系记录。</p>
      </section>
    </template>

    </div>
  </section>
</template>

<style scoped>
.chapter-panel {
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-inline-size: 0;
  min-block-size: 0;
  block-size: 100%;
  overflow: hidden;
  box-sizing: border-box;
  container-type: inline-size;
  color: var(--vsc-fg, var(--ink));
  background: var(--vsc-bg-editor, var(--surface));
  font: 13px/1.55 var(--sans);
}
.chapter-panel-scroll {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  padding: 14px 20px 28px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.chapter-panel-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
}
.chapter-panel-search {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 220px;
  max-width: 360px;
  flex: 1;
  height: 30px;
  padding: 0 10px;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: 5px;
  background: var(--vsc-bg-input, var(--surface));
  color: var(--vsc-fg-muted, var(--muted));
}
.chapter-panel-search input {
  flex: 1;
  min-width: 0;
  border: 0;
  background: transparent;
  color: var(--vsc-fg, var(--ink));
  font: 12.5px var(--sans);
  outline: none;
}
.chapter-panel-pills {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 5px;
}
.chapter-panel-pills > button {
  height: 26px;
  padding: 0 10px;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: 999px;
  background: var(--vsc-bg-sidebar, var(--surface-raised));
  color: var(--vsc-fg-muted, var(--muted));
  font: 500 11.5px/1 var(--sans);
  cursor: pointer;
}
.chapter-panel-pills > button.active {
  border-color: var(--vsc-accent, var(--jade));
  color: var(--vsc-accent, var(--jade));
  background: color-mix(in srgb, var(--jade) 10%, transparent);
  font-weight: 600;
}
.chapter-panel-empty-callout {
  display: flex;
  align-items: center;
  gap: 14px;
  flex-wrap: wrap;
  padding: 14px 16px;
  border: 1px solid var(--vsc-border, var(--line));
  border-left: 3px solid var(--vsc-accent, var(--jade));
  border-radius: 6px;
  background: var(--vsc-bg-sidebar, var(--surface-raised));
}
.chapter-panel-empty-callout > div {
  flex: 1;
  min-width: 220px;
  display: grid;
  gap: 3px;
}
.chapter-panel-empty-callout p {
  margin: 0;
  font-size: 12px;
  color: var(--vsc-fg-muted, var(--muted));
}
.chapter-panel-top-btn {
  display: inline-flex;
  align-items: center;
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
.chapter-panel-top-btn.primary {
  background: var(--vsc-accent, var(--jade));
  border-color: var(--vsc-accent, var(--jade));
  color: var(--paper, #fff);
}
.chapter-panel-state {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  margin: 0;
  padding: 10px 14px;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: 6px;
  background: var(--vsc-bg-sidebar, var(--surface-raised));
  color: var(--vsc-fg-muted, var(--muted));
  font-size: 12.5px;
}
.chapter-panel-state.is-error {
  color: var(--cinnabar, #c25744);
  border-color: color-mix(in srgb, var(--cinnabar, #c25744) 45%, var(--vsc-border, var(--line)));
}
.chapter-panel-section {
  display: grid;
  gap: 10px;
}
.chapter-panel-section > header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  border-bottom: 1px solid var(--vsc-border, var(--line));
  padding-bottom: 6px;
}
.chapter-panel-section > header h3 {
  margin: 0;
  font: 600 14px/1.4 var(--sans);
}
.chapter-panel-section > header > span {
  color: var(--vsc-fg-muted, var(--muted));
  font-size: 12px;
}
.chapter-panel-grid {
  list-style: none;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 260px), 1fr));
  gap: 10px;
  margin: 0;
  padding: 0;
}
.chapter-panel-grid > li {
  display: grid;
  gap: 8px;
  padding: 12px 14px;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: 6px;
  background: var(--vsc-bg-sidebar, var(--surface-raised));
  min-inline-size: 0;
}
.chapter-panel-grid > li > header {
  display: grid;
  gap: 3px;
}
.chapter-panel-grid b {
  font: 600 13.5px/1.4 var(--sans);
  overflow-wrap: anywhere;
}
.chapter-panel-grid small {
  color: var(--vsc-fg-muted, var(--muted));
  font-size: 11.5px;
}
.chapter-panel-grid dl {
  margin: 0;
  display: grid;
  gap: 4px;
}
.chapter-panel-grid dl > div {
  display: grid;
  grid-template-columns: 4em minmax(0, 1fr);
  gap: 6px;
  font-size: 12.5px;
}
.chapter-panel-grid dt {
  color: var(--vsc-fg-muted, var(--muted));
  font-size: 12px;
}
.chapter-panel-grid dd {
  margin: 0;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}
.chapter-panel-visibility {
  margin-inline-start: 6px;
  padding: 1px 5px;
  border-radius: 4px;
  background: color-mix(in srgb, var(--jade) 10%, transparent);
  color: var(--vsc-accent, var(--jade));
  font-size: 10.5px;
}
.chapter-panel-description,
.chapter-panel-author,
.chapter-panel-no-fields,
.chapter-panel-planned {
  margin: 0;
  font-size: 12px;
  color: var(--vsc-fg-muted, var(--muted));
  overflow-wrap: anywhere;
}
.chapter-panel-author {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  border-inline-start: 2px solid var(--vsc-accent, var(--jade));
  padding-inline-start: 8px;
}
.chapter-panel-author em {
  font-style: normal;
  font-size: 11px;
  color: var(--vsc-accent, var(--jade));
  white-space: nowrap;
}
.chapter-panel-changes {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 4px;
}
.chapter-panel-changes li {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 12px;
  color: var(--vsc-fg-muted, var(--muted));
}
.chapter-panel-changes b {
  font-size: 12px;
}
.chapter-panel-changes em {
  font-style: normal;
  overflow-wrap: anywhere;
}
.chapter-panel-inline-relations {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 3px;
  font-size: 11.5px;
  color: var(--vsc-fg-muted, var(--muted));
}
.chapter-panel-relations {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 6px;
}
.chapter-panel-relations li {
  display: flex;
  align-items: baseline;
  gap: 6px;
  flex-wrap: wrap;
  padding: 8px 12px;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: 6px;
  background: var(--vsc-bg-sidebar, var(--surface-raised));
  font-size: 12.5px;
}
.chapter-panel-relations em {
  font-style: normal;
  color: var(--vsc-fg-muted, var(--muted));
  font-size: 11.5px;
}
.chapter-panel-link {
  justify-self: start;
  border: 0;
  background: none;
  padding: 0;
  color: var(--vsc-accent, var(--jade));
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}
.chapter-panel-link:hover {
  text-decoration: underline;
}
@container (max-width: 34rem) {
  .chapter-panel-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
