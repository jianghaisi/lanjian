<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import type { ModelConnectionsApi } from '../../../../contracts/models/model-connections-contracts'
import type { GenerationTarget } from '../../../../contracts/models/generation-parameters'
import { remoteModelProtocol } from '../../../../contracts/models/model-connections'
import { LOCAL_CONNECTION_ID, LOCAL_QWEN_ID, LOCAL_QWEN_LIMITS, type LocalModelView } from '../../../../contracts/models/local-model-contracts'
import { modelTaskLabels, copySharedProfiles, selectModel, type RoutingDraft, type ModelSlot, type ProfileDraft } from '../services/model-connections-state'
import { buildModelCatalog, type ModelCatalogChoice } from '../services/model-catalog'
import ArchiveFormField from '../../../ui/ArchiveFormField.vue'
import ArchiveAction from '../../../ui/ArchiveAction.vue'
import ModelCatalogPicker from './ModelCatalogPicker.vue'
import ModelParameterEditor from './ModelParameterEditor.vue'
import { sessionModelCatalogs as catalogs } from '../composables/model-catalog-session'

type SourceOption = { value: string; label: string; disabled?: boolean; protocol?: string; baseUrl?: string; revision?: number }
const draft = defineModel<RoutingDraft>({ required: true })
const props = defineProps<{ options: SourceOption[]; api?: ModelConnectionsApi; localModels?: LocalModelView[]; disabled?: boolean }>()
const emit = defineEmits<{ busy: [value: boolean] }>()

const routingModeName = useId()
const showInactive = ref(false)
const loading = ref('')
const errors = ref<Record<string, { revision: number; message: string }>>({})
const undo = ref<Partial<Record<ModelSlot, ProfileDraft>>>({})
const taskCopyVersion = ref(0)
let generation = 0

const slotDescriptions: Record<ModelSlot, string> = {
  shared: '总纲、卷纲、章纲、正文与按需审校统一路由至同一主力模型。',
  outline: '总纲与详细卷纲结构规划，适合逻辑严密的长上下文模型。',
  chapterOutline: '按卷纲逐章生成详细章纲与四要素纪事计划。',
  prose: '章节正文起草、续写与润色，适合中文叙事语感自然的模型。',
  review: '对照章纲、设定与前文按需检查正文矛盾或遗漏。'
}

const slots = computed(() =>
  (Object.keys(modelTaskLabels) as ModelSlot[]).filter(
    slot => showInactive.value || (slot === 'shared') === (draft.value.routingMode === 'shared')
  )
)
const enabledGlobals = computed(() => props.options.filter(o => o.value.startsWith('global:') && !o.disabled))
const selectableSources = computed(() => props.options.filter(o => !o.disabled))

function currentSource(key: string, revision: number) {
  return props.options.some(o => o.value === key && o.revision === revision && !o.disabled)
}
function source(slot: ModelSlot) {
  return (
    props.options.find(o => o.value === draft.value.profiles[slot].selection) ??
    (!draft.value.profiles[slot].selection && enabledGlobals.value.length === 1 ? enabledGlobals.value[0] : undefined)
  )
}
function connections(slot: ModelSlot) {
  const o = source(slot)
  return o ? [{ id: o.value === 'local' ? LOCAL_CONNECTION_ID : o.value, name: o.label, baseUrl: o.baseUrl, enabled: !o.disabled }] : []
}
function snapshot(slot: ModelSlot) {
  const o = source(slot)
  const c = o && catalogs.value[o.value]
  return c && c.revision === o?.revision ? c : undefined
}
function choices(slot: ModelSlot) {
  const c = connections(slot)
  const p = draft.value.profiles[slot]
  const entries = snapshot(slot)?.entries ?? []
  const readyLocalModels = props.localModels?.filter(m => m.state === 'ready') ?? []
  const localIds = (readyLocalModels.length ? readyLocalModels : (props.localModels ?? [])).map(m => m.id)
  const models = source(slot)?.value === 'local' ? (localIds.length ? localIds : [LOCAL_QWEN_ID]) : entries.map(e => e.id)
  return buildModelCatalog(
    c,
    c.length ? { [c[0].id]: models } : {},
    c.length && p.model ? [{ connectionId: c[0].id, model: p.model }] : [],
    props.localModels ?? [],
    c.length ? { [c[0].id]: entries } : {}
  )
}
function target(slot: ModelSlot): GenerationTarget {
  const o = source(slot)
  const model = draft.value.profiles[slot].model
  const local = props.localModels?.find(m => m.id === model)
  return {
    protocol: o?.value === 'local' ? 'local' : remoteModelProtocol(o?.protocol ?? 'openai-compatible'),
    baseUrl: o?.baseUrl,
    model,
    metadata: snapshot(slot)?.entries.find(e => e.id === model),
    ...(o?.value === 'local' && local?.systemReserveTokens !== undefined
      ? {
          localLimits: {
            contextTokens: local.contextTokens,
            maxOutputTokens: local.maxOutputTokens,
            recommendedOutputTokens: local.recommendedOutputTokens,
            systemReserveTokens: local.systemReserveTokens,
            samplingDefaults: local.samplingDefaults
          }
        }
      : o?.value === 'local' && model === LOCAL_QWEN_ID
        ? { localLimits: LOCAL_QWEN_LIMITS }
        : {})
  }
}
function change(slot: ModelSlot, model: string, selection: string) {
  const p = draft.value.profiles[slot]
  if (p.model === model && p.selection === selection) return
  undo.value[slot] = JSON.parse(JSON.stringify(p))
  draft.value.profiles[slot] = selectModel(p, model, selection)
}
function selected(slot: ModelSlot, choice: ModelCatalogChoice | null) {
  if (choice && source(slot)) change(slot, choice.model, source(slot)!.value)
}
function useLocal(slot: ModelSlot) {
  generation++
  if (loading.value) void props.api?.cancelTest()
  loading.value = ''
  emit('busy', false)
  const defaultLocalId =
    props.localModels?.find(m => m.state === 'ready')?.id ?? props.localModels?.[0]?.id ?? LOCAL_QWEN_ID
  change(slot, defaultLocalId, 'local')
}
function changedSource(slot: ModelSlot, event: Event) {
  const nextVal = (event.target as HTMLSelectElement).value
  if (nextVal === 'local') {
    useLocal(slot)
    return
  }
  generation++
  if (loading.value) void props.api?.cancelTest()
  loading.value = ''
  emit('busy', false)
  const prevSelection = draft.value.profiles[slot].selection
  const nextModel = prevSelection === 'local' ? '' : draft.value.profiles[slot].model
  change(slot, nextModel, nextVal)
  const nextOpt = props.options.find(o => o.value === nextVal)
  if (props.api && nextOpt && nextOpt.value.startsWith('global:') && !catalogs.value[nextVal]) {
    void fetchModels(slot)
  }
}
function copyToTasks() {
  if (props.disabled) return
  draft.value = copySharedProfiles(draft.value)
  for (const slot of Object.keys(modelTaskLabels) as ModelSlot[]) if (slot !== 'shared') delete undo.value[slot]
  // A same-model copy also replaces parameter intent; discard the child editors' old undo.
  taskCopyVersion.value++
}
async function fetchModels(slot: ModelSlot) {
  const o = source(slot)
  if (!props.api || !o || !o.value.startsWith('global:') || o.revision === undefined || loading.value) return
  const request = ++generation
  const key = o.value
  const revision = o.revision
  loading.value = key
  delete errors.value[key]
  emit('busy', true)
  delete catalogs.value[key]
  try {
    const result = await props.api.catalog({ id: key.slice(7), revision })
    if (request !== generation || !currentSource(key, revision)) return
    if (result.id !== key.slice(7) || result.revision !== revision) throw Error('接口已变化，请重新获取型号。')
    if (!result.success) throw Error(result.message || '型号列表获取失败，可以手填型号。')
    catalogs.value[key] = result.catalog ?? {
      connectionId: result.id,
      revision,
      protocol: remoteModelProtocol(o.protocol ?? 'openai-compatible'),
      fetchedAt: result.testedAt,
      complete: true,
      entries: result.models.map(id => ({ id }))
    }
  } catch (e) {
    if (request === generation && currentSource(key, revision)) {
      const message =
        e && typeof e === 'object' && 'message' in e && typeof e.message === 'string' && e.message.trim()
          ? e.message
          : '型号列表获取失败，可以手填型号。'
      errors.value[key] = { revision, message }
    }
  } finally {
    if (request === generation) {
      loading.value = ''
      emit('busy', false)
    }
  }
}

function shouldOpenParamsByDefault(slot: ModelSlot): boolean {
  const p = draft.value.profiles[slot]
  if (p.parameterPolicy?.mode === 'custom') return true
  return Boolean(p.parameterInputErrors && Object.keys(p.parameterInputErrors).length > 0)
}

watch(
  () => props.options,
  () => {
    for (const [key, c] of Object.entries(catalogs.value)) if (!currentSource(key, c.revision)) delete catalogs.value[key]
    for (const [key, error] of Object.entries(errors.value)) if (!currentSource(key, error.revision)) delete errors.value[key]
  },
  { deep: true }
)

onMounted(() => {
  if (!props.api) return
  const firstActiveSlot = slots.value[0]
  if (firstActiveSlot && source(firstActiveSlot)?.value.startsWith('global:') && !snapshot(firstActiveSlot)) {
    void fetchModels(firstActiveSlot)
  }
})

onBeforeUnmount(() => {
  generation++
  if (loading.value) void props.api?.cancelTest()
  emit('busy', false)
})
</script>

<template>
  <div class="model-routing-form" data-testid="model-routing-form">
    <!-- Magpie Segmented Mode Bar -->
    <div class="routing-heading">
      <div class="routing-mode" role="radiogroup" aria-label="分配方式">
        <label :class="{ active: draft.routingMode === 'shared' }">
          <input v-model="draft.routingMode" type="radio" :name="routingModeName" value="shared" :disabled="disabled" />
          <span><b>全书统一模型（推荐）</b><small>全部创作环节共享同一模型</small></span>
        </label>
        <label :class="{ active: draft.routingMode === 'perTask' }">
          <input v-model="draft.routingMode" type="radio" :name="routingModeName" value="perTask" :disabled="disabled" />
          <span><b>按写作环节分工</b><small>为大纲、章纲、正文与审校分别路由</small></span>
        </label>
      </div>

      <div v-if="draft.routingMode === 'perTask'" class="routing-quick-sync">
        <ArchiveAction compact :disabled="disabled" @click="copyToTasks">把统一选择复制到四项任务</ArchiveAction>
      </div>
    </div>

    <!-- Magpie Task → Provider / Model Binding Rows -->
    <div class="routing-slots-grid" :class="{ 'is-per-task': draft.routingMode === 'perTask' }">
      <fieldset v-for="slot in slots" :key="slot" class="routing-dossier" :disabled="disabled" :data-model-slot="slot">
        <legend class="visually-hidden">{{ modelTaskLabels[slot] }}</legend>

        <header class="profile-heading">
          <div class="profile-heading-copy">
            <h4>{{ slot === 'shared' ? '全书统一创作模型' : modelTaskLabels[slot] }}</h4>
            <p>{{ slotDescriptions[slot] }}</p>
          </div>
          <span class="profile-scope" :class="{ empty: !draft.profiles[slot].model }">
            {{
              (slot === 'shared') !== (draft.routingMode === 'shared')
                ? '未启用 · 保留草稿'
                : draft.profiles[slot].model
                  ? `${source(slot)?.value === 'local' ? '本地推理' : source(slot)?.label?.split(' · ')[0] || '服务商'} / ${draft.profiles[slot].model}`
                  : '待绑定模型'
            }}
          </span>
        </header>

        <div class="magpie-binding-bar">
          <div class="binding-provider-col">
            <ArchiveFormField label="服务商来源" v-slot="{ controlProps }">
              <select
                v-bind="controlProps"
                :value="selectableSources.some(o => o.value === source(slot)?.value) ? source(slot)?.value : ''"
                :aria-label="`${modelTaskLabels[slot]}接口`"
                :disabled="disabled"
                @change="changedSource(slot, $event)"
              >
                <option value="" disabled>
                  {{
                    draft.profiles[slot].selection && (!source(slot) || source(slot)?.disabled)
                      ? '原服务商已停用或删除，请重选'
                      : '选择 API 服务商或本地模型商店'
                  }}
                </option>
                <option v-for="option in selectableSources" :key="option.value" :value="option.value">
                  {{ option.label }}
                </option>
              </select>
            </ArchiveFormField>
          </div>

          <span class="binding-arrow" aria-hidden="true">→</span>

          <div class="binding-model-col">
            <div class="model-choice-row">
              <ArchiveFormField label="绑定模型（支持搜索或手动输入 ID）">
                <ModelCatalogPicker
                  empty-label="选择或手动填写模型 ID"
                  :choices="choices(slot)"
                  :connections="connections(slot)"
                  :model="draft.profiles[slot].model"
                  :connection-id="connections(slot)[0]?.id"
                  :label="`${modelTaskLabels[slot]}型号`"
                  :test-id="`routing-model-${slot}`"
                  :disabled="disabled || !source(slot) || source(slot)?.disabled"
                  :allow-manual="source(slot)?.value !== 'local'"
                  @select="selected(slot, $event)"
                />
              </ArchiveFormField>
              <ArchiveAction
                v-if="source(slot)?.value.startsWith('global:')"
                class="fetch-models"
                :disabled="disabled || Boolean(loading) || source(slot)?.disabled || !api"
                :data-testid="`fetch-models-${slot}`"
                @click="fetchModels(slot)"
              >
                {{ loading === source(slot)?.value ? '读取中…' : snapshot(slot) ? '刷新列表' : '读取列表' }}
              </ArchiveAction>
            </div>
          </div>
        </div>

        <div class="routing-status-line">
          <small v-if="source(slot)?.value === 'local'" class="catalog-note" role="status">
            使用「在线模型商店」已安装至本机的离线 GGUF 模型推理，无需云端 API Key。
          </small>
          <small v-else-if="source(slot)?.value.startsWith('private:')" class="catalog-note">
            当前使用旧版单书私有接口，可在下方迁移至全局服务商池。
          </small>
          <small v-else-if="snapshot(slot)" class="catalog-note" role="status">
            已拉取 {{ snapshot(slot)!.entries.length }} 个可选模型 · 也可在模型选择器底部直接手填任意模型 ID
          </small>
          <small v-else-if="source(slot)?.value.startsWith('global:')" class="catalog-note">
            点击「读取列表」获取服务商支持的模型，或直接点开模型框手动输入模型 ID（如 deepseek-chat）。
          </small>

          <p v-if="errors[source(slot)?.value ?? '']" class="error" role="alert">
            {{ errors[source(slot)?.value ?? ''].message }} 当前已填型号仍保留可用。
          </p>
          <div v-if="undo[slot]" class="selection-change" role="status">
            <span>已切换路由，生成参数已恢复自动推荐（点击保存后生效）。</span>
            <ArchiveAction compact :disabled="disabled" @click="draft.profiles[slot] = undo[slot]!; delete undo[slot]">撤销这次切换</ArchiveAction>
          </div>
        </div>

        <details v-if="draft.profiles[slot].model" class="profile-settings" :open="shouldOpenParamsByDefault(slot)">
          <summary>
            生成参数与输出上限微调
            <span>（{{ draft.profiles[slot].parameterPolicy?.mode === 'custom' ? '自定义参数' : '自动推荐参数' }}）</span>
          </summary>
          <div class="profile-settings-body">
            <ModelParameterEditor
              :key="slot === 'shared' ? slot : `${slot}:${taskCopyVersion}`"
              v-model="draft.profiles[slot]"
              :target="target(slot)"
              :task="slot"
              :label="modelTaskLabels[slot]"
              :disabled="disabled"
            />
          </div>
        </details>
      </fieldset>
    </div>

    <details class="routing-maintenance">
      <summary>批量同步与高级路由选项</summary>
      <div class="routing-maintenance-body">
        <label class="routing-help">
          <input v-model="showInactive" type="checkbox" :disabled="disabled" />
          <span>同时展开未启用的另一组路由草稿（便于对照参数）</span>
        </label>
        <div class="routing-maintenance-actions">
          <ArchiveAction v-if="draft.routingMode === 'shared'" compact :disabled="disabled" @click="copyToTasks">把统一选择复制到四项任务</ArchiveAction>
          <ArchiveAction
            v-if="options.some(o => o.value === 'local')"
            v-for="slot in slots"
            :key="`local-${slot}`"
            compact
            :disabled="disabled || draft.profiles[slot].selection === 'local'"
            :data-testid="`use-local-${slot}`"
            @click="useLocal(slot)"
          >
            {{ modelTaskLabels[slot] }}改用本地模型
          </ArchiveAction>
        </div>
      </div>
    </details>
  </div>
</template>

<style scoped>
.model-routing-form {
  display: grid;
  gap: 0.625rem;
  min-width: 0;
}
.routing-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.625rem;
  flex-wrap: wrap;
}
.routing-mode {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.375rem;
  padding: 0.25rem;
  border: 1px solid var(--line);
  border-radius: var(--radius-panel);
  background: var(--surface-raised);
  flex: 1 1 22rem;
}
.routing-mode label {
  position: relative;
  display: flex;
  align-items: center;
  padding: 0.45rem 0.625rem;
  border: 1px solid transparent;
  border-radius: var(--radius-control, 0.25rem);
  background: transparent;
  color: var(--muted);
  cursor: pointer;
  transition: background-color 120ms ease, border-color 120ms ease;
}
.routing-mode label:hover {
  color: var(--ink);
}
.routing-mode label.active {
  border-color: color-mix(in srgb, var(--jade) 40%, var(--line));
  background: var(--jade-wash);
  color: var(--ink);
}
.routing-mode label > span {
  display: grid;
  gap: 0.1rem;
}
.routing-mode b {
  font: 600 var(--form-text, 0.8125rem) / 1.35 var(--sans);
  color: var(--ink);
}
.routing-mode small {
  font: 400 var(--form-help, 0.75rem) / 1.35 var(--sans);
  color: var(--muted);
}
.routing-mode input,
.visually-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: 0;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
  border: 0;
}
.routing-mode label:has(input:focus-visible) {
  outline: 2px solid var(--jade);
  outline-offset: 2px;
}
.routing-mode label:has(input:disabled) {
  opacity: 0.55;
  cursor: default;
}

.routing-slots-grid {
  display: grid;
  gap: 0.5rem;
}
.routing-dossier {
  margin: 0;
  padding: 0.75rem 0.875rem;
  border: 1px solid var(--line);
  border-radius: var(--radius-panel);
  background: var(--surface);
  min-width: 0;
  display: grid;
  gap: 0.5rem;
}
.profile-heading {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  padding-bottom: 0.45rem;
  border-bottom: 1px solid var(--line);
  min-width: 0;
}
.profile-heading-copy {
  display: grid;
  gap: 0.1rem;
  min-width: 0;
}
.profile-heading h4 {
  margin: 0;
  color: var(--ink);
  font: 600 var(--form-text, 0.8125rem) / 1.35 var(--sans);
}
.profile-heading p {
  margin: 0;
  color: var(--muted);
  font: 400 var(--form-help, 0.75rem) / 1.45 var(--sans);
}
.profile-scope {
  padding: 0.1rem 0.5rem;
  border: 1px solid color-mix(in srgb, var(--jade) 38%, var(--line));
  border-radius: 999px;
  background: var(--jade-wash);
  color: var(--jade);
  font: 500 var(--form-help, 0.75rem) / 1.35 var(--mono, monospace);
  max-width: 20rem;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.profile-scope.empty {
  border-color: var(--line);
  background: var(--surface-raised);
  color: var(--muted);
  font-family: var(--sans);
}

.magpie-binding-bar {
  display: grid;
  grid-template-columns: minmax(11rem, 0.82fr) auto minmax(14rem, 1.18fr);
  gap: 0.5rem;
  align-items: end;
}
.binding-arrow {
  display: grid;
  place-items: center;
  min-height: var(--form-control-height, 2rem);
  color: var(--muted);
  font: 500 var(--form-text, 0.8125rem) / 1 var(--sans);
}
.binding-provider-col,
.binding-model-col {
  min-width: 0;
}
.magpie-binding-bar :deep(.archive-field-label) {
  color: var(--muted);
  font: 500 var(--form-help, 0.75rem) / 1.35 var(--sans) !important;
}
.binding-provider-col select {
  width: 100%;
  min-width: 0;
  min-height: var(--form-control-height, 2rem);
  padding: 0 0.5rem;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-control, 0.25rem);
  color: var(--ink);
  background: var(--surface-raised);
  font: 400 var(--form-text, 0.8125rem) / 1.4 var(--sans);
}
.model-choice-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: end;
  gap: 0.45rem;
}
.model-choice-row :deep(.model-catalog-trigger) {
  min-height: var(--form-control-height, 2rem);
  padding: 0.125rem 0.5rem;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-control, 0.25rem);
  background: var(--surface-raised);
  color: var(--ink);
}
.model-choice-row :deep(.model-trigger-copy) {
  min-width: 0;
}
.model-choice-row :deep(.model-trigger-copy b) {
  min-width: 0;
  overflow: hidden;
  font: 500 var(--form-text, 0.8125rem) / 1.3 var(--sans);
  text-overflow: ellipsis;
  white-space: nowrap;
}
.model-choice-row :deep(.model-trigger-copy small) {
  display: none;
}
.model-choice-row :deep(.model-family-mark) {
  width: 1.375rem;
  height: 1.375rem;
  border-radius: 0.1875rem;
  background: var(--jade-wash);
  border-color: var(--line);
  color: var(--jade);
}
.model-choice-row :deep(.model-catalog-label) {
  display: none;
}

.routing-status-line {
  display: grid;
  gap: 0.3rem;
}
.catalog-note {
  margin: 0;
  color: var(--muted);
  font: 400 var(--form-help, 0.75rem) / 1.45 var(--sans);
}
.selection-change {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  align-items: center;
  justify-content: space-between;
  padding: 0.35rem 0.625rem;
  border-left: 2px solid var(--jade);
  background: var(--jade-wash);
  border-radius: 0 var(--radius-control, 0.25rem) var(--radius-control, 0.25rem) 0;
  font: 400 var(--form-help, 0.75rem) / 1.4 var(--sans);
}
.error {
  margin: 0;
  color: var(--danger);
  font: 400 var(--form-help, 0.75rem) / 1.45 var(--sans);
}

.profile-settings {
  padding-top: 0.4rem;
  border-top: 1px solid var(--line);
}
.profile-settings > summary {
  cursor: pointer;
  color: var(--jade);
  font: 500 var(--form-help, 0.75rem) / 1.45 var(--sans);
  user-select: none;
}
.profile-settings > summary span {
  font-weight: 400;
  color: var(--muted);
}
.profile-settings-body {
  margin-top: 0.5rem;
  display: grid;
  gap: 0.5rem;
}
.profile-settings :deep(.parameter-editor) {
  border: 0;
  padding: 0;
  gap: 0.5rem;
}
.profile-settings :deep(.budget-summary strong) {
  font: 600 var(--form-text, 0.8125rem) / 1.35 var(--sans);
}

.routing-maintenance {
  padding-top: 0.4rem;
  border-top: 1px solid var(--line);
}
.routing-maintenance > summary {
  cursor: pointer;
  color: var(--muted);
  font: 500 var(--form-help, 0.75rem) / 1.45 var(--sans);
}
.routing-maintenance-body {
  margin-top: 0.5rem;
  display: grid;
  gap: 0.5rem;
}
.routing-help {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  margin: 0;
  color: var(--muted);
  font: 400 var(--form-help, 0.75rem) / 1.45 var(--sans);
}
.routing-maintenance-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
}

@media (max-width: 48rem) {
  .routing-mode,
  .magpie-binding-bar {
    grid-template-columns: minmax(0, 1fr);
  }
  .binding-arrow {
    display: none;
  }
}
</style>
