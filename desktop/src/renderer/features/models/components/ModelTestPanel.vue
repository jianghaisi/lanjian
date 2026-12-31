<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import type { ModelConnectionsApi, ModelProbeResult } from '../../../../contracts/models/model-connections-contracts'
import type { GlobalConnectionView } from '../../../../contracts/models/model-connections'
import ModelParameterEditor from './ModelParameterEditor.vue'
import { useModelTests } from '../composables/use-model-tests'
import ArchiveAction from '../../../ui/ArchiveAction.vue'

const props = defineProps<{ api: ModelConnectionsApi; connection: GlobalConnectionView; disabled?: boolean; allowDefault?: boolean }>()
const emit = defineEmits<{ busy: [value: boolean]; choose: [result: ModelProbeResult] }>()
const { catalog, setParameters, rows, selected, error, loading, testing, busy, load, testModels, cancel, dispose } = useModelTests(props.api)
const query = ref('')
const batchOpen = ref(false)
const visible = computed(() => rows.value.filter(row => row.model.toLowerCase().includes(query.value.trim().toLowerCase())))
const finished = computed(() => rows.value.filter(row => ['passed', 'failed', 'cancelled'].includes(row.status)).length)
const labels = { idle: '未测试', queued: '队列中', testing: '测试中', passed: '通过', failed: '失败', cancelled: '已停止' }
watch(busy, value => emit('busy', value), { immediate: true })
// Parent keys this panel by connection identity/revision; every entry is an explicit user action.
void load(props.connection)
onBeforeUnmount(() => {
  dispose()
  emit('busy', false)
})
</script>

<template>
  <section class="model-tests" data-testid="model-test-panel" :aria-busy="busy">
    <header class="probe-header">
      <div class="probe-title">
        <h4>模型列表与连通探测</h4>
        <p>
          <template v-if="catalog">
            已获取 <b>{{ catalog.entries.length }}</b> 个型号（可文本探测 <b>{{ rows.length }}</b> 个） · 更新于 {{ new Date(catalog.fetchedAt).toLocaleTimeString() }}
          </template>
          <template v-else>发送极短文本请求验证可用性，不会上传任何小说书稿。</template>
        </p>
      </div>
      <div class="probe-header-actions">
        <ArchiveAction v-if="rows.length" compact :disabled="busy || disabled" :aria-expanded="batchOpen" @click="batchOpen = !batchOpen">
          {{ batchOpen ? '收起批量' : '批量测试' }}
        </ArchiveAction>
        <ArchiveAction compact :disabled="busy || disabled" @click="load(connection)">重新获取模型</ArchiveAction>
      </div>
    </header>

    <p v-if="loading" class="probe-status" role="status">正在从服务商拉取可用模型目录…</p>
    <p v-if="error" class="probe-status error" role="alert">{{ error }}</p>

    <div v-if="rows.length" class="probe-filter-bar">
      <div class="probe-search-box">
        <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
          <circle cx="7" cy="7" r="4.5" /><path d="M10.5 10.5L14 14" stroke-linecap="round" />
        </svg>
        <input v-model="query" type="search" class="vsc-bare-search-input" aria-label="筛选模型" placeholder="搜索模型 ID（如 deepseek / claude / gemini / gpt）…" :disabled="busy || disabled" />
      </div>
    </div>

    <div v-if="rows.length && batchOpen" class="probe-batch-bar">
      <ArchiveAction compact :disabled="busy || disabled" @click="selected = selected.length === rows.length ? [] : rows.map(row => row.model)">
        {{ selected.length === rows.length ? '取消全选' : '全选' }}
      </ArchiveAction>
      <ArchiveAction compact :disabled="busy || disabled || !selected.length" @click="testModels(selected)">测试所选 ({{ selected.length }})</ArchiveAction>
      <ArchiveAction compact :disabled="busy || disabled" data-testid="test-all-models" @click="testModels(rows.map(row => row.model))">全部测试 ({{ rows.length }})</ArchiveAction>
      <small>全部测试会逐一调用该服务商返回的所有可文本测试模型。</small>
    </div>

    <div v-if="busy" class="probe-progress-bar" role="status">
      <span>{{ testing ? `正在探测 · ${finished} / ${rows.length} 已完成` : '正在读取服务商接口…' }}</span>
      <ArchiveAction compact data-testid="stop-model-tests" @click="cancel">停止</ArchiveAction>
    </div>

    <div v-if="rows.length" class="test-list">
      <article v-for="row in visible" :key="row.model" :data-model="row.model" class="test-row">
        <div class="test-row-main">
          <label class="test-model-name">
            <input v-if="batchOpen" v-model="selected" type="checkbox" :value="row.model" :disabled="busy || disabled" />
            <code class="probe-model-id">{{ row.model }}</code>
          </label>
          <div class="test-row-actions">
            <span :class="['result-pill', row.status]" role="status">{{ labels[row.status] }}</span>
            <ArchiveAction compact :disabled="busy || disabled" @click="testModels([row.model])">测试</ArchiveAction>
            <ArchiveAction v-if="allowDefault && row.result?.success" variant="primary" compact :disabled="busy || disabled" @click="emit('choose', row.result)">设为新书默认</ArchiveAction>
          </div>
        </div>

        <p v-if="row.message" class="test-message" :class="{ error: row.status === 'failed' }">{{ row.message }}</p>
        <p v-if="row.result?.diagnostics" class="test-time">
          响应型号 {{ row.result.diagnostics.responseModel ?? row.model }} · 输入 {{ row.result.diagnostics.inputTokens ?? '—' }} / 输出 {{ row.result.diagnostics.outputTokens ?? '—' }} tokens
        </p>

        <details v-if="row.profile" class="row-parameters">
          <summary>测试参数微调</summary>
          <ModelParameterEditor
            operation="probe"
            :model-value="row.profile"
            :target="{ protocol: connection.protocol, baseUrl: connection.baseUrl, model: row.model, metadata: catalog?.entries.find(e => e.id === row.model) }"
            task="prose"
            :label="row.model"
            :disabled="busy || disabled"
            @update:model-value="setParameters(row.model, $event)"
          />
        </details>
      </article>
      <p v-if="!visible.length" class="probe-empty">没有匹配“{{ query.trim() }}”的模型。</p>
    </div>
  </section>
</template>

<style scoped>
.model-tests {
  display: grid;
  gap: 0.625rem;
  border-top: 1px solid var(--line);
  padding-top: 0.75rem;
  min-width: 0;
}
.probe-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}
.probe-title {
  display: grid;
  gap: 0.125rem;
}
.probe-header-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.375rem;
}
h4,
p {
  margin: 0;
}
h4 {
  font: 600 var(--form-text, 0.8125rem) / 1.4 var(--sans);
  color: var(--ink);
}
p,
small {
  color: var(--muted);
  font: 400 var(--form-help, 0.75rem) / 1.5 var(--sans);
}
.probe-status {
  padding: 0.375rem 0.625rem;
  border-radius: var(--radius-panel, 0.375rem);
  border: 1px solid var(--line);
  background: var(--surface-raised);
}
.probe-filter-bar {
  display: flex;
  gap: 0.5rem;
}
.probe-search-box {
  flex: 1;
  display: flex;
  align-items: center;
  gap: 0.45rem;
  min-height: var(--form-control-height, 2rem);
  padding: 0 0.625rem;
  border: 1px solid var(--line);
  border-radius: var(--radius-control, 0.25rem);
  background: var(--surface-raised);
  color: var(--muted);
}
.probe-search-box:focus-within {
  border-color: var(--jade);
}
.probe-search-box input {
  flex: 1;
  min-width: 0;
}
.probe-batch-bar,
.probe-progress-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.45rem;
  padding: 0.45rem 0.625rem;
  border: 1px solid var(--line);
  border-radius: var(--radius-panel, 0.375rem);
  background: var(--surface-raised);
  font: 400 var(--form-help, 0.75rem) / 1.4 var(--sans);
}
.probe-progress-bar {
  justify-content: space-between;
  border-color: color-mix(in srgb, var(--jade) 38%, var(--line));
  background: var(--jade-wash);
}
.test-list {
  max-height: 20rem;
  overflow: auto;
  border: 1px solid var(--line);
  border-radius: var(--radius-panel, 0.375rem);
  background: var(--surface);
}
.test-row {
  display: grid;
  gap: 0.3125rem;
  padding: 0.5rem 0.625rem;
  border-bottom: 1px solid var(--line);
}
.test-row:last-child {
  border-bottom: 0;
}
.test-row-main {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}
.test-model-name {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  min-width: 0;
  flex: 1 1 10rem;
}
.probe-model-id {
  font: 500 var(--form-help, 0.75rem) / 1.4 var(--mono, monospace);
  color: var(--ink);
  overflow-wrap: anywhere;
}
.test-row-actions {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.375rem;
}
.result-pill {
  padding: 0.08rem 0.45rem;
  border-radius: 999px;
  border: 1px solid var(--line);
  background: var(--surface-raised);
  color: var(--muted);
  font: 500 var(--form-help, 0.75rem) / 1.3 var(--sans);
}
.result-pill.passed {
  border-color: color-mix(in srgb, var(--jade) 40%, var(--line));
  background: var(--jade-wash);
  color: var(--jade);
}
.result-pill.failed {
  border-color: color-mix(in srgb, var(--danger) 40%, var(--line));
  color: var(--danger);
}
.error {
  color: var(--danger);
}
.row-parameters {
  min-width: 0;
}
.row-parameters summary {
  cursor: pointer;
  color: var(--jade);
  font: 500 var(--form-help, 0.75rem) / 1.4 var(--sans);
}
.probe-empty {
  padding: 1rem;
  text-align: center;
}
</style>
