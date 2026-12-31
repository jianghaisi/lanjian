<script setup lang="ts">
import { computed } from 'vue'
import type { AiTask } from '../../../../contracts/index'
import type { LocalModelView } from '../../../../contracts/models/local-model-contracts'

const props = defineProps<{
  model: LocalModelView
  active: boolean
  preparing: boolean
  busy?: boolean
  stopping?: boolean
  stopOperation?: Pick<LocalModelView, 'id' | 'operation' | 'operationId'>
  assigned: string
  target: 'shared' | AiTask
}>()

const retryInspection = computed(
  () =>
    !props.active &&
    props.model.operation === 'inspect' &&
    ['failed', 'cancelled', 'interrupted'].includes(props.model.state)
)
const stopOperation = computed(() =>
  props.stopOperation?.id === props.model.id && props.stopOperation.operationId ? props.stopOperation : props.model
)
const awaitingStatus = computed(
  () => props.active && (!props.model.operationId || props.model.operationId !== stopOperation.value.operationId)
)
const installationUnavailable = computed(() => props.model.state === 'not-installed' && !props.model.canDownload)

const emit = defineEmits<{
  install: []
  inspect: []
  cancel: []
  use: []
  'update:target': [value: 'shared' | AiTask]
}>()

const labels: Record<LocalModelView['state'], string> = {
  'not-installed': '未安装',
  detected: '待检测',
  downloading: '下载中',
  verifying: '校验中',
  installing: '安装中',
  checking: '检测中',
  ready: '本机可用',
  failed: '准备失败',
  cancelled: '已停止',
  interrupted: '已中断'
}

const size = (bytes: number) => (bytes >= 1e9 ? (bytes / 1e9).toFixed(2) + ' GB' : (bytes / 1e6).toFixed(0) + ' MB')
const compactCount = (n?: number) => {
  if (n === undefined) return ''
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`
  return String(n)
}

function changeTarget(event: Event) {
  const value = (event.target as HTMLSelectElement).value
  if (['shared', 'outline', 'chapterOutline', 'prose', 'review'].includes(value)) {
    emit('update:target', value as 'shared' | AiTask)
  }
}
</script>

<template>
  <article
    class="store-model vsc-model-card"
    :class="{ 'is-active': active, 'is-ready': model.state === 'ready' }"
    :data-model-id="model.id"
  >
    <div class="model-heading">
      <span class="model-series">{{ model.publisher || model.family }} / {{ model.family }}</span>
      <span class="model-state" :data-state="awaitingStatus ? 'pending' : model.state" role="status">
        <i aria-hidden="true" />{{ awaitingStatus ? '准备中' : labels[model.state] }}
      </span>
    </div>

    <h3 class="model-title">{{ model.name }}</h3>

    <div class="model-badges">
      <span>{{ model.quantization }}</span>
      <span>{{ size(model.bytes) }}</span>
      <span>{{ model.publisherKind === 'community' ? '社区量化' : '官方权重' }}</span>
      <span v-if="model.downloads !== undefined">下载 {{ compactCount(model.downloads) }}</span>
      <span v-if="model.developmentStatus === 'tested'" class="tested">有实测记录</span>
      <span v-else>未开发实测</span>
    </div>

    <p class="model-description">{{ model.description }}</p>

    <div v-if="active" class="model-progress" aria-live="polite">
      <span v-if="awaitingStatus">正在确认准备状态…</span>
      <template v-else>
        <div>
          <span>{{ model.message }}</span>
          <strong>{{ model.progress }}%</strong>
        </div>
        <progress :value="model.progress" max="100" :aria-label="model.name + '：' + model.message" />
        <span v-if="model.totalBytes">{{ size(model.receivedBytes || 0) }} / {{ size(model.totalBytes) }}</span>
      </template>
    </div>
    <p
      v-else-if="model.state !== 'not-installed' || installationUnavailable"
      class="model-message"
      :class="{ 'store-error': model.state === 'failed' }"
    >
      {{ model.message }}
    </p>

    <p v-if="assigned" class="model-assigned">当前用于 · {{ assigned }}</p>

    <div class="model-actions" :class="{ 'model-retry': retryInspection }">
      <button
        v-if="active"
        type="button"
        class="model-button secondary"
        :disabled="stopping || !stopOperation.operationId"
        @click="emit('cancel')"
      >
        {{
          stopping
            ? '正在停止…'
            : !stopOperation.operationId
              ? '等待状态…'
              : stopOperation.operation === 'install'
                ? '停止安装'
                : '停止检测'
        }}
      </button>
      <button v-else-if="installationUnavailable" type="button" class="model-button secondary" disabled>暂不支持安装</button>
      <template v-else-if="retryInspection">
        <button
          type="button"
          class="model-button primary"
          :disabled="busy || preparing"
          :data-testid="'inspect-' + model.id"
          @click="emit('inspect')"
        >
          重新检测
        </button>
        <button
          v-if="model.canDownload"
          type="button"
          class="model-button secondary"
          :disabled="busy || preparing"
          :data-testid="'install-' + model.id"
          @click="emit('install')"
        >
          继续安装
        </button>
      </template>
      <button
        v-else-if="model.canDownload && !['ready', 'detected'].includes(model.state)"
        type="button"
        class="model-button primary"
        :disabled="busy || preparing"
        :data-testid="'install-' + model.id"
        @click="emit('install')"
      >
        {{ model.state === 'not-installed' ? '下载安装' : '继续安装' }}
      </button>
      <button
        v-else
        type="button"
        class="model-button secondary"
        :disabled="busy || preparing || model.state === 'not-installed'"
        :data-testid="'inspect-' + model.id"
        @click="emit('inspect')"
      >
        {{ model.state === 'ready' ? '重新检测' : '检测并启用' }}
      </button>

      <div v-if="model.state === 'ready'" class="model-assign">
        <select :value="target" :aria-label="model.name + '使用模块'" :disabled="busy || preparing" @change="changeTarget">
          <option value="shared">全部写作任务</option>
          <option value="outline">总纲</option>
          <option value="chapterOutline">章纲</option>
          <option value="prose">正文</option>
          <option value="review">审校</option>
        </select>
        <button
          type="button"
          class="model-button primary"
          :disabled="busy || preparing"
          data-testid="assign-local-model"
          @click="emit('use')"
        >
          选用模型
        </button>
      </div>
    </div>

    <p v-if="retryInspection" class="model-estimate">
      重新检测不下载文件<span v-if="model.canDownload">；需要补齐资源时，可继续安装</span>。
    </p>
    <p v-if="preparing && !active" class="model-estimate">另一模型正在准备，完成或停止后可开始。</p>
    <p v-else-if="model.canDownload && !active && model.state !== 'ready'" class="model-estimate">
      {{ retryInspection ? '继续安装预计下载' : '预计下载' }} {{ size(model.downloadBytes ?? model.bytes) }} · 需可用空间
      {{ size(model.requiredDiskBytes ?? model.bytes) }}
    </p>

    <details class="model-details">
      <summary>技术规格<span>{{ model.license }}</span></summary>
      <div class="model-detail-body">
        <dl>
          <div v-if="model.repoId"><dt>仓库地址</dt><dd>{{ model.repoId }}</dd></div>
          <div><dt>发布者</dt><dd>{{ model.publisher || model.family }}</dd></div>
          <div><dt>应用上下文</dt><dd>{{ model.contextTokens.toLocaleString() }} tokens</dd></div>
          <div><dt>版本摘要</dt><dd :title="model.revision">{{ model.revision.slice(0, 12) }}</dd></div>
        </dl>
      </div>
    </details>
  </article>
</template>

<style scoped>
.vsc-model-card {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  min-width: 0;
  padding: 0.75rem;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: var(--radius-panel, 0.375rem);
  background: var(--vsc-bg-sidebar, var(--surface-raised));
  color: var(--vsc-fg, var(--ink));
  font: 400 var(--form-help, 0.75rem) / 1.5 var(--sans);
  transition: border-color 120ms ease;
}
.vsc-model-card:hover,
.vsc-model-card.is-active {
  border-color: var(--vsc-accent, var(--jade));
}
.model-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}
.model-series {
  color: var(--vsc-fg-muted, var(--muted));
  font-size: var(--form-help, 0.75rem);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.model-state {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  color: var(--vsc-fg-muted, var(--muted));
  font-size: var(--form-help, 0.75rem);
  white-space: nowrap;
}
.model-state i {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
}
.is-ready .model-state,
.is-active .model-state {
  color: var(--vsc-accent, var(--jade));
  font-weight: 600;
}
.model-state[data-state=failed] {
  color: var(--danger);
}
.model-title {
  margin: 0;
  font: 600 var(--form-text, 0.8125rem) / 1.4 var(--sans);
  color: var(--vsc-fg, var(--ink));
  overflow-wrap: anywhere;
}
.model-badges {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
}
.model-badges span {
  padding: 0.1rem 0.4rem;
  border-radius: var(--radius-control, 0.25rem);
  border: 1px solid var(--vsc-border, var(--line));
  background: var(--vsc-bg-editor, var(--surface));
  color: var(--vsc-fg-muted, var(--muted));
  font-size: var(--form-help, 0.75rem);
}
.model-badges .tested {
  color: var(--vsc-accent, var(--jade));
  border-color: color-mix(in srgb, var(--jade) 35%, var(--vsc-border, var(--line)));
}
.model-description {
  margin: 0;
  color: var(--vsc-fg-muted, var(--muted));
  font-size: var(--form-help, 0.75rem);
  line-height: 1.5;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.model-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.375rem;
  margin-top: auto;
}
.model-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: var(--form-control-height, 2rem);
  padding: 0 0.625rem;
  border-radius: var(--radius-control, 0.25rem);
  border: 1px solid var(--vsc-border, var(--line));
  background: var(--vsc-bg-editor, var(--surface));
  color: var(--vsc-fg, var(--ink));
  font: 500 var(--form-text, 0.8125rem) / 1.3 var(--sans);
  cursor: pointer;
}
.model-button.primary {
  background: var(--vsc-accent, var(--jade));
  border-color: var(--vsc-accent, var(--jade));
  color: var(--color-surface);
}
.model-button:hover:not(:disabled) {
  border-color: var(--vsc-accent, var(--jade));
}
.model-button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.model-assign {
  display: flex;
  gap: 0.375rem;
  flex: 1 1 100%;
}
.model-assign select {
  flex: 1;
  min-width: 0;
  min-height: var(--form-control-height, 2rem);
  padding: 0 0.5rem;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: var(--radius-control, 0.25rem);
  background: var(--vsc-bg-input, var(--surface));
  color: var(--vsc-fg, var(--ink));
  font: 400 var(--form-text, 0.8125rem) / 1.4 var(--sans);
}
.model-estimate,
.model-message,
.model-assigned {
  margin: 0;
  font-size: var(--form-help, 0.75rem);
  color: var(--vsc-fg-muted, var(--muted));
}
.model-assigned {
  color: var(--vsc-accent, var(--jade));
  font-weight: 500;
}
.store-error {
  color: var(--danger);
}
.model-progress {
  display: grid;
  gap: 0.25rem;
  font-size: var(--form-help, 0.75rem);
  color: var(--vsc-accent, var(--jade));
}
.model-progress > div {
  display: flex;
  justify-content: space-between;
}
progress {
  width: 100%;
  height: 4px;
  accent-color: var(--vsc-accent, var(--jade));
}
.model-details {
  padding-top: 0.375rem;
  border-top: 1px solid var(--vsc-border, var(--line));
  font-size: var(--form-help, 0.75rem);
  color: var(--vsc-fg-muted, var(--muted));
}
.model-details summary {
  display: flex;
  justify-content: space-between;
  cursor: pointer;
}
.model-detail-body dl {
  margin: 6px 0 0;
  display: grid;
  gap: 3px;
}
.model-detail-body dl > div {
  display: flex;
  justify-content: space-between;
  gap: 8px;
}
.model-detail-body dd {
  margin: 0;
  color: var(--vsc-fg, var(--ink));
  overflow: hidden;
  text-overflow: ellipsis;
}
</style>
