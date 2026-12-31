<script setup lang="ts">
import { isLocalConnection } from '../../../../contracts/models/local-model-contracts'
import { hostedModelMode } from '../services/hosted-model-mode'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { ChevronDown } from '@lucide/vue'
import { classifyModelFamily, manualModelDisabledReason, modelRouteKey, type ModelCatalogChoice, type ModelConnectionSummary, type ModelFamilyId } from '../services/model-catalog'

const props = withDefaults(defineProps<{
  choices: ModelCatalogChoice[]
  connections: ModelConnectionSummary[]
  model?: string
  connectionId?: string
  label?: string
  disabled?: boolean
  compact?: boolean
  allowEmpty?: boolean
  emptyLabel?: string
  allowManual?: boolean
  allowHostedSelection?: boolean
  testId?: string
}>(), {
  model: '',
  connectionId: '',
  label: '模型',
  emptyLabel: '跟随当前操作的模型分配'
})

const emit = defineEmits<{ select: [choice: ModelCatalogChoice | null] }>()
const root = ref<HTMLElement>()
const searchInput = ref<HTMLInputElement>()
const open = ref(false)
const query = ref('')
const activeFamily = ref<'all' | ModelFamilyId>('all')
const manualOpen = ref(false)
const manualConnectionId = ref('')
const manualModel = ref('')
const composing = ref(false)
const manualDisabledReason = computed(() => manualModelDisabledReason(props.connections, props.choices, manualConnectionId.value, manualModel.value))
const trigger = ref<HTMLButtonElement>()
const panel = ref<HTMLElement>()
const teleportTarget = ref<string | HTMLElement>('body')
const panelStyle = ref({ left: '0px', top: '0px', visibility: 'hidden' as 'hidden' | 'visible' })

const selectedKey = computed(() => modelRouteKey(props.connectionId, props.model))
const selectedChoice = computed(() => props.choices.find((choice) => choice.key === selectedKey.value) || null)
const selectedFamily = computed(() => selectedChoice.value?.family || (props.model ? classifyModelFamily(props.model) : null))
const visibleFamilies = computed(() => {
  const ids = new Set(props.choices.map((choice) => choice.family.id))
  return [...new Map(props.choices.map((choice) => [choice.family.id, choice.family])).values()]
    .filter((family) => ids.has(family.id))
    .sort((left, right) => left.order - right.order)
})
const filteredChoices = computed(() => {
  const needle = query.value.trim().toLocaleLowerCase()
  return props.choices.filter((choice) => (activeFamily.value === 'all' || choice.family.id === activeFamily.value)
    && (!needle || `${choice.model} ${choice.connectionName} ${choice.connectionHost} ${choice.family.label}`.toLocaleLowerCase().includes(needle)))
})
const groupedChoices = computed(() => visibleFamilies.value.map((family) => ({
  family,
  choices: filteredChoices.value.filter((choice) => choice.family.id === family.id)
})).filter((group) => group.choices.length))
const triggerTitle = computed(() => selectedChoice.value?.model || props.model || props.emptyLabel)
const triggerSubtitle = computed(() => {
  if (selectedChoice.value) return `${selectedChoice.value.family.label} · ${selectedChoice.value.connectionName}`
  if (props.model) return `${selectedFamily.value?.label || '其他'} · ${props.connections.find((item) => item.id === props.connectionId)?.name || '接口待核对'}`
  return props.allowEmpty ? '按任务设置自动选择' : '点击选择型号'
})

watch(() => props.connections, (connections) => {
  if (!connections.some((item) => item.id === manualConnectionId.value && !isLocalConnection(item.id))) manualConnectionId.value = connections.find(item => !isLocalConnection(item.id))?.id || ''
}, { immediate: true, deep: true })

// Search means search the entire catalog, not only a previously chosen brand.
watch(query, () => { activeFamily.value = 'all' })
// The popup is teleported outside disabled fieldsets. End its interaction when
// the owner locks editing or replaces the current route, without stealing focus.
watch([() => props.disabled, () => props.connectionId, () => props.model], () => close(false))

onMounted(() => {
  // Native modal dialogs own a top layer; a body portal would be behind/inert.
  teleportTarget.value = root.value?.closest('dialog') ?? 'body'
  document.addEventListener('pointerdown', handleOutsidePointer)
  window.addEventListener('resize', positionPanel)
  document.addEventListener('scroll', handleScroll, true)
})
onBeforeUnmount(() => {
  open.value = false
  document.removeEventListener('pointerdown', handleOutsidePointer)
  window.removeEventListener('resize', positionPanel)
  document.removeEventListener('scroll', handleScroll, true)
})

function positionPanel() {
  if (!open.value || !trigger.value || !panel.value) return
  const anchor = trigger.value.getBoundingClientRect()
  const width = panel.value.offsetWidth, height = panel.value.offsetHeight
  const left = Math.max(12, Math.min(props.compact ? anchor.right - width : anchor.left, window.innerWidth - width - 12))
  const preferredTop = anchor.bottom + height + 8 <= window.innerHeight - 12 ? anchor.bottom + 8 : anchor.top - height - 8
  const top = Math.max(12, Math.min(preferredTop, window.innerHeight - height - 12))
  panelStyle.value = { left: `${left}px`, top: `${top}px`, visibility: 'visible' }
}

function handleScroll(event: Event) {
  if (open.value && !panel.value?.contains(event.target as Node)) positionPanel()
}

async function toggle() {
  if (props.disabled) return
  if (open.value) { close(); return }
  open.value = true
  query.value = ''
  activeFamily.value = 'all'
  manualOpen.value = false
  manualConnectionId.value = props.connections.find(item => item.id === props.connectionId && !isLocalConnection(item.id))?.id || props.connections.find(item => !isLocalConnection(item.id))?.id || ''
  panelStyle.value.visibility = 'hidden'
  await nextTick()
  if (!open.value || props.disabled) return
  panel.value?.showPopover()
  positionPanel()
  searchInput.value?.focus()
}

function choose(choice: ModelCatalogChoice | null) {
  if (!choice) { if (props.allowEmpty) commitChoice(null); return }
  const current = props.choices.find(item => item.key === choice.key)
  if (!current || current.disabledReason) return
  if (!isLocalConnection(current.connectionId) && manualModelDisabledReason(props.connections, props.choices, current.connectionId, current.model)) return
  commitChoice(current)
}

function commitChoice(choice: ModelCatalogChoice | null) {
  if (!open.value || props.disabled || composing.value) return
  emit('select', choice)
  close()
}

function close(restoreFocus = true) {
  open.value = false
  composing.value = false
  if (restoreFocus && !props.disabled) trigger.value?.focus()
}

function chooseManual() {
  if (!open.value || props.disabled || composing.value || !props.allowManual) return
  const connection = props.connections.find((item) => item.id === manualConnectionId.value && !isLocalConnection(item.id))
  const model = manualModel.value.trim()
  if (!connection || manualDisabledReason.value || !model) return
  const family = classifyModelFamily(model)
  commitChoice({
    key: modelRouteKey(connection.id, model),
    connectionId: connection.id,
    connectionName: connection.name.trim() || '未命名接口',
    connectionHost: safeHost(connection.baseUrl),
    model,
    label: `${model} · ${connection.name.trim() || '未命名接口'}`,
    family,
    duplicateModel: props.choices.some((item) => item.model.toLocaleLowerCase('en-US') === model.toLocaleLowerCase('en-US') && item.connectionId !== connection.id),
    discovered: false
  })
  manualModel.value = ''
}

function handleOutsidePointer(event: PointerEvent) {
  if (open.value && root.value && !root.value.contains(event.target as Node) && !panel.value?.contains(event.target as Node)) close(false)
}

function isComposing(event: KeyboardEvent) {
  return composing.value || event.isComposing || event.keyCode === 229
}

function handleManualEnter(event: KeyboardEvent) {
  if (isComposing(event)) return
  event.preventDefault()
  chooseManual()
}

function handleKeydown(event: KeyboardEvent) {
  if (isComposing(event)) return
  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    close()
  }
}

function safeHost(value = '') {
  try { return new URL(value).host || '地址待填写' } catch { return '地址待核对' }
}
</script>

<template>
  <div v-if="!hostedModelMode() || allowHostedSelection" ref="root" class="model-catalog-picker" :class="{ compact, open }" @keydown="handleKeydown">
    <span v-if="label" class="model-catalog-label">{{ label }}</span>
    <button ref="trigger" class="model-catalog-trigger" type="button" :disabled="disabled" :aria-expanded="open" aria-haspopup="dialog" :data-testid="testId" :data-model="model" :data-connection-id="connectionId" :title="`${triggerTitle} · ${triggerSubtitle}`" @click="toggle">
      <span v-if="selectedFamily" class="model-family-mark">{{ selectedFamily.mark }}</span>
      <span v-else class="model-family-mark quiet">模</span>
      <span class="model-trigger-copy"><b>{{ triggerTitle }}</b><small>{{ triggerSubtitle }}</small></span>
      <ChevronDown class="model-trigger-chevron" :size="14" :stroke-width="1.5" aria-hidden="true" />
    </button>

    <Teleport :to="teleportTarget">
    <section v-if="open" ref="panel" popover="manual" class="model-catalog-panel" :class="{ 'manual-open': manualOpen, 'compact-panel': compact }" :style="panelStyle" :data-picker="testId" role="dialog" aria-label="选择模型及所属接口" @keydown="handleKeydown" @compositionstart="composing = true" @compositionend="composing = false">
      <header>
        <div><b>选择模型</b><small>选择后自动使用条目右侧标明的接口</small></div>
        <button type="button" aria-label="关闭模型选择" @click="close()">×</button>
      </header>
      <label v-if="!manualOpen" class="model-catalog-search"><span aria-hidden="true">⌕</span><input v-assist-field="{ id: 'ModelCatalogPicker.query', read: () => query, write: value => { query = String(value) } }" ref="searchInput" v-model="query" type="search" placeholder="搜索所有模型或接口名称" aria-label="搜索模型或接口名称"></label>
      <nav v-if="!manualOpen" class="model-family-tabs" aria-label="模型分类">
        <button type="button" :aria-pressed="activeFamily === 'all'" :class="{ active: activeFamily === 'all' }" @click="activeFamily = 'all'">全部 <i>{{ choices.length }}</i></button>
        <button v-for="family in visibleFamilies" :key="family.id" type="button" :data-family="family.id" :aria-pressed="activeFamily === family.id" :class="{ active: activeFamily === family.id }" @click="activeFamily = family.id">{{ family.label }} <i>{{ choices.filter((choice) => choice.family.id === family.id).length }}</i></button>
      </nav>
      <div v-if="!manualOpen" class="model-catalog-scroll">
        <button v-if="allowEmpty && !query && activeFamily === 'all'" class="model-follow-choice" type="button" :class="{ selected: !model }" @click="choose(null)"><span class="model-family-mark quiet">随</span><span><b>{{ emptyLabel }}</b><small>根据本次操作采用设置页中的任务模型</small></span></button>
        <section v-for="group in groupedChoices" :key="group.family.id" class="model-family-group">
          <header><span>{{ group.family.mark }}</span><b>{{ group.family.label }}</b><small>{{ group.choices.length }} 个型号</small></header>
          <div class="model-choice-list">
            <button v-for="choice in group.choices" :key="choice.key" type="button" :class="{ selected: choice.key === selectedKey }" :disabled="Boolean(choice.disabledReason)" :title="choice.disabledReason || choice.model" :data-model="choice.model" :data-connection-id="choice.connectionId" @click="choose(choice)">
              <span class="model-choice-main"><b>{{ choice.model }}</b><small>{{ choice.disabledReason || (isLocalConnection(choice.connectionId) ? '本机可用' : choice.discovered ? '接口已返回此模型' : '手动指定或已分配') }}</small></span>
              <span class="model-route-owner"><em>{{ choice.connectionName }}</em><small>{{ choice.connectionHost }}</small></span>
              <i v-if="choice.duplicateModel" title="同名模型也存在于其他接口">同名</i>
            </button>
          </div>
        </section>
        <p v-if="!groupedChoices.length" class="model-catalog-empty">没有匹配的模型。{{ allowManual ? '可以在下方手动指定模型 ID 和接口。' : '请到设置的接口连接页读取模型目录。' }}</p>
      </div>
      <footer v-if="allowManual && connections.some(c => !isLocalConnection(c.id))" class="model-manual-entry" :class="{ open: manualOpen }">
        <button type="button" :aria-expanded="manualOpen" @click="manualOpen = !manualOpen"><span>{{ manualOpen ? '使用服务商提供的完整名称' : '找不到要用的模型？' }}</span><b>{{ manualOpen ? '返回模型目录' : '手动指定模型 ID' }}</b></button>
        <div v-if="manualOpen">
          <label>使用哪个接口<select v-model="manualConnectionId" aria-label="手动模型所属接口"><option v-for="connection in connections.filter(c => !isLocalConnection(c.id))" :key="connection.id" :value="connection.id" :disabled="connection.enabled === false || Boolean(connection.disabledReason)">{{ connection.name || '未命名接口' }} · {{ safeHost(connection.baseUrl) }}{{ connection.enabled === false ? ' · 已停用' : '' }}</option></select></label>
          <label>模型 ID<input v-assist-field="{ id: 'ModelCatalogPicker.manualModel', read: () => manualModel, write: value => { manualModel = String(value) } }" v-model="manualModel" aria-label="手动模型 ID" spellcheck="false" placeholder="服务商提供的完整模型 ID" @keydown.enter="handleManualEnter"></label>
          <p v-if="manualDisabledReason" class="model-manual-error" role="status">{{ manualDisabledReason }}</p>
          <button type="button" :disabled="!manualConnectionId || !manualModel.trim() || Boolean(manualDisabledReason)" @click="chooseManual">使用此模型</button>
        </div>
      </footer>
    </section>
    </Teleport>
  </div>
</template>

<style scoped>
.model-catalog-picker {
  position: relative;
  min-width: 0;
  display: grid;
  gap: 0.3125rem;
  color: var(--ink);
  font-family: var(--sans);
}
.model-catalog-label {
  color: var(--muted);
  font: 500 var(--form-help, 0.75rem) / 1.35 var(--sans);
}
.model-catalog-trigger {
  width: 100%;
  min-width: 0;
  min-height: var(--form-control-height, 2rem);
  display: grid;
  grid-template-columns: 1.5rem minmax(0, 1fr) 1rem;
  align-items: center;
  gap: 0.5rem;
  padding: 0.25rem 0.5rem;
  border: 1px solid var(--line);
  border-radius: var(--radius-control, 0.25rem);
  background: var(--surface);
  color: var(--ink);
  font-family: var(--sans);
  text-align: left;
  cursor: pointer;
}
.model-catalog-trigger:hover:not(:disabled),
.open .model-catalog-trigger {
  border-color: var(--jade);
}
.model-catalog-trigger:focus-visible {
  outline: 2px solid var(--jade);
  outline-offset: 2px;
}
.model-catalog-trigger:disabled {
  cursor: default;
  opacity: 0.58;
}
.model-family-mark {
  width: 1.5rem;
  height: 1.5rem;
  display: grid;
  place-items: center;
  border: 1px solid color-mix(in srgb, var(--jade) 32%, var(--line));
  border-radius: 0.25rem;
  background: var(--jade-wash);
  color: var(--jade);
  font: 600 var(--form-help, 0.75rem) / 1 var(--sans);
}
.model-family-mark.quiet {
  border-style: dashed;
  border-color: var(--line-strong);
  background: transparent;
  color: var(--muted);
}
.model-trigger-copy {
  min-width: 0;
  display: grid;
  gap: 0.0625rem;
}
.model-trigger-copy b {
  min-width: 0;
  overflow: hidden;
  font: 500 var(--form-text, 0.8125rem) / 1.35 var(--sans);
  text-overflow: ellipsis;
  white-space: nowrap;
}
.model-trigger-copy small {
  min-width: 0;
  overflow: hidden;
  color: var(--muted);
  font: 400 var(--form-help, 0.75rem) / 1.35 var(--sans);
  text-overflow: ellipsis;
  white-space: nowrap;
}
.model-trigger-chevron {
  color: var(--muted);
  justify-self: center;
  transition: transform 0.16s ease;
}
.open .model-trigger-chevron {
  transform: rotate(180deg);
}

/* Teleported Popover Dialog — enforces unified 4-level sans scale outside .vsc-settings-workbench */
.model-catalog-panel {
  --form-heading: 0.875rem;
  --form-text: 0.8125rem;
  --form-help: 0.75rem;
  --form-control-height: 2rem;
  --radius-panel: 0.375rem;
  --radius-control: 0.25rem;
  position: fixed;
  inset: auto;
  margin: 0;
  padding: 0;
  z-index: 120;
  width: min(35rem, calc(100vw - 2rem));
  height: min(24rem, calc(100vh - 5rem));
  display: grid;
  grid-template-rows: auto auto auto minmax(4rem, 1fr) auto;
  overflow: hidden;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-panel);
  background: var(--surface);
  color: var(--ink);
  font-family: var(--sans);
  box-shadow: 0 16px 40px rgba(0, 0, 0, 0.24), 0 2px 8px rgba(0, 0, 0, 0.12);
  animation: catalog-reveal 0.12s ease-out;
}
.model-catalog-panel > header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.625rem 0.875rem;
  border-bottom: 1px solid var(--line);
  background: var(--surface-raised, var(--surface));
}
.model-catalog-panel > header div {
  display: grid;
  gap: 0.125rem;
}
.model-catalog-panel > header b {
  font: 600 var(--form-heading) / 1.35 var(--sans);
}
.model-catalog-panel > header small {
  display: block !important;
  color: var(--muted);
  font: 400 var(--form-help) / 1.4 var(--sans);
}
.model-catalog-panel > header > button {
  width: 1.75rem;
  height: 1.75rem;
  border: 1px solid transparent;
  border-radius: var(--radius-control);
  background: transparent;
  color: var(--muted);
  font: 500 1rem / 1 var(--sans);
  cursor: pointer;
}
.model-catalog-panel > header > button:hover {
  background: var(--surface);
  color: var(--ink);
}
.model-catalog-search {
  min-height: var(--form-control-height);
  display: grid;
  grid-template-columns: 1.25rem minmax(0, 1fr);
  align-items: center;
  margin: 0.5rem 0.75rem 0.375rem;
  padding: 0 0.5rem;
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  background: var(--surface-raised, var(--surface));
}
.model-catalog-search:focus-within {
  border-color: var(--jade);
}
.model-catalog-search span {
  color: var(--muted);
  font-size: var(--form-text);
}
.model-catalog-search input {
  width: 100%;
  min-height: 1.875rem;
  padding: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--ink);
  font: 400 var(--form-text) / 1.4 var(--sans);
}
.model-family-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
  padding: 0.125rem 0.75rem 0.5rem;
}
.model-family-tabs button {
  flex: 0 0 auto;
  min-height: 1.625rem;
  padding: 0 0.5rem;
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  background: var(--surface-raised, var(--surface));
  color: var(--muted);
  font: 500 var(--form-help) / 1.25 var(--sans);
  cursor: pointer;
}
.model-family-tabs button.active {
  border-color: var(--jade);
  background: var(--jade-wash);
  color: var(--jade);
  font-weight: 600;
}
.model-family-tabs i {
  margin-left: 0.1875rem;
  font-style: normal;
  opacity: 0.75;
}
.model-catalog-scroll {
  min-height: 0;
  overflow: auto;
  padding: 0 0.75rem 0.75rem;
  scrollbar-width: thin;
}
.model-follow-choice {
  width: 100%;
  display: grid;
  grid-template-columns: 1.75rem minmax(0, 1fr);
  align-items: center;
  gap: 0.5rem;
  margin-bottom: 0.5rem;
  padding: 0.5rem 0.625rem;
  border: 1px dashed var(--line-strong);
  border-radius: var(--radius-control);
  background: var(--surface);
  color: var(--ink);
  text-align: left;
  cursor: pointer;
}
.model-follow-choice > span:last-child {
  min-width: 0;
  display: grid;
  gap: 0.125rem;
}
.model-follow-choice b {
  font: 600 var(--form-text) / 1.35 var(--sans);
}
.model-follow-choice small {
  color: var(--muted);
  font: 400 var(--form-help) / 1.4 var(--sans);
}
.model-follow-choice.selected {
  border-style: solid;
  border-color: var(--jade);
  background: var(--jade-wash);
}
.model-family-group {
  display: grid;
  gap: 0.375rem;
  margin-top: 0.5rem;
}
.model-family-group > header {
  display: grid;
  grid-template-columns: 1.375rem auto 1fr;
  align-items: center;
  gap: 0.375rem;
  color: var(--ink);
}
.model-family-group > header > span {
  width: 1.375rem;
  height: 1.375rem;
  display: grid;
  place-items: center;
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  background: var(--jade-wash);
  color: var(--jade);
  font: 600 var(--form-help) / 1 var(--sans);
}
.model-family-group > header b {
  font: 600 var(--form-text) / 1.35 var(--sans);
}
.model-family-group > header small {
  display: block !important;
  color: var(--muted);
  font: 400 var(--form-help) / 1.35 var(--sans);
}
.model-choice-list {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.375rem;
}
.model-choice-list > button {
  min-width: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 0.5rem;
  padding: 0.45rem 0.5rem;
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  background: var(--surface);
  color: var(--ink);
  text-align: left;
  cursor: pointer;
}
.model-choice-list > button:hover:not(:disabled) {
  border-color: var(--jade);
}
.model-choice-list > button.selected {
  border-color: var(--jade);
  background: var(--jade-wash);
  box-shadow: inset 2px 0 0 var(--jade);
}
.model-choice-main,
.model-route-owner {
  min-width: 0;
  display: grid;
  gap: 0.125rem;
}
.model-choice-main b {
  overflow: hidden;
  font: 500 var(--form-help) / 1.35 var(--mono, monospace);
  text-overflow: ellipsis;
  white-space: nowrap;
}
.model-choice-main small,
.model-route-owner small {
  overflow: hidden;
  color: var(--muted);
  font: 400 var(--form-help) / 1.35 var(--sans);
  text-overflow: ellipsis;
  white-space: nowrap;
}
.model-route-owner {
  max-width: 7.5rem;
  justify-items: end;
  text-align: right;
}
.model-route-owner em {
  max-width: 100%;
  overflow: hidden;
  color: var(--jade);
  font: 500 var(--form-help) / 1.35 var(--sans);
  font-style: normal;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.model-choice-list > button > i {
  grid-column: 1 / -1;
  width: max-content;
  padding: 0.08rem 0.35rem;
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  color: var(--muted);
  font: 500 var(--form-help) / 1.2 var(--sans);
  font-style: normal;
}
.model-catalog-empty {
  margin: 0.75rem 0;
  padding: 1rem;
  border: 1px dashed var(--line-strong);
  border-radius: var(--radius-panel);
  color: var(--muted);
  font: 400 var(--form-help) / 1.5 var(--sans);
  text-align: center;
}
.model-manual-entry {
  border-top: 1px solid var(--line);
  background: var(--surface-raised, var(--surface));
}
.model-manual-entry > button {
  width: 100%;
  min-height: 2.125rem;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 0.75rem;
  border: 0;
  background: transparent;
  color: var(--muted);
  font: 400 var(--form-help) / 1.4 var(--sans);
  cursor: pointer;
}
.model-manual-entry > button b {
  color: var(--jade);
  font: 600 var(--form-help) / 1.4 var(--sans);
}
.model-manual-entry > div {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-items: end;
  gap: 0.625rem;
  padding: 0.625rem 0.75rem 0.75rem;
}
.model-catalog-panel.manual-open {
  grid-template-rows: auto minmax(0, 1fr);
}
.model-catalog-panel.manual-open .model-manual-entry {
  min-height: 0;
  overflow: auto;
}
.model-catalog-panel :is(button, input, select):focus-visible {
  outline: 2px solid var(--jade);
  outline-offset: 2px;
}
.model-manual-entry label {
  display: grid;
  gap: 0.25rem;
  color: var(--muted);
  font: 500 var(--form-help) / 1.35 var(--sans);
}
.model-manual-entry select,
.model-manual-entry input {
  width: 100%;
  min-height: var(--form-control-height);
  padding: 0 0.5rem;
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  background: var(--surface);
  color: var(--ink);
  font: 400 var(--form-text) / 1.4 var(--sans);
}
.model-manual-entry > div > button {
  min-height: var(--form-control-height);
  padding: 0 0.75rem;
  border: 1px solid var(--jade);
  border-radius: var(--radius-control);
  background: var(--jade);
  color: var(--color-surface);
  font: 600 var(--form-text) / 1.3 var(--sans);
  cursor: pointer;
}
.model-manual-entry > div > button:disabled {
  cursor: default;
  opacity: 0.45;
}
.model-manual-error {
  margin: 0;
  color: var(--danger);
  font: 400 var(--form-help) / 1.5 var(--sans);
}
.compact {
  display: block;
}
.compact .model-catalog-label {
  display: none;
}
.compact .model-catalog-trigger {
  min-height: var(--form-control-compact, 1.75rem);
  grid-template-columns: 1.375rem minmax(0, 1fr) 0.875rem;
  gap: 0.375rem;
  padding: 0.1875rem 0.5rem;
  border: 1px solid var(--line);
  border-radius: var(--radius-control, 0.25rem);
  background: var(--surface-muted, var(--surface));
}
.compact .model-family-mark {
  width: 1.375rem;
  height: 1.375rem;
  font-size: var(--form-help, 0.75rem);
}
.compact .model-trigger-copy {
  min-width: 0;
  gap: 0;
}
.compact .model-trigger-copy b {
  font-size: var(--form-help, 0.75rem);
  line-height: 1.35;
}
.compact .model-trigger-copy small {
  font-size: var(--form-help, 0.75rem);
  line-height: 1.35;
}
.model-catalog-panel.compact-panel {
  width: min(32.5rem, calc(100vw - 2rem));
  height: min(26rem, calc(100vh - 6rem));
}
@keyframes catalog-reveal {
  from {
    opacity: 0;
    transform: translateY(-4px) scale(0.99);
  }
  to {
    opacity: 1;
    transform: none;
  }
}
@media (max-width: 720px) {
  .model-choice-list {
    grid-template-columns: minmax(0, 1fr);
  }
  .model-manual-entry > div {
    grid-template-columns: 1fr;
  }
  .model-manual-entry > div > button {
    width: 100%;
  }
}
@media (prefers-reduced-motion: reduce) {
  .model-catalog-panel {
    animation: none;
  }
}
</style>
