<script setup>
import ChronicleTopBar from '../../timeline/components/ChronicleTopBar.vue'
import StudioIcon from '../../../ui/StudioIcon.vue'
import WorkbenchIcon from '../../../ui/WorkbenchIcon.vue'
import WorldbookEntryEditor from './WorldbookEntryEditor.vue'
import { workspaceSubpages } from '../../../app/services/workspace-subpages'
import { computed, onMounted, ref, toRefs } from 'vue'
import { useWorkspace } from '../../../app/workspace-context'

/**
 * 纪事档案馆：纪事页里的事件之后，按人物、地点、物品、组织整理本书对象，
 * 并承接关系与资源账本。它只负责档案本身，不再借用设置页的壳与子页标签。
 * 删除语义由后端保证：被事件、章纲、关系或账目引用的对象不允许删除（R11）。
 */
const workspace = useWorkspace()
const {
  appendResourceLedgerEntry,
  approvedEvents,
  approvedResourceEntities,
  busy,
  chapters,
  deleteStoryEntity,
  editStoryEntity,
  foundation,
  loadStoryEntities,
  planningDraft,
  resourceLedger,
  resourceLedgerDraft,
  saveStoryEntity,
  saveStoryEntityRelation,
  selectedResourceBalance,
  selectedResourceEntries,
  storyEntities,
  storyEntitiesLoaded,
  storyEntityDraft,
  storyEntityRelations,
  storyRelationDraft,
  timeline
} = toRefs(workspace)

const storyPages = workspaceSubpages.story
const archivePage = ref('entities')
const syncingCandidates = ref(false)
const confirmingBatch = ref(false)
const relationPredicatePresets = ['师徒', '同门', '盟友', '宿敌', '亲属', '隶属于', '驻守于', '持有']
const entityTypeOptions = [
  { value: 'character', label: '人物', mark: '人' },
  { value: 'location', label: '地点', mark: '地' },
  { value: 'item', label: '物品', mark: '物' },
  { value: 'organization', label: '组织', mark: '组' },
  { value: 'world_rule', label: '世界规则', mark: '规' }
]
const typeMark = type => entityTypeOptions.find(option => option.value === type)?.mark || '档'
const statusLabel = status => status === 'approved' ? '已确认' : status === 'candidate' ? '候选' : '已归档'
const approvedEntities = computed(() => storyEntities.value.filter(item => item.status === 'approved'))
const candidateEntities = computed(() => storyEntities.value.filter(item => item.status === 'candidate'))
const worldbookSearch = ref('')
const worldbookType = ref('')
const worldbookStatus = ref('')
const visibleWorldbookEntities = computed(() =>
  storyEntities.value.filter(
    item =>
      (!worldbookType.value || item.entityType === worldbookType.value) &&
      (!worldbookStatus.value || item.status === worldbookStatus.value) &&
      item.canonicalName.toLocaleLowerCase().includes(worldbookSearch.value.trim().toLocaleLowerCase())
  )
)
/* 只有候选态能改名；已确认的名称在表单里只读。 */
const draftNameLocked = computed(() => Boolean(storyEntityDraft.value.id) && storyEntities.value.some(item => item.id === storyEntityDraft.value.id && item.status === 'approved'))
const draftNeedsConfirm = computed(() => Boolean(storyEntityDraft.value.id) && storyEntityDraft.value.status !== 'approved')
const balanceFor = id => resourceLedger.value.balances.find(balance => balance.resourceEntityId === id)
function startCandidate(defaultType = 'character') {
  storyEntityDraft.value = { id: '', entityType: defaultType, canonicalName: '', profileJson: '{}', status: 'candidate' }
}
async function confirmDraft() {
  if (!storyEntityDraft.value.id) return
  storyEntityDraft.value = { ...storyEntityDraft.value, status: 'approved' }
  await saveStoryEntity.value()
}
function deleteSelectedEntity() {
  const target = storyEntities.value.find(item => item.id === storyEntityDraft.value.id) || storyEntityDraft.value
  return deleteStoryEntity.value(target)
}
function selectResourceEntity(item) {
  resourceLedgerDraft.value.resourceEntityId = item.id
}
function editRelationRow(item) {
  storyRelationDraft.value = {
    subjectEntityId: item.subjectEntityId,
    predicate: item.predicate,
    objectEntityId: item.objectEntityId,
    notes: item.notes || ''
  }
}

function cleanEntityToken(raw) {
  return String(raw || '')
    .replace(/^[\s\-*•#\d.、：:【】[\]()（）「」『』《》"']+/, '')
    .replace(/[\s：:【】[\]()（）「」『』《》"']+$/, '')
    .trim()
}

function parseBookEntitySeeds() {
  const seeds = []
  const seen = new Set(
    (storyEntities.value || []).map(item => `${item.entityType}:${item.canonicalName.trim().toLocaleLowerCase()}`)
  )
  const pushSeed = (entityType, rawName, description = '') => {
    const name = cleanEntityToken(rawName)
    if (!name || name.length < 2 || name.length > 32) return
    if (/^(姓名|角色|主角|配角|反派|人物|简介|性格|背景|关系|境界|备注|待定|未知|暂无|说明|定位)$/.test(name)) return
    const key = `${entityType}:${name.toLocaleLowerCase()}`
    if (seen.has(key)) return
    seen.add(key)
    seeds.push({ entityType, canonicalName: name, description: String(description || '').trim().slice(0, 1200) })
  }

  const rawChars = foundation?.value?.characters
  if (Array.isArray(rawChars)) {
    for (const item of rawChars) {
      if (item && typeof item === 'object') {
        const rawName = String(item.name || '').split(/[（(｜|/—\-：:]/)[0]
        pushSeed('character', rawName, item.introduction || item.summary || item.description || '')
      } else if (typeof item === 'string') {
        pushSeed('character', item)
      }
    }
  } else if (typeof rawChars === 'string' && rawChars.trim()) {
    const lines = rawChars.split(/\r?\n/)
    let currentHeading = ''
    let descBuffer = []
    const flushHeading = () => {
      if (currentHeading) pushSeed('character', currentHeading, descBuffer.join('\n'))
      currentHeading = ''
      descBuffer = []
    }
    for (const line of lines) {
      const trimmed = line.trim()
      const headingMatch = trimmed.match(/^#{2,4}\s+(.+)$/)
      if (headingMatch) {
        flushHeading()
        const rawTitle = headingMatch[1].split(/[（(｜|/—\-：:]/)[0]
        currentHeading = cleanEntityToken(rawTitle)
        continue
      }
      const boldBullet = trimmed.match(/^[-*•]?\s*\*\*([^*]{2,24})\*\*\s*[：:—\-]\s*(.+)$/)
      if (boldBullet) {
        pushSeed('character', boldBullet[1].split(/[（(｜|/]/)[0], boldBullet[2])
        continue
      }
      if (currentHeading && trimmed) descBuffer.push(trimmed)
    }
    flushHeading()
  }

  const plannedEvents = (planningDraft?.value?.chapterDetails || []).flatMap(vol =>
    (vol.chapters || []).flatMap(ch => ch.plannedEvents || [])
  )
  const allEvents = [...(approvedEvents?.value || []), ...(timeline?.value || []), ...plannedEvents]
  for (const ev of allEvents) {
    const chars = Array.isArray(ev?.characters)
      ? ev.characters
      : String(ev?.characters || '').split(/[、,，/；;\s]+/)
    for (const chName of chars) pushSeed('character', chName)
    const locs = String(ev?.location || '').split(/[、,，/；;→]+/)
    for (const locName of locs) pushSeed('location', locName)
  }
  return seeds.slice(0, 40)
}

async function syncCandidatesFromBook() {
  if (syncingCandidates.value || busy.value) return
  const api = window.novelDesktop?.workspace
  if (!api?.saveStoryEntity) return
  const seeds = parseBookEntitySeeds()
  if (!seeds.length) {
    workspace.notice?.('未从人物设定或纪事中发现新的未建档名称，可直接点击「新建候选档案」手动添加。')
    return
  }
  syncingCandidates.value = true
  let created = 0
  try {
    for (const seed of seeds) {
      const profileJson = seed.description
        ? JSON.stringify({
            worldbook: {
              version: 1,
              description: seed.description,
              authorNotes: '',
              alwaysInclude: false,
              chapterIds: []
            }
          })
        : '{}'
      await api.saveStoryEntity({
        entityType: seed.entityType,
        canonicalName: seed.canonicalName,
        profileJson,
        status: 'candidate'
      })
      created += 1
    }
    await loadStoryEntities.value?.()
    if (storyEntities.value.length && !storyEntityDraft.value.id) {
      editStoryEntity.value?.(storyEntities.value[0])
    }
    workspace.notice?.(`已从本书设定与纪事提取 ${created} 项候选档案，核对无误后即可确认。`)
  } catch (err) {
    workspace.notice?.(err?.message || '提取候选档案时遇到问题，已保存部分条目。')
    await loadStoryEntities.value?.()
  } finally {
    syncingCandidates.value = false
  }
}

async function confirmVisibleCandidates() {
  if (confirmingBatch.value || busy.value) return
  const api = window.novelDesktop?.workspace
  if (!api?.saveStoryEntity) return
  const targets = visibleWorldbookEntities.value.filter(item => item.status === 'candidate')
  if (!targets.length) return
  confirmingBatch.value = true
  try {
    for (const item of targets) {
      await api.saveStoryEntity({
        id: item.id,
        entityType: item.entityType,
        canonicalName: item.canonicalName,
        profileJson: item.profileJson || '{}',
        status: 'approved'
      })
    }
    await loadStoryEntities.value?.()
    await workspace.refreshWorkflow?.()
    workspace.notice?.(`已批量确认 ${targets.length} 项档案。`)
  } catch (err) {
    workspace.notice?.(err?.message || '批量确认未完全成功，请刷新后核对。')
    await loadStoryEntities.value?.()
  } finally {
    confirmingBatch.value = false
  }
}

onMounted(() => {
  if (!storyEntitiesLoaded.value) void loadStoryEntities.value?.()
})
</script>

<template>
  <div class="archive-page chronicle-archive" data-testid="chronicle-archive">
    <ChronicleTopBar mode="archive">
      <template #actions>
        <button
          class="vsc-archive-top-btn"
          type="button"
          :disabled="busy || syncingCandidates"
          data-testid="extract-archive-candidates"
          title="自动扫描人物设定与纪事事件中的人物、地点名称，生成候选档案"
          @click="archivePage = 'entities'; syncCandidatesFromBook()"
        >
          <WorkbenchIcon name="spark" :size="13" />
          <span>{{ syncingCandidates ? '提取中…' : '从设定与纪事提取候选' }}</span>
        </button>
        <button
          v-if="candidateEntities.length"
          class="vsc-archive-top-btn"
          type="button"
          :disabled="busy || confirmingBatch"
          data-testid="confirm-all-candidates"
          @click="archivePage = 'entities'; confirmVisibleCandidates()"
        >
          <WorkbenchIcon name="check" :size="13" />
          <span>{{ confirmingBatch ? '确认中…' : `批量确认候选 (${visibleWorldbookEntities.filter(i => i.status === 'candidate').length || candidateEntities.length})` }}</span>
        </button>
        <button class="vsc-archive-top-btn primary" type="button" data-testid="new-candidate-entity-top" @click="archivePage = 'entities'; startCandidate()">
          <WorkbenchIcon name="plus" :size="13" />
          <span>新建候选档案</span>
        </button>
      </template>
    </ChronicleTopBar>
    <nav class="story-page-tabs" role="tablist" aria-label="纪事档案馆子页" data-testid="story-page-tabs">
      <button
        v-for="tab in storyPages"
        :key="tab.id"
        type="button"
        role="tab"
        class="story-page-tab"
        :class="{ selected: archivePage === tab.page }"
        :aria-selected="archivePage === tab.page"
        :data-testid="`story-page-tab-${tab.page}`"
        @click="archivePage = tab.page"
      >
        {{ tab.label }}
      </button>
    </nav>

    <section
      v-if="storyEntitiesLoaded"
      class="story-entity-section"
      data-testid="settings-page-story-entities"
    >
      <div v-show="archivePage === 'entities'" class="story-entity-grid">
        <div class="story-entity-list">
          <header class="story-catalog-heading">
            <b>档案目录</b>
            <span class="story-catalog-count">{{ approvedEntities.length }} 已确认 / {{ storyEntities.length }} 项</span>
          </header>
          <label>搜索档案<input v-model="worldbookSearch" type="search" placeholder="搜索人物、地点、物品或组织…" /></label>
          <div class="story-filter-row">
            <label>类型<select v-model="worldbookType">
              <option value="">全部类型</option>
              <option v-for="option in entityTypeOptions" :key="option.value" :value="option.value">{{ option.label }}</option>
            </select></label>
            <label>状态<select v-model="worldbookStatus">
              <option value="">全部状态</option>
              <option value="approved">已确认</option>
              <option value="candidate">候选</option>
            </select></label>
          </div>
          <button
            v-for="item in visibleWorldbookEntities"
            :key="item.id"
            type="button"
            :class="{ selected: storyEntityDraft.id === item.id }"
            @click="editStoryEntity(item)"
          >
            <span>{{ typeMark(item.entityType) }}</span
            ><b>{{ item.canonicalName }}</b
            ><small :class="`is-${item.status}`">{{ statusLabel(item.status) }}</small>
          </button>
          <div v-if="!storyEntities.length" class="story-catalog-empty">
            <p>当前作品还没有建档对象。</p>
            <button type="button" class="control-button secondary" :disabled="busy || syncingCandidates" @click="syncCandidatesFromBook">
              从设定与纪事提取候选
            </button>
          </div>
          <p v-else-if="!visibleWorldbookEntities.length" class="story-catalog-empty-note">没有匹配的条目。</p>
        </div>
        <div class="story-entity-form">
          <header class="story-form-banner">
            <b>{{ storyEntityDraft.id ? `编辑档案：${storyEntityDraft.canonicalName || '未命名'}` : '新建档案条目' }}</b>
            <small>{{ storyEntityDraft.id ? '已确认条目可进入正文生成上下文与关系图谱' : '填写名称与世界书说明后保存，或在左侧点击已有条目进行编辑' }}</small>
          </header>
          <label
            >类型<select
              v-assist-field="{
                id: 'AppShell.storyEntityDraft.entityType',
                read: () => storyEntityDraft.entityType,
                write: (value) => {
                  storyEntityDraft.entityType = String(value)
                },
                identity: () => storyEntityDraft
              }"
              v-model="storyEntityDraft.entityType"
            >
              <option v-for="option in entityTypeOptions" :key="option.value" :value="option.value">{{ option.label }}</option>
            </select></label
          >
          <label v-if="draftNameLocked"
            >名称<input
              :value="storyEntityDraft.canonicalName"
              disabled
              title="已确认的名称不能直接修改。"
              maxlength="160"
          /><small>已确认名称固定；候选阶段可核对并修改名字。</small></label
          >
          <label v-else
            >名称<input
              v-assist-field="{
                id: 'AppShell.storyEntityDraft.canonicalName',
                read: () => storyEntityDraft.canonicalName,
                write: (value) => {
                  storyEntityDraft.canonicalName = String(value)
                },
                identity: () => storyEntityDraft
              }"
              v-model="storyEntityDraft.canonicalName"
              maxlength="160"
              placeholder="例如：灵石"
          /></label>
          <label
            >状态<select v-model="storyEntityDraft.status">
              <option value="approved">已确认</option>
              <option value="candidate">候选</option>
            </select></label
          >
          <WorldbookEntryEditor v-model="storyEntityDraft.profileJson" :chapters="chapters" :identity="storyEntityDraft" />
          <div class="section-action">
            <button class="control-button primary" type="button" :disabled="busy" data-testid="save-story-entity" @click="saveStoryEntity">
              <StudioIcon name="save" :size="16" />保存档案</button
            ><button
              v-if="draftNeedsConfirm"
              class="control-button secondary"
              type="button"
              :disabled="busy"
              data-testid="confirm-story-entity"
              @click="confirmDraft"
            >
              确认档案</button
            ><button
              class="control-button secondary"
              type="button"
              :disabled="busy || !storyEntityDraft.id"
              data-testid="delete-story-entity"
              @click="deleteSelectedEntity"
            >
              删除</button
            ><button class="control-button secondary" type="button" data-testid="new-candidate-entity" @click="startCandidate">新建候选档案</button>
          </div>
        </div>
      </div>

      <section v-show="archivePage === 'resources'" class="resource-ledger" data-testid="resource-ledger">
        <header>
          <div>
            <WorkbenchIcon name="database" :size="16" />
            <span>
              <b>资源账本</b>
              <small>期初数量在此登记；后续增减以已确认章纲为准，余额由账目计算。</small>
            </span>
          </div>
          <em>资源记录</em>
        </header>
        <div v-if="approvedResourceEntities.length" class="resource-ledger-grid">
          <div class="resource-balance-column">
            <button
              v-for="item in approvedResourceEntities"
              :key="item.id"
              type="button"
              :class="{ selected: resourceLedgerDraft.resourceEntityId === item.id }"
              @click="selectResourceEntity(item)"
            >
              <span>{{ item.canonicalName }}</span>
              <b :class="{ negative: balanceFor(item.id)?.isNegative }">{{ balanceFor(item.id)?.quantity ?? 0 }}</b>
            </button>
          </div>
          <div class="resource-entry-column">
            <div class="resource-current-balance">
              <span>当前余额</span
              ><b :class="{ negative: selectedResourceBalance?.isNegative }">{{ selectedResourceBalance?.quantity ?? 0 }}</b
              ><small v-if="selectedResourceBalance?.isNegative">余额为负，请核对章纲定额与期初数量。</small>
            </div>
            <div v-if="!selectedResourceEntries.length" class="resource-entry-form">
              <label
                >期初数量<input
                  v-assist-field="{
                    id: 'AppShell.resourceLedgerDraft.delta',
                    read: () => resourceLedgerDraft.delta,
                    write: (value) => {
                      resourceLedgerDraft.delta = String(value)
                    },
                    identity: () => resourceLedgerDraft
                  }"
                  v-model="resourceLedgerDraft.delta"
                  inputmode="numeric"
                  placeholder="例如：男主起初持有 500 灵石"
              /></label>
              <label class="wide-field"
                >说明（可选）<input
                  v-assist-field="{
                    id: 'AppShell.resourceLedgerDraft.note',
                    read: () => resourceLedgerDraft.note,
                    write: (value) => {
                      resourceLedgerDraft.note = String(value)
                    },
                    identity: () => resourceLedgerDraft
                  }"
                  v-model="resourceLedgerDraft.note"
                  maxlength="2000"
                  placeholder="写清期初数量的依据"
              /></label>
              <button
                class="control-button primary"
                type="button"
                :disabled="busy"
                data-testid="append-resource-ledger"
                @click="appendResourceLedgerEntry"
              >
                <StudioIcon name="save" :size="16" />登记期初数量
              </button>
            </div>
            <ol v-if="selectedResourceEntries.length" class="resource-ledger-history">
              <li v-for="entry in selectedResourceEntries.slice(0, 50)" :key="entry.id">
                <time>{{ new Date(entry.createdAt).toLocaleString('zh-CN', { hour12: false }) }}</time
                ><b :class="{ decrease: entry.delta < 0 }">{{ entry.delta > 0 ? '+' : '' }}{{ entry.delta }}</b
                ><span>余额 {{ entry.resultingQuantity }}</span
                ><small>{{ entry.note || entry.eventId || '未填写说明' }}</small>
              </li>
            </ol>
            <p v-else class="resource-ledger-empty">尚无记录；期初数量可在上方登记，之后由章纲确认收支。</p>
          </div>
        </div>
        <p v-else class="resource-ledger-empty">先在档案馆建立并确认物品，再登记期初数量或在章纲中安排变化。</p>
      </section>

      <div v-show="archivePage === 'relations'" class="story-relation-form">
        <header class="relation-header">
          <div>
            <b>人物与设定关系网</b>
            <small>连接已确认的人物、组织、地点与物品（共 {{ storyEntityRelations.length }} 条关系）</small>
          </div>
        </header>
        <div v-if="approvedEntities.length < 2" class="relation-empty-callout">
          <p>建立关系需要至少 <b>2 个已确认</b> 的档案对象（当前已确认 {{ approvedEntities.length }} 个）。</p>
          <button class="control-button secondary" type="button" @click="archivePage = 'entities'">前往档案目录确认条目</button>
        </div>
        <div class="relation-builder-row">
          <select v-model="storyRelationDraft.subjectEntityId">
            <option value="">选择关系主体</option>
            <option v-for="item in approvedEntities" :key="item.id" :value="item.id">
              [{{ typeMark(item.entityType) }}] {{ item.canonicalName }}
            </option></select
          ><input
            v-assist-field="{
              id: 'AppShell.storyRelationDraft.predicate',
              read: () => storyRelationDraft.predicate,
              write: (value) => {
                storyRelationDraft.predicate = String(value)
              },
              identity: () => storyRelationDraft
            }"
            v-model="storyRelationDraft.predicate"
            maxlength="160"
            placeholder="关系谓词，例如：师徒 / 驻守于"
          /><select v-model="storyRelationDraft.objectEntityId">
            <option value="">选择关系客体</option>
            <option v-for="item in approvedEntities" :key="item.id" :value="item.id">
              [{{ typeMark(item.entityType) }}] {{ item.canonicalName }}
            </option></select
          ><button class="control-button primary" type="button" :disabled="busy || approvedEntities.length < 2" @click="saveStoryEntityRelation">
            保存关系
          </button>
        </div>
        <div class="relation-preset-bar">
          <small>常用关系：</small>
          <button
            v-for="preset in relationPredicatePresets"
            :key="preset"
            type="button"
            class="relation-preset-chip"
            :class="{ active: storyRelationDraft.predicate === preset }"
            @click="storyRelationDraft.predicate = preset"
          >
            {{ preset }}
          </button>
        </div>
        <input
          v-assist-field="{
            id: 'AppShell.storyRelationDraft.notes',
            read: () => storyRelationDraft.notes,
            write: (value) => {
              storyRelationDraft.notes = String(value)
            },
            identity: () => storyRelationDraft
          }"
          v-model="storyRelationDraft.notes"
          maxlength="5000"
          placeholder="可选说明，例如：表面师徒，实则互相提防；在旧港区设有暗哨。"
        />
        <ul v-if="storyEntityRelations.length" class="relation-records">
          <li v-for="item in storyEntityRelations" :key="item.id">
            <div class="relation-record-main">
              <b>{{ storyEntities.find((entity) => entity.id === item.subjectEntityId)?.canonicalName || '未知对象' }}</b>
              <span class="relation-predicate-pill">{{ item.predicate }}</span>
              <b>{{ storyEntities.find((entity) => entity.id === item.objectEntityId)?.canonicalName || '未知对象' }}</b>
              <small v-if="item.notes">{{ item.notes }}</small>
            </div>
            <button type="button" class="control-button secondary relation-edit-btn" @click="editRelationRow(item)">修改备注</button>
          </li>
        </ul>
        <p v-else class="resource-ledger-empty">尚未登记任何资料关系。</p>
      </div>
    </section>
    <section v-else class="settings-empty" data-testid="chronicle-archive-loading">
      <WorkbenchIcon name="users" :size="24" />
      <div>
        <b>档案馆尚未读取完成</b>
        <p>若读取失败，请重新进入此页重试；编辑草稿仍保留。</p>
        <button class="control-button secondary" type="button" :disabled="busy" @click="loadStoryEntities()">重新读取</button>
      </div>
    </section>
  </div>
</template>

<style scoped>
.chronicle-archive {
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

.vsc-archive-top-btn {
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

.vsc-archive-top-btn:hover:not(:disabled) {
  border-color: var(--vsc-accent, var(--jade));
  color: var(--vsc-accent, var(--jade));
}

.vsc-archive-top-btn.primary {
  background: var(--vsc-accent, var(--jade));
  border-color: var(--vsc-accent, var(--jade));
  color: var(--paper, #fff);
}

.vsc-archive-top-btn.primary:hover:not(:disabled) {
  color: var(--paper, #fff);
  opacity: 0.92;
}

.vsc-archive-top-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.story-filter-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
}

.story-filter-row > label {
  display: grid;
  gap: 4px;
  font-size: 12px;
  color: var(--vsc-fg-muted, var(--muted));
}

.story-catalog-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 18px 10px;
  border: 1px dashed var(--vsc-border, var(--line));
  border-radius: 6px;
  text-align: center;
  color: var(--vsc-fg-muted, var(--muted));
  font-size: 12px;
}

.story-catalog-empty p,
.story-catalog-empty-note {
  margin: 0;
  color: var(--vsc-fg-muted, var(--muted));
  font-size: 12px;
}

.story-form-banner {
  grid-column: 1 / -1;
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--vsc-border, var(--line));
}

.story-form-banner small {
  color: var(--vsc-fg-muted, var(--muted));
  font-size: 11.5px;
}

.story-entity-list > button > small.is-approved {
  color: var(--vsc-accent, var(--jade));
}

.relation-header > div {
  display: grid;
  gap: 2px;
}

.relation-header small {
  color: var(--vsc-fg-muted, var(--muted));
  font-size: 12px;
}

.relation-empty-callout {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
  padding: 10px 14px;
  border: 1px solid var(--vsc-border, var(--line));
  border-left: 3px solid var(--vsc-accent, var(--jade));
  border-radius: 6px;
  background: var(--vsc-bg-sidebar, var(--surface-raised));
  font-size: 12.5px;
}

.relation-empty-callout p {
  margin: 0;
}

.relation-builder-row {
  display: grid;
  grid-template-columns: minmax(140px, 1fr) minmax(160px, 1.2fr) minmax(140px, 1fr) auto;
  gap: 8px;
}

.relation-preset-bar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}

.relation-preset-bar small {
  color: var(--vsc-fg-muted, var(--muted));
  font-size: 11.5px;
}

.relation-preset-chip {
  flex: 0 0 auto;
  width: auto;
  height: 24px;
  padding: 0 10px;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: 999px;
  background: var(--vsc-bg-sidebar, var(--surface-raised));
  color: var(--vsc-fg, var(--ink));
  font: 500 11.5px/1 var(--sans);
  cursor: pointer;
  white-space: nowrap;
}

.relation-preset-chip:hover,
.relation-preset-chip.active {
  border-color: var(--vsc-accent, var(--jade));
  color: var(--vsc-accent, var(--jade));
  background: color-mix(in srgb, var(--jade) 10%, transparent);
}

.relation-records > li {
  justify-content: space-between;
}

.relation-record-main {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.relation-predicate-pill {
  padding: 1px 8px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--jade) 12%, transparent);
  color: var(--vsc-accent, var(--jade));
  font-size: 11.5px;
  font-weight: 500;
}

.chronicle-archive .relation-edit-btn {
  height: 26px;
  padding: 0 9px;
  font-size: 11.5px;
}

.story-page-tabs {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 16px;
  border-bottom: 1px solid var(--vsc-border, var(--line));
  background: var(--vsc-bg-editor, var(--surface));
}

.story-page-tab {
  height: 28px;
  padding: 0 12px;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: 999px;
  background: transparent;
  color: var(--vsc-fg-muted, var(--muted));
  font: 500 12px/1 var(--sans);
  cursor: pointer;
}

.story-page-tab.selected {
  color: var(--vsc-accent, var(--jade));
  border-color: color-mix(in srgb, var(--jade) 45%, var(--vsc-border, var(--line)));
  background: color-mix(in srgb, var(--jade) 10%, transparent);
  font-weight: 600;
}

.story-entity-section {
  flex: 1 1 auto;
  min-height: 0;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.story-entity-grid {
  flex: 1 1 auto;
  min-height: 0;
  display: grid;
  grid-template-columns: minmax(250px, 310px) minmax(0, 1fr);
  overflow: hidden;
}

.story-entity-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px;
  min-height: 0;
  overflow-y: auto;
  border-right: 1px solid var(--vsc-border, var(--line));
  background: var(--vsc-bg-sidebar, var(--surface-raised));
}

.story-catalog-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 12.5px;
}

.story-catalog-count {
  color: var(--vsc-fg-muted, var(--muted));
  font-size: 11.5px;
}

.story-entity-list > label,
.story-entity-form > label,
.resource-entry-form > label {
  display: grid;
  gap: 4px;
  font-size: 12px;
  color: var(--vsc-fg-muted, var(--muted));
}

.chronicle-archive input:not([type='checkbox']),
.chronicle-archive select,
.chronicle-archive :deep(textarea) {
  width: 100%;
  box-sizing: border-box;
  padding: 7px 10px;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: 5px;
  background: var(--vsc-bg-input, var(--surface));
  color: var(--vsc-fg, var(--ink));
  font: 13px/1.5 var(--sans);
}

.story-entity-list > button {
  display: grid;
  grid-template-columns: 22px minmax(0, 1fr) auto;
  align-items: center;
  gap: 8px;
  padding: 7px 10px;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: 6px;
  background: var(--vsc-bg-editor, var(--surface));
  color: var(--vsc-fg, var(--ink));
  text-align: left;
  cursor: pointer;
}

.story-entity-list > button > span {
  display: grid;
  place-items: center;
  width: 20px;
  height: 20px;
  border-radius: 4px;
  background: color-mix(in srgb, var(--jade) 12%, transparent);
  color: var(--vsc-accent, var(--jade));
  font-size: 11px;
  font-weight: 600;
}

.story-entity-list > button > b {
  font-size: 13px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.story-entity-list > button > small {
  font-size: 11px;
  color: var(--vsc-fg-muted, var(--muted));
}

.story-entity-list > button.selected {
  border-color: var(--vsc-accent, var(--jade));
  background: color-mix(in srgb, var(--jade) 8%, var(--vsc-bg-editor, var(--surface)));
}

.story-entity-form {
  min-height: 0;
  overflow-y: auto;
  padding: 16px 20px 28px;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  align-content: start;
  gap: 12px;
  max-width: 920px;
}

.story-entity-form :deep(.wide-field),
.story-entity-form > .section-action {
  grid-column: 1 / -1;
}

.section-action {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  padding-top: 8px;
  border-top: 1px solid var(--vsc-border, var(--line));
}

.resource-ledger,
.story-relation-form {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  padding: 16px 20px 28px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.resource-ledger > header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 14px;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: 6px;
  background: var(--vsc-bg-sidebar, var(--surface-raised));
}

.resource-ledger > header > div {
  display: flex;
  align-items: center;
  gap: 10px;
}

.resource-ledger > header span {
  display: grid;
  gap: 2px;
}

.resource-ledger > header small {
  color: var(--vsc-fg-muted, var(--muted));
  font-size: 12px;
}

.resource-ledger > header em {
  font-style: normal;
  font-size: 11.5px;
  color: var(--vsc-accent, var(--jade));
}

.resource-ledger-grid {
  display: grid;
  grid-template-columns: minmax(220px, 280px) minmax(0, 1fr);
  gap: 16px;
}

.resource-balance-column {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.resource-balance-column > button {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 9px 12px;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: 6px;
  background: var(--vsc-bg-sidebar, var(--surface-raised));
  color: var(--vsc-fg, var(--ink));
  cursor: pointer;
}

.resource-balance-column > button.selected {
  border-color: var(--vsc-accent, var(--jade));
  background: color-mix(in srgb, var(--jade) 8%, var(--vsc-bg-editor, var(--surface)));
}

.resource-entry-column {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.resource-current-balance {
  display: flex;
  align-items: baseline;
  gap: 10px;
  padding: 12px 14px;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: 6px;
  background: var(--vsc-bg-sidebar, var(--surface-raised));
}

.resource-current-balance > b {
  font-size: 20px;
  color: var(--vsc-accent, var(--jade));
}

.resource-current-balance > b.negative,
.resource-balance-column b.negative,
.resource-ledger-history b.decrease {
  color: var(--cinnabar, #c25744);
}

.resource-entry-form {
  display: grid;
  grid-template-columns: 200px minmax(0, 1fr) auto;
  align-items: end;
  gap: 10px;
  padding: 12px 14px;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: 6px;
}

.resource-ledger-history,
.story-relation-form > ul {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 6px;
}

.resource-ledger-history li,
.story-relation-form > ul > li {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  padding: 8px 12px;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: 6px;
  background: var(--vsc-bg-sidebar, var(--surface-raised));
  font-size: 12.5px;
}

.resource-ledger-history time,
.resource-ledger-history small,
.story-relation-form > ul small,
.resource-ledger-empty {
  color: var(--vsc-fg-muted, var(--muted));
  font-size: 12px;
}

.chronicle-archive .control-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 32px;
  padding: 0 12px;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: 5px;
  background: var(--vsc-bg-editor, var(--surface));
  color: var(--vsc-fg, var(--ink));
  font: 500 12.5px/1 var(--sans);
  cursor: pointer;
}

.chronicle-archive .control-button.primary {
  background: var(--vsc-accent, var(--jade));
  border-color: var(--vsc-accent, var(--jade));
  color: var(--paper, #fff);
}

.chronicle-archive .control-button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.settings-empty {
  flex: 1 1 auto;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 14px;
  padding: 36px;
  color: var(--vsc-fg-muted, var(--muted));
}

@media (max-width: 860px) {
  .story-entity-grid,
  .resource-ledger-grid,
  .story-entity-form,
  .resource-entry-form,
  .story-relation-form > div {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
