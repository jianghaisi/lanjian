<script setup>
import CatalogEntryActions from './CatalogEntryActions.vue'
import DeleteConfirmDialog from '../../../ui/DeleteConfirmDialog.vue'
import ArchivePageHeader from '../../../ui/ArchivePageHeader.vue'
import StudioIcon from '../../../ui/StudioIcon.vue'
import UiButton from '../../../ui/UiButton.vue'
import UiSelect from '../../../ui/UiSelect.vue'
import { beginAiTask, updateAiTask, findAiSession, dismissAiTask, latestAiTask } from '../../assistant/services/ai-task-session'
import { createPreviewPoller } from '../../../shared/ai-task/preview-poller'
import { resolveFindModelProfile } from '../services/find-model-profile'
import { computed, nextTick, onBeforeUnmount, ref, toRefs, watch } from 'vue'
import { useWorkspace } from '../../../app/workspace-context'

// catalogHost 是挂载 Teleport 的宿主元素；显式声明成对象，模板才能接受 HTMLElement。
const workspace = useWorkspace()
const {
  activeIdeas,
  addResearchToMaterials,
  approveCanonicalEvent,
  beginEventCandidate,
  beginEventCandidateFromIdea,
  busy,
  canonicalEvents,
  createEventCandidate,
  cancelIdeaCreation,
  cancelSourceCard,
  creatingIdea,
  creatingSource,
  current,
  deleteSourceCard,
  formatRevisionTime,
  eventDraft,
  ideaDraft,
  ideaDraftDirty,
  ideaSourceIssue,
  ideaSourceTask,
  loadIdeaSource,
  manualSources,
  materialSearch,
  materialSection,
  materialSectionInfo,
  openIdea,
  openSourceCard,
  researchQuery,
  researchResult,
  researchProgress,
  researchSourcesIssue,
  runResearch,
  continueResearch,
  pauseResearch,
  cancelResearch,
  closeResearchProgress,
  saveIdea,
  saveSourceCard,
  selectedEventSource,
  selectedIdeaId,
  selectedIdea,
  selectedIdeaSourceOption,
  selectedSource,
  selectedSourceId,
  sourceCards,
  sourceDiscardOpen,
  sourceDraft,
  sourceDraftDirty,
  sourceSaveIssue,
  sourceSaveState,
  sourceOriginLabel,
  startIdea,
  startSourceCard,
  flushSourceSave,
  resolveSourceDiscard,
  visibleMaterialSources,
  webSources
} = toRefs(workspace)
const workbench = ref(null)

// 类别只用于整理参考资料，不改变灵感的保存语义。
const ideaTargetLabels = {
  character: '人物',
  location: '地点',
  item: '物品',
  organization: '组织',
  world_rule: '世界规则',
  event: '事件',
  outline: '剧情走向'
}
const ideaTargetOptions = [{ value: '', label: '全部类别' }, ...Object.entries(ideaTargetLabels).map(([value, label]) => ({ value, label }))]
const ideaTargetMarks = { character: '人', location: '地', item: '物', organization: '组', world_rule: '规', event: '事', outline: '纲' }
const ideaTargetFilter = ref('')
const ideaQuery = ref('')
const ideaQueryTerm = computed(() => ideaQuery.value.trim().toLowerCase())
const filteredIdeas = computed(() => {
  const term = ideaQueryTerm.value
  return activeIdeas.value.filter((idea) =>
    (!ideaTargetFilter.value || (idea.targetType || '') === ideaTargetFilter.value)
    && (!term || `${idea.title || ''}\n${idea.content || ''}`.toLowerCase().includes(term)))
})
function ideaTargetMark(value) {
  return ideaTargetMarks[value] || ''
}

// 我的资料按来源筛选：人工导入 / 群聊导入 / 知识库导入，与灵感便签的状态筛选同构。
const materialOriginFilter = ref('')
const materialOriginOf = (source) =>
  source.provider === 'group-chat' ? 'group-chat'
    : source.provider === 'inspiration-library' ? 'inspiration-library'
      : 'human'
const materialOriginCounts = computed(() => {
  const counts = { human: 0, 'group-chat': 0, 'inspiration-library': 0 }
  for (const source of manualSources.value) counts[materialOriginOf(source)] += 1
  return counts
})
const filteredManualSources = computed(() =>
  materialOriginFilter.value
    ? visibleMaterialSources.value.filter((source) => materialOriginOf(source) === materialOriginFilter.value)
    : visibleMaterialSources.value
)
// —— AI 找情节：只在已提取的情节卡片里筛选，不读原文、不新建内容 ——
// 素材工作台的 scope 不带 desktop；回退到 preload 暴露的同一桥接对象。
const findApi = workspace.desktop || window.novelDesktop
const findSession = findAiSession(current.value?.id)
const { open: findOpen, query: findQuery, busy: findBusy, hits: findHits, notice: findNotice, error: findError, picked: findPicked, generation: findGeneration, taskId: findTaskId, status: findStatus, operationId: findOperationId } = findSession
const findPreview = ref(null)
const sourceDiscardDialog = ref(null)
const findReturnFocus = ref(null)
const sourceDiscardReturnFocus = ref(null)
const findOwnerBookId = ref(current.value?.id || null)
const findInput = ref(null)

function restoreDialogFocus(target) {
  if (target?.isConnected && !target.closest('[inert]') && (document.activeElement === document.body || document.activeElement?.closest('dialog'))) {
    target.focus({ preventScroll: true })
  }
}

async function openFindDialog() {
  if (findOpen.value) return
  findReturnFocus.value = document.activeElement instanceof HTMLElement ? document.activeElement : null
  findOwnerBookId.value = current.value?.id || null
  findOpen.value = true
  await nextTick()
  findInput.value?.focus()
}

function closeFindDialog() {
  if (findStatus.value === 'running') { void cancelFind(); return }
  findOpen.value = false
  findPreview.value = null
  restoreDialogFocus(findReturnFocus.value)
  findReturnFocus.value = null
}
async function cancelFind() {
  if (findStatus.value !== 'running') { closeFindDialog(); return }
  findGeneration.value += 1
  findStatus.value = 'cancelled'
  findBusy.value = false
  findError.value = ''
  findNotice.value = '查找已取消'
  findPreview.value = null
  updateAiTask(findTaskId.value, 'cancelled', findNotice.value)
  closeFindDialog()
  if (findOperationId.value) {
    try { await findApi.inspiration.cancelFind(findOperationId.value) }
    catch (error) { findNotice.value = error?.message || '停止模型请求失败；本次结果不会写入列表' }
  }
}
function dismissFind() {
  if (findStatus.value === 'running') { void cancelFind(); return }
  dismissAiTask(findTaskId.value)
  findTaskId.value = null
  findStatus.value = 'idle'
  findHits.value = []
  findPicked.value = []
  findNotice.value = ''
  findError.value = ''
  closeFindDialog()
}
function dismissResearch() {
  const taskId = latestAiTask(current.value?.path, '联网采风')?.taskId
  cancelResearch.value()
  if (taskId) dismissAiTask(taskId)
}

defineExpose({ openFindDialog })

function cancelSourceDiscard() {
  resolveSourceDiscard.value(false)
}

function confirmSourceDiscard() {
  resolveSourceDiscard.value(true)
}

function finishSourceDiscardClose() {
  if (sourceDiscardOpen.value) resolveSourceDiscard.value(false)
  restoreDialogFocus(sourceDiscardReturnFocus.value)
  sourceDiscardReturnFocus.value = null
}

watch(sourceDiscardOpen, async (open) => {
  if (open) {
    sourceDiscardReturnFocus.value = document.activeElement instanceof HTMLElement ? document.activeElement : null
    await nextTick()
    if (!sourceDiscardDialog.value?.open) sourceDiscardDialog.value?.showModal()
    sourceDiscardDialog.value?.querySelector('[autofocus]')?.focus()
  } else if (sourceDiscardDialog.value?.open) {
    sourceDiscardDialog.value.close()
  }
}, { flush: 'sync', immediate: true })

watch(() => current.value?.id, (bookId) => {
  if (bookId === findOwnerBookId.value) return
  if (findBusy.value && findOperationId.value) void findApi.inspiration.cancelFind(findOperationId.value).catch(() => {})
  findPreview.value = null
  findGeneration.value += 1
  if (findBusy.value) updateAiTask(findTaskId.value, 'failed', '已切换作品，请重新查找')
  findBusy.value = false
  findStatus.value = 'failed'
  findOwnerBookId.value = bookId || null
  findOpen.value = false
})

async function configuredFindProfile() {
  const { settings } = await findApi.modelConnections.book()
  return resolveFindModelProfile(settings)
}

async function runFind() {
  if (findBusy.value || !findQuery.value.trim()) return
  const generation = ++findGeneration.value
  const bookId = current.value?.id || null
  findOwnerBookId.value = bookId
  findBusy.value = true
  findStatus.value = 'running'
  findNotice.value = ''
  findPreview.value = null
  findHits.value = []
  findPicked.value = []
  const taskId = beginAiTask(current.value, 'AI 找情节', 'find', '正在查找情节…')
  findError.value = ''
  const operationId = crypto.randomUUID()
  findOperationId.value = operationId
  findTaskId.value = taskId
  // 预览读取失败不影响查找结果本身。
  const previewPoller = createPreviewPoller({ intervalMs: 300 })
  previewPoller.start(
    () => generation === findGeneration.value && current.value?.id === bookId ? findApi.inspiration.findPreview(operationId) : Promise.resolve(undefined),
    (preview) => { if (preview !== undefined && generation === findGeneration.value && findOpen.value) findPreview.value = preview }
  )
  try {
    const profile = await configuredFindProfile()
    if (generation !== findGeneration.value || current.value?.id !== bookId) return
    const result = await findApi.inspiration.findCards({ query: findQuery.value.trim(), profile, limit: 8, operationId })
    if (generation !== findGeneration.value) return
    if (current.value?.id !== bookId) {
      updateAiTask(taskId, 'failed', '已切换作品，请重新查找')
      return
    }
    findHits.value = result.hits
    findNotice.value = result.notice || (result.hits.length ? `找到 ${result.hits.length} 条情节` : '没有找到匹配的情节')
    updateAiTask(taskId, 'completed', findNotice.value)
    findStatus.value = 'completed'
  } catch (error) {
    if (generation === findGeneration.value && current.value?.id === bookId) {
      findNotice.value = error?.message || '查找失败，请检查模型设置。'
      findError.value = findNotice.value
      findStatus.value = 'failed'
      updateAiTask(taskId, 'failed', findNotice.value)
    }
  } finally {
    previewPoller.stop()
    if (generation === findGeneration.value) findPreview.value = null
    if (generation === findGeneration.value) findBusy.value = false
  }
}
function toggleFound(id) {
  findPicked.value = findPicked.value.includes(id)
    ? findPicked.value.filter((item) => item !== id)
    : [...findPicked.value, id]
}
async function importFound() {
  if (findBusy.value || !findPicked.value.length) return
  const bookId = findOwnerBookId.value
  if (!bookId) { findNotice.value = '请先打开一部作品。'; return }
  if (current.value?.id !== bookId) { findNotice.value = '作品已切换，请重新查找。'; return }
  const generation = ++findGeneration.value
  findBusy.value = true
  try {
    const cards = findHits.value
      .filter((hit) => findPicked.value.includes(hit.card.id))
      .map((hit) => ({ cardId: hit.card.id, sourceVersion: hit.card.sourceVersion }))
    const preview = await findApi.inspiration.prepareSelection({ bookId, cards, operationId: crypto.randomUUID() })
    if (generation !== findGeneration.value || current.value?.id !== bookId) return
    const receipt = await findApi.inspiration.commitSelection(preview.token)
    if (generation !== findGeneration.value || current.value?.id !== bookId) return
    findNotice.value = `已把 ${receipt.items.length} 条收入《${preview.bookTitle}》。`
    findHits.value = []
    findPicked.value = []
    findQuery.value = ''
    await workspace.refreshWorkflow?.()
  } catch (error) {
    if (generation === findGeneration.value && current.value?.id === bookId) {
      findNotice.value = error?.message || '收入失败，请重试。'
    }
  } finally {
    if (generation === findGeneration.value) findBusy.value = false
  }
}
const deleteKind = ref('idea')
const deleteError = ref('')
async function beginCapture(kind) {
  if (kind === 'idea') {
    startIdea.value()
    if (!creatingIdea.value) return
    hideDeletedIdeaEditor.value = false
    deletedIdeaId.value = ''
  } else {
    sourceDeleteError.value = ''
    await startSourceCard.value()
  }
  await nextTick()
  if (!(kind === 'idea' ? creatingIdea.value : creatingSource.value)) return
  const selector = kind === 'idea' ? '[data-testid="idea-title-input"]' : '[data-testid="source-detail-editor"] input'
  workbench.value?.querySelector(selector)?.focus()
}
// 只比较作者输入；列表/保存回执刷新不会触发二次保存。
const ideaSnapshot = () => JSON.stringify([ideaDraft.value.title, ideaDraft.value.content, ideaDraft.value.targetType || ''])
const persistedIdea = ref(ideaSnapshot())
const ideaSaveState = ref('idle')
const ideaSaveIssue = ref('')
const savingIdea = ref(false)
let pendingIdeaSave
const deleteTarget = ref(null)
const deletingIdea = ref(false)
const deletedIdeaId = ref('')
const sourceDeleteError = ref('')
const hideDeletedIdeaEditor = ref(false)

async function flushIdeaSave() {
  if (pendingIdeaSave) {
    try { await pendingIdeaSave } catch { return null }
    if (ideaSaveState.value === 'error') return null
  }
  if (!ideaDraft.value.title.trim() || !ideaDraft.value.content.trim()) return null
  if (ideaSnapshot() === persistedIdea.value) return selectedIdea.value
  const submitted = ideaSnapshot()
  const path = current.value?.path
  savingIdea.value = true
  ideaSaveState.value = 'saving'
  ideaSaveIssue.value = ''
  const operation = saveIdea.value({ quiet: true })
  pendingIdeaSave = operation
  try {
    const saved = await operation
    if (current.value?.path !== path) return null
    if (!saved) { ideaSaveState.value = 'error'; ideaSaveIssue.value = '保存没有返回结果，请点击“重试”。'; return null }
    // 保存回执只覆盖提交时的文本，避免抹掉在途的新输入。
    if (ideaSnapshot() === submitted) {
      ideaDraft.value.title = saved.title
      ideaDraft.value.content = saved.content
      ideaDraft.value.targetType = saved.targetType || ''
      persistedIdea.value = ideaSnapshot()
    } else persistedIdea.value = submitted
    ideaSaveState.value = 'saved'
    return saved
  } catch (error) {
    if (current.value?.path === path) {
      ideaSaveState.value = 'error'
      ideaSaveIssue.value = error?.message || '保存失败，请点击“重试”。'
    }
    return null
  } finally {
    if (pendingIdeaSave === operation) pendingIdeaSave = null
    savingIdea.value = false
  }
}
async function selectIdea(idea) {
  if (creatingIdea.value) {
    if (!cancelIdeaCreation.value()) return
  } else if (ideaDraftDirty.value && !window.confirm('这条灵感还有修改尚未保存。放弃修改并继续吗？')) return
  hideDeletedIdeaEditor.value = false
  openIdea.value(idea, true)
}
async function createIdea() {
  await beginCapture('idea')
}
function cancelIdeaDraft() {
  if (!cancelIdeaCreation.value()) return
  deletedIdeaId.value = ''
  hideDeletedIdeaEditor.value = false
  persistedIdea.value = ideaSnapshot()
  ideaSaveState.value = 'idle'
}
async function cancelSourceDraft() {
  if (await cancelSourceCard.value()) sourceDeleteError.value = ''
}
watch(() => [selectedIdeaId.value, creatingIdea.value, current.value?.path], ([, creating, path], [, previousCreating, previousPath]) => {
  if (savingIdea.value || (previousCreating && !creating && previousPath === path)) return
  persistedIdea.value = ideaSnapshot()
  ideaSaveState.value = 'idle'
  ideaSaveIssue.value = ''
}, { flush: 'post' })
watch(activeIdeas, (items) => {
  const selectedId = selectedIdeaId.value
  if (selectedId && !items.some((idea) => idea.id === selectedId)) {
    selectedIdeaId.value = ''
    creatingIdea.value = false
    ideaDraft.value = { title: '', content: '', targetType: '' }
    deletedIdeaId.value = selectedId
    hideDeletedIdeaEditor.value = true
  }
}, { deep: false })
onBeforeUnmount(() => {
  findOpen.value = false
  resolveSourceDiscard.value(false)
  if (findStatus.value === 'running') void cancelFind()
  findPreview.value = null
  if (sourceDiscardDialog.value?.open) sourceDiscardDialog.value.close()
})

function requestSourceDeletion() {
  const source = selectedSource.value
  if (!source || busy.value || deletingIdea.value) return
  deleteKind.value = 'source'
  deleteTarget.value = source
  deleteError.value = ''
}

function requestIdeaDeletion() {
  const idea = selectedIdea.value
  if (!idea || busy.value || deletingIdea.value) return
  deleteKind.value = 'idea'
  deleteTarget.value = idea
  deleteError.value = ''
}

function cancelDeletion() {
  if (deletingIdea.value) return
  deleteTarget.value = null
  deleteError.value = ''
}

async function confirmDeletion() {
  const target = deleteTarget.value
  if (!target || deletingIdea.value) return
  deletingIdea.value = true
  deleteError.value = ''
  try {
    if (deleteKind.value === 'source') {
      const removed = await deleteSourceCard.value(target)
      if (!removed) throw new Error('资料未能删除，请重试。')
      sourceDeleteError.value = ''
    } else {
      if (pendingIdeaSave) { try { await pendingIdeaSave } catch { /* 删除仍可继续 */ } }
      const removed = await workspace.deleteIdea(target.id)
      if (!removed) throw new Error('灵感未能删除，请重试。')
      selectedIdeaId.value = ''
      creatingIdea.value = false
      ideaDraft.value = { title: '', content: '', targetType: '' }
      persistedIdea.value = ideaSnapshot()
      deletedIdeaId.value = target.id
      hideDeletedIdeaEditor.value = false
    }
    deleteTarget.value = null
  } catch (error) {
    deleteError.value = error?.message || '删除失败，请重试。'
    if (deleteKind.value === 'source') sourceDeleteError.value = deleteError.value
  } finally {
    deletingIdea.value = false
  }
}
</script>

<template>
  <div ref="workbench" class="source-editor material-workbench archive-page">
    <ArchivePageHeader eyebrow="02 / SOURCE ARCHIVE · 创作素材" :title="materialSectionInfo.title" :description="materialSectionInfo.description">
      <div v-if="materialSection === 'notes'" class="idea-header-tools">
        <label class="idea-search">
          <StudioIcon name="search" :size="15" />
          <input v-model="ideaQuery" type="search" data-testid="idea-search" aria-label="搜索便签" placeholder="搜索便签" />
        </label>
        <div class="idea-category-filter" data-testid="idea-target-filter">
          <UiSelect
            v-model="ideaTargetFilter"
            :options="ideaTargetOptions"
            aria-label="按类别筛选灵感"
            size="sm"
            test-id="idea-target-select"
            class="idea-category-select"
          />
        </div>
      </div>
      <div v-else-if="materialSection === 'manual'" class="idea-header-tools">
        <label class="idea-search">
          <StudioIcon name="search" :size="15" />
          <input
            v-assist-field="{
              id: 'AppShell.materialSearch',
              read: () => materialSearch,
              write: (value) => {
                materialSearch = String(value)
              }
            }"
            v-model="materialSearch"
            type="search"
            data-testid="material-search"
            aria-label="搜索我的资料"
            placeholder="搜索我的资料"
          />
        </label>
        <div class="material-counts idea-status-counts" role="group" aria-label="按来源筛选我的资料">
          <UiButton variant="secondary" size="sm" type="button" :aria-pressed="materialOriginFilter === ''" data-testid="material-origin-all" @click="materialOriginFilter = ''">全部 {{ manualSources.length }}</UiButton>
          <UiButton variant="secondary" size="sm" type="button" :aria-pressed="materialOriginFilter === 'human'" data-testid="material-origin-human" @click="materialOriginFilter = 'human'">人工导入 {{ materialOriginCounts.human }}</UiButton>
          <UiButton variant="secondary" size="sm" type="button" :aria-pressed="materialOriginFilter === 'group-chat'" data-testid="material-origin-group" @click="materialOriginFilter = 'group-chat'">群聊导入 {{ materialOriginCounts['group-chat'] }}</UiButton>
          <UiButton variant="secondary" size="sm" type="button" :aria-pressed="materialOriginFilter === 'inspiration-library'" data-testid="material-origin-library" @click="materialOriginFilter = 'inspiration-library'">知识库导入 {{ materialOriginCounts['inspiration-library'] }}</UiButton>
        </div>
        <UiButton class="ai-function-button" variant="secondary" size="sm" type="button" :aria-pressed="findOpen" data-testid="material-ai-find" @click="openFindDialog">
          <StudioIcon name="spark" :size="15" />让 AI 找情节
        </UiButton>
      </div>
      <div v-else-if="materialSection === 'research'" class="research-compose">
        <label
          ><span>关键词</span
          ><input
            v-assist-field="{
              id: 'AppShell.researchQuery',
              read: () => researchQuery,
              write: (value) => {
                researchQuery = String(value)
              }
            }"
            v-model="researchQuery"
            type="text"
            placeholder="例如：KING；重点寻找人物反差、热梗、争议观点与可改编事件"
          /></label
        ><UiButton
          class="ai-function-button"
          variant="secondary"
          size="sm"
          type="button"
          data-testid="start-online-research"
          :disabled="busy || !researchQuery.trim()"
          @click="runResearch"
        >
          <StudioIcon name="research" :size="15" />开始联网采风
        </UiButton>
      </div>
    </ArchivePageHeader>

    <section
      v-if="materialSection === 'notes'"
      class="material-section material-ideas-view"
      data-testid="material-notes-view"
    >
      <div class="material-catalog-view idea-catalog-view">
        <aside class="material-catalog source-list idea-catalog">
          <header class="idea-catalog-tools material-catalog-tools">
            <b>我的灵感</b>
            <UiButton variant="secondary" size="sm" type="button" data-testid="new-idea" @click="createIdea">
              <StudioIcon name="plus" :size="15" />新建
            </UiButton>
          </header>
          <div class="material-source-list idea-list" data-testid="idea-list">
            <button
              v-for="idea in filteredIdeas"
              :key="idea.id"
              type="button"
              :class="{ selected: selectedIdeaId === idea.id }"
              @click="selectIdea(idea)"
            >
              <span>
                <b><i v-if="idea.targetType" class="idea-target-mark" :data-target="idea.targetType">{{ ideaTargetMark(idea.targetType) }}</i>{{ idea.title }}</b>
                <small>{{ idea.content }}</small>
              </span>
            </button>
            <p v-if="!filteredIdeas.length">{{ activeIdeas.length ? (ideaQueryTerm ? '没有匹配的便签，换个词再找。' : '这个筛选下还没有便签。') : '写下一条想法，以后随时回来补充。' }}</p>
          </div>
        </aside>
        <form
          v-if="!hideDeletedIdeaEditor && (creatingIdea || (selectedIdea && selectedIdea.id !== deletedIdeaId))"
          class="source-detail-editor source-capture idea-editor"
          data-testid="idea-editor"
          @submit.prevent="flushIdeaSave"
        >
          <header class="idea-editor-heading">
            <b>{{ creatingIdea ? '新建灵感' : '整理我的灵感' }}</b>
            <label class="idea-header-category"><span>类别</span>
              <select v-model="ideaDraft.targetType" data-testid="idea-target-type">
                <option value="">不指定</option>
                <option v-for="(label, value) in ideaTargetLabels" :key="value" :value="value">{{ label }}</option>
              </select>
            </label>
          </header>
          <label class="idea-title">标题
            <input
              v-assist-field="{
                id: 'AppShell.ideaDraft.title',
                read: () => ideaDraft.title,
                write: (value) => {
                  ideaDraft.title = String(value)
                },
                identity: () => ideaDraft
              }"
              v-model="ideaDraft.title"
              maxlength="200"
              data-testid="idea-title-input"
              placeholder="一句能认出来的名字"
            />
          </label>
          <label class="idea-body"
            >想法<textarea
              v-assist-field="{
                id: 'AppShell.ideaDraft.content',
                read: () => ideaDraft.content,
                write: (value) => {
                  ideaDraft.content = String(value)
                },
                identity: () => ideaDraft
              }"
              v-model="ideaDraft.content"
              maxlength="50000"
              data-testid="idea-content-input"
              placeholder="人物反差、世界规则、桥段、冲突或一句对白都可以……"
            ></textarea>
          </label>
          <details v-if="selectedIdea?.generationSource" class="idea-origin" data-testid="idea-origin">
            <summary>
              <span>
                <b>查看 AI 候选来源</b>
                <small v-if="ideaSourceTask">{{ ideaSourceTask.mode === 'diverge' ? '灵感发散' : '梗概方案' }} · {{ formatRevisionTime(ideaSourceTask.createdAt) }} · {{ ideaSourceTask.model }}</small>
                <small v-else>{{ ideaSourceIssue || '正在读取来源……' }}</small>
              </span>
              <i aria-hidden="true">›</i>
            </summary>
            <div v-if="selectedIdeaSourceOption" data-testid="idea-origin-content">
              <b>{{ selectedIdeaSourceOption.title }}</b>
              <p>{{ selectedIdeaSourceOption.content }}</p>
              <small>{{ selectedIdeaSourceOption.rationale }}</small>
              <em>当前便签可能经过你的修改；这里始终显示当时被采用的原候选。</em>
            </div>
            <div v-else-if="ideaSourceIssue" class="idea-origin-error">
              <p>{{ ideaSourceIssue }}</p>
              <UiButton variant="secondary" size="sm"
                type="button"
                @click="loadIdeaSource(selectedIdea.generationSource)"
              >
                重新读取
              </UiButton>
            </div>
          </details>
          <footer class="idea-save-actions">
            <span class="idea-save-status" role="status" data-testid="idea-save-status">{{
              creatingIdea ? '填写标题和想法后建立灵感' :
              ideaSaveState === 'saving' ? '保存中…' : ideaSaveState === 'error' ? (ideaSaveIssue || '保存失败，请点击“重试”') :
              ideaDraftDirty ? '尚未保存，请点击保存' : '已保存'
            }}</span>
            <UiButton v-if="ideaSaveState === 'error' && !creatingIdea" variant="secondary" size="sm" type="button" @click="flushIdeaSave">重试</UiButton>
            <CatalogEntryActions :stage="creatingIdea ? 'draft' : 'saved'" create-label="建立灵感" create-test-id="create-idea" save-test-id="save-idea" delete-test-id="delete-idea"
              :create-disabled="busy || !ideaDraft.title.trim() || !ideaDraft.content.trim()"
              :save-disabled="busy || ideaSaveState === 'saving'" :delete-disabled="busy || deletingIdea"
              @cancel="cancelIdeaDraft" @save="flushIdeaSave" @delete="requestIdeaDeletion" />
          </footer>
        </form>
        <div v-else class="material-detail-empty">
          <i>灵</i><b>先记下一条灵感</b>
          <p>先写下来，之后随时回来修改。</p>
          <UiButton variant="secondary" size="sm" type="button" @click="beginCapture('idea')">新建灵感</UiButton>
        </div>
      </div>
    </section>

    <section
      v-else-if="materialSection === 'manual' && researchSourcesIssue"
      class="material-section material-source-locked"
      data-testid="material-source-ledger-locked"
    >
      <i>锁</i>
      <div>
        <b>我的资料暂时只读锁定</b>
        <p>{{ researchSourcesIssue.message }} 岚笺没有把损坏账本当作空素材库，也不会自动覆盖或移走它。</p>
        <small
          >正文、正式大纲、资料卡与既有事件仍可使用；请先人工核对项目内 `.webnovel/research/sources.json`。</small
        >
      </div>
    </section>

    <section
      v-else-if="materialSection === 'manual'"
      class="material-section material-catalog-view"
      data-testid="material-manual-view"
    >
      <div v-if="findOpen" class="source-detail-editor ai-find-panel" data-testid="material-ai-find-dialog">
        <header><b>让 AI 找情节</b><UiButton variant="ghost" size="sm" type="button" @click="dismissFind">关闭</UiButton></header>
        <p>使用本书模型设置，只在已提取的情节卡片中查找。预览只供阅读，取消或关闭即丢弃。</p>
        <textarea ref="findInput" v-model="findQuery" maxlength="500" placeholder="想找什么情节？例如：背叛之后的复仇，要几种不同处理方式"></textarea>
        <p v-if="findPreview" role="status">{{ findPreview.message }}<span v-if="findPreview.transport === 'staged'"> · 当前模型不提供流式文字</span></p>
        <pre v-if="findPreview?.content" class="preview-content" data-testid="find-live-preview">{{ findPreview.content }}</pre>
        <p v-if="findNotice && !findError" role="status">{{ findNotice }}</p>
        <p v-if="findError" role="alert">{{ findError }}</p>
        <div v-if="findHits.length" class="ai-find-hits">
          <label v-for="hit in findHits" :key="hit.card.id"><input type="checkbox" :checked="findPicked.includes(hit.card.id)" @change="toggleFound(hit.card.id)" /><span><b>{{ hit.card.title }}</b><small>{{ hit.reason }}</small></span></label>
        </div>
        <footer>
          <UiButton v-if="findBusy" variant="secondary" size="sm" type="button" @click="cancelFind">取消</UiButton>
          <UiButton v-if="findHits.length" variant="secondary" size="sm" type="button" :disabled="findBusy || !findPicked.length" @click="importFound">收入所选的 {{ findPicked.length }} 条</UiButton>
          <UiButton variant="primary" size="sm" type="button" :disabled="findBusy || !findQuery.trim()" @click="runFind">{{ findBusy ? '正在找…' : '开始找' }}</UiButton>
        </footer>
      </div>

      <dialog ref="sourceDiscardDialog" class="operation-dialog operation-dialog--confirm" aria-labelledby="source-discard-title" data-testid="source-discard-dialog" @cancel.prevent="cancelSourceDiscard" @close="finishSourceDiscardClose">
        <header class="operation-dialog__header"><div><h2 id="source-discard-title">放弃未保存的修改？</h2></div><UiButton variant="ghost" icon-only type="button" aria-label="关闭" @click="cancelSourceDiscard"><StudioIcon name="close" :size="18" /></UiButton></header>
        <div class="operation-dialog__body"><p>当前资料还有未保存内容，确认离开将丢弃这些修改。</p></div>
        <footer class="operation-dialog__footer"><UiButton variant="secondary" autofocus type="button" @click="cancelSourceDiscard">继续编辑</UiButton><UiButton variant="danger" type="button" @click="confirmSourceDiscard">放弃修改</UiButton></footer>
      </dialog>

      <aside class="material-catalog source-list">
        <header class="idea-catalog-tools material-catalog-tools">
          <b>我的资料</b>
          <UiButton variant="secondary" size="sm"
            type="button"
            data-testid="new-manual-source"
            title="新建资料"
            aria-label="新建资料"
            @click="beginCapture('source')"
          >
            <StudioIcon name="plus" :size="15" />新建
          </UiButton>
        </header>
        <div class="material-source-list">
          <button
            v-for="source in filteredManualSources"
            :key="source.id"
            type="button"
            :class="{ selected: selectedSourceId === source.id }"
            @click="openSourceCard(source)"
          >
            <span
              ><b>{{ source.title }}</b
              ><small
                >{{ sourceOriginLabel(source) }} ·
                {{ source.excerpt || source.userNotes }}</small
              ></span
            ><em>查看</em>
          </button>
          <p v-if="!filteredManualSources.length">
            {{ manualSources.length ? '没有符合筛选条件的资料。' : '还没有我的资料。可以手动新建，或到知识库把参考小说里的情节收进来。' }}
          </p>
        </div>
      </aside>
      <form
        v-if="creatingSource || selectedSource"
        class="source-detail-editor source-capture"
        data-testid="source-detail-editor"
        @submit.prevent="creatingSource ? saveSourceCard() : flushSourceSave()"
      >
        <header>
          <div><b>{{ creatingSource ? '新建资料' : '整理我的资料' }}</b></div>
        </header>
        <label class="source-title"
          >标题<input data-testid="source-title-input"
            v-assist-field="{
              id: 'AppShell.sourceDraft.title',
              read: () => sourceDraft.title,
              write: (value) => {
                sourceDraft.title = String(value)
              },
              identity: () => sourceDraft
            }"
            v-model="sourceDraft.title"
            maxlength="200"
            placeholder="给这段资料起个名字"
        /></label>
        <label class="source-body"
          >内容<textarea
            v-assist-field="{
              id: 'AppShell.sourceDraft.excerpt',
              read: () => sourceDraft.excerpt,
              write: (value) => {
                sourceDraft.excerpt = String(value)
              },
              identity: () => sourceDraft
            }"
            v-model="sourceDraft.excerpt"
            maxlength="20000"
            data-testid="source-content-input"
            placeholder="把想留着的文字粘贴或写在这里"
          ></textarea></label
        >
        <p v-if="sourceDeleteError" class="workspace-action-hint" role="alert" data-testid="source-delete-error">{{ sourceDeleteError }}</p>
        <footer class="idea-save-actions">
          <span class="idea-save-status" role="status">{{ creatingSource ? '填写标题和内容后建立资料卡' : sourceSaveState === 'saving' ? '保存中…' : sourceSaveState === 'error' ? (sourceSaveIssue || '保存失败，请点击“重试”') : sourceDraftDirty ? '尚未保存，请点击保存' : '已保存' }}</span>
          <UiButton v-if="sourceSaveState === 'error' && !creatingSource" variant="secondary" size="sm" type="button" @click="flushSourceSave">重试</UiButton>
          <CatalogEntryActions :stage="creatingSource ? 'draft' : 'saved'" create-label="建立资料卡" create-test-id="create-manual-source" save-test-id="save-manual-source" delete-test-id="delete-manual-source"
            :create-disabled="busy || !sourceDraft.title.trim() || !(sourceDraft.excerpt.trim() || sourceDraft.userNotes.trim())"
            :save-disabled="busy || sourceSaveState === 'saving'" :delete-disabled="busy || deletingIdea"
            @cancel="cancelSourceDraft" @save="flushSourceSave" @delete="requestSourceDeletion" />
        </footer>
      </form>
      <div v-else class="material-detail-empty">
        <i>札</i><b>从左侧选择一条资料</b>
        <UiButton variant="secondary" size="sm" type="button" @click="beginCapture('source')">新建资料</UiButton>
      </div>
    </section>

    <section
      v-else-if="materialSection === 'research' && researchSourcesIssue"
      class="material-section material-source-locked"
      data-testid="material-source-ledger-locked"
    >
      <i>锁</i>
      <div>
        <b>联网采风入库暂时锁定</b>
        <p>{{ researchSourcesIssue.message }} 新采风不会写进一个伪装为空的账本。</p>
        <small>原始文件保持不变；正文与正式大纲仍可继续编辑。</small>
      </div>
    </section>

    <section
      v-else-if="materialSection === 'research'"
      class="material-section material-research-view"
      data-testid="material-research-view"
    >
      <div v-if="researchProgress.visible && researchProgress.status !== 'idle'" class="source-detail-editor research-preview-panel" data-testid="research-task-modal">
        <header><b>{{ researchResult ? '联网采风 · 结果' : '联网采风 · 只读预览' }}</b><UiButton variant="ghost" size="sm" type="button" @click="dismissResearch">关闭</UiButton></header>
        <p role="status">{{ researchProgress.detail }}<span v-if="researchProgress.preview?.transport === 'staged'"> · 接口未返回流式文字，显示真实处理阶段</span></p>
        <pre v-if="researchProgress.preview?.content && !researchResult" class="preview-content" data-testid="research-live-preview">{{ researchProgress.preview.content }}</pre>
        <template v-if="researchResult">
          <p>{{ researchResult.webSearchCalls }} 次联网搜索 · {{ researchResult.sources.length }} 个可追溯来源</p>
          <div class="research-content">{{ researchResult.content }}</div>
          <details v-if="researchResult.sources.length"><summary>查看来源</summary><a v-for="item in researchResult.sources" :key="item.url" :href="item.url" target="_blank" rel="noreferrer">{{ item.title }}</a></details>
        </template>
        <footer>
          <UiButton v-if="researchProgress.status === 'running'" variant="secondary" size="sm" type="button" @click="pauseResearch">暂停</UiButton>
          <UiButton v-if="researchProgress.status === 'paused'" variant="secondary" size="sm" type="button" @click="continueResearch">继续</UiButton>
          <UiButton v-if="researchResult" variant="secondary" size="sm" type="button" @click="continueResearch">继续采风</UiButton>
          <UiButton v-if="researchResult?.sources?.length" variant="primary" size="sm" type="button" @click="addResearchToMaterials">保存为采风资料</UiButton>
          <UiButton v-if="researchProgress.status === 'running' || researchProgress.status === 'paused'" variant="danger" size="sm" type="button" @click="cancelResearch">终止</UiButton>
        </footer>
      </div>
      <div class="material-catalog-layout">
        <aside class="material-catalog source-list">
          <header>
            <div><b>采风资料</b></div>
            <label class="idea-search"
              ><StudioIcon name="search" :size="15" /><input
                v-assist-field="{
                  id: 'AppShell.materialSearch',
                  read: () => materialSearch,
                  write: (value) => {
                    materialSearch = String(value)
                  }
                }"
                v-model="materialSearch"
                type="search"
                data-testid="research-search"
                aria-label="搜索采风资料"
                placeholder="搜索采风资料"
            /></label>
          </header>
          <div class="material-source-list">
            <button
              v-for="source in visibleMaterialSources"
              :key="source.id"
              type="button"
              :class="{ selected: selectedSourceId === source.id }"
              @click="openSourceCard(source)"
            >
              <span
                ><b>{{ source.title }}</b
                ><small
                  >{{ source.references?.length || (source.url ? 1 : 0) }} 个来源 · {{ source.excerpt }}</small
                ></span
              ><em>核对</em>
            </button>
            <p v-if="!visibleMaterialSources.length">
              {{ webSources.length ? '没有符合筛选条件的采风。' : '还没有联网采风资料。' }}
            </p>
          </div>
        </aside>
        <form
          v-if="selectedSource"
          class="source-detail-editor source-capture web-source-detail"
          data-testid="source-detail-editor"
          @submit.prevent="creatingSource ? saveSourceCard() : flushSourceSave()"
        >
          <header>
            <div><b>核对采风资料</b><small>原始摘录与来源只读；标题和作者整理可以修改。</small></div>
            <span v-if="sourceDraftDirty">尚未保存</span>
          </header>
          <label
            >资料标题<input data-testid="source-title-input"
              v-assist-field="{
                id: 'AppShell.sourceDraft.title',
                read: () => sourceDraft.title,
                write: (value) => {
                  sourceDraft.title = String(value)
                },
                identity: () => sourceDraft
              }"
              v-model="sourceDraft.title"
              maxlength="200" /></label
          ><label
            >原始采风摘录<textarea
              v-assist-field="{
                id: 'AppShell.sourceDraft.excerpt',
                read: () => sourceDraft.excerpt,
                write: (value) => {
                  sourceDraft.excerpt = String(value)
                },
                identity: () => sourceDraft
              }"
              v-model="sourceDraft.excerpt"
              readonly
              aria-readonly="true"
            ></textarea
            ><small>为保证溯源，这部分不能改写。</small></label
          ><label
            >作者整理<textarea
              v-assist-field="{
                id: 'AppShell.sourceDraft.userNotes',
                read: () => sourceDraft.userNotes,
                write: (value) => {
                  sourceDraft.userNotes = String(value)
                },
                identity: () => sourceDraft
              }"
              v-model="sourceDraft.userNotes"
              maxlength="20000"
              placeholder="记录可用梗、情绪共鸣、改编方向和待核问题"
            ></textarea>
          </label>
          <details v-if="selectedSource.references?.length || selectedSource.url" class="source-provenance">
            <summary>查看 {{ selectedSource.references?.length || 1 }} 个原始来源</summary>
            <a v-if="selectedSource.url" :href="selectedSource.url" target="_blank" rel="noreferrer">{{
              selectedSource.url
            }}</a
            ><a
              v-for="item in selectedSource.references || []"
              :key="item.url"
              :href="item.url"
              target="_blank"
              rel="noreferrer"
              >{{ item.title }}</a
            >
          </details>
          <footer class="idea-save-actions">
            <span class="idea-save-status" role="status">{{ sourceSaveState === 'saving' ? '保存中…' : sourceSaveState === 'error' ? (sourceSaveIssue || '保存失败，请点击“重试”') : sourceDraftDirty ? '尚未保存，请点击保存' : '已保存' }}</span>
            <CatalogEntryActions stage="saved" save-test-id="save-research-source" delete-test-id="delete-research-source"
              :save-disabled="busy || sourceSaveState === 'saving' || !sourceDraft.title.trim() || !(sourceDraft.excerpt.trim() || sourceDraft.userNotes.trim())"
              :delete-disabled="busy || deletingIdea" @save="flushSourceSave" @delete="requestSourceDeletion" />
          </footer>
        </form>
        <div v-else class="material-detail-empty">
          <i>证</i><b>选择一条采风资料核对</b>
          <p>原始证据保持只读，你可以在右侧整理它对小说有什么用。</p>
        </div>
      </div>
    </section>

    <DeleteConfirmDialog :open="Boolean(deleteTarget)" :title="`删除这条${deleteKind === 'source' ? '资料' : '灵感'}？`"
      :message="`“${deleteTarget?.title || ''}”会从本书${deleteKind === 'source' ? '资料' : '灵感便签'}中永久删除。`"
      :busy="deletingIdea" :error="deleteError" test-id="material-delete-dialog"
      :confirm-test-id="deleteKind === 'idea' ? 'confirm-delete-idea' : 'confirm-delete-manual-source'"
      @cancel="cancelDeletion" @confirm="confirmDeletion" />
  </div>
</template>

<style scoped>
.ai-find-body { display:grid; gap:14px; }
.ai-find-body textarea { width:100%; min-height:100px; box-sizing:border-box; resize:vertical; }
.ai-find-hits { display:grid; gap:8px; }
.research-content { max-height:none; }
.preview-content { max-height: 340px; overflow: auto; white-space: pre-wrap; overflow-wrap: anywhere; user-select: text; }
.ai-find-panel, .research-preview-panel { min-width: 0; padding: 18px; }
.ai-find-panel textarea { width: 100%; min-height: 100px; box-sizing: border-box; resize: vertical; }
.ai-find-panel { grid-column: 1 / -1; }
.research-preview-panel { width: 100%; box-sizing: border-box; margin-bottom: 16px; }
.ai-find-panel footer, .research-preview-panel footer { display: flex; gap: 8px; flex-wrap: wrap; }
details a { display:block; margin:6px 0; color:var(--jade); overflow-wrap:anywhere; }
</style>
