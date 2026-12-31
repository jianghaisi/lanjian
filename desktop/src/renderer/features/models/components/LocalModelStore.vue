<script setup lang="ts">
import LocalModelCard from './LocalModelCard.vue'
import WorkbenchIcon from '../../../ui/WorkbenchIcon.vue'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import type { AiSettings, AiTask } from '../../../../contracts/index'
import type {
  LocalModelHubSort,
  LocalModelMirrorId,
  LocalModelsApi,
  LocalModelView
} from '../../../../contracts/models/local-model-contracts'
import { LOCAL_CONNECTION_ID } from '../../../../contracts/models/local-model-contracts'
import { useLocalModels } from '../composables/use-local-models'

const props = defineProps<{ api: LocalModelsApi; settings: AiSettings; busy?: boolean }>()
const emit = defineEmits<{ use: [model: LocalModelView, target: 'shared' | AiTask]; changed: [] }>()
const {
  models,
  loading,
  checking,
  stopping,
  activeOperation,
  error,
  actionError,
  feed,
  feedBusy,
  feedNotice,
  hubSort,
  refresh,
  inspect,
  install,
  cancel,
  updateFeedConfig,
  syncRemoteFeed,
  searchLiveHub,
  dismissActionError
} = useLocalModels(props.api)

const feedDrawerOpen = ref(false)
const draftFeedUrl = ref('')
const draftAutoUpdate = ref(true)
const draftMirror = ref<LocalModelMirrorId>('hf-mirror')
const draftCustomMirror = ref('')
let hubSearchTimer: ReturnType<typeof setTimeout> | undefined

onBeforeUnmount(() => {
  clearTimeout(hubSearchTimer)
})

watch(
  feed,
  next => {
    if (!feedDrawerOpen.value) {
      draftFeedUrl.value = next.feedUrl
      draftAutoUpdate.value = next.autoUpdate
      draftMirror.value = next.mirror
      draftCustomMirror.value = next.customMirrorOrigin
    }
  },
  { immediate: true }
)

const hubHostName = computed(() =>
  feed.value.mirror === 'hf-mirror'
    ? 'hf-mirror.com 国内直连站'
    : feed.value.mirror === 'custom' && feed.value.customMirrorOrigin
      ? feed.value.customMirrorOrigin
      : 'huggingface.co 官方站'
)

const feedSourceLabel = computed(() => {
  if (feedBusy.value) return `正在从 ${hubHostName.value} 实时拉取 GGUF 模型…`
  if (feed.value.source === 'live-feed') return `网站实时同步 · ${feed.value.remoteModelCount} 款在线模型`
  if (feed.value.source === 'cached-feed') return `网站缓存目录 · ${feed.value.remoteModelCount} 款在线模型`
  return `本地基础目录 · 点击右侧立即拉取全站模型`
})

const lastSyncedText = computed(() => {
  if (!feed.value.lastSyncedAt) return hubHostName.value
  const date = new Date(feed.value.lastSyncedAt)
  return Number.isNaN(date.getTime())
    ? hubHostName.value
    : `${hubHostName.value} · 更新于 ${date.toLocaleTimeString('zh-CN', { hour12: false })}`
})

async function handleQuickMirrorChange(nextMirror: LocalModelMirrorId) {
  draftMirror.value = nextMirror
  if (nextMirror === 'custom' && !feed.value.customMirrorOrigin) {
    feedDrawerOpen.value = true
    return
  }
  await updateFeedConfig({
    feedUrl: feed.value.feedUrl,
    autoUpdate: feed.value.autoUpdate,
    mirror: nextMirror,
    customMirrorOrigin: feed.value.customMirrorOrigin
  })
  if (!feed.value.feedUrl) {
    await searchLiveHub(query.value, hubSort.value)
  }
}

async function handleHubSortChange(nextSort: LocalModelHubSort) {
  await searchLiveHub(query.value, nextSort)
}

async function saveFeedDrawer() {
  await updateFeedConfig({
    feedUrl: draftFeedUrl.value.trim(),
    autoUpdate: draftAutoUpdate.value,
    mirror: draftMirror.value,
    customMirrorOrigin: draftCustomMirror.value.trim()
  })
  if (!actionError.value) {
    feedDrawerOpen.value = false
    await syncRemoteFeed()
  }
}

let lastAvailability: string | undefined
watch([models, error], () => {
  const ready = models.value
    .filter(m => m.state === 'ready')
    .map(m => [m.id, m.revision])
    .sort(([a], [b]) => a!.localeCompare(b!))
  const availability = JSON.stringify([Boolean(error.value), ready])
  if (availability === lastAvailability) return
  lastAvailability = availability
  emit('changed')
})

const scopes = [
  { value: 'all', label: '在线模型广场' },
  { value: 'ready', label: '本机已就绪' },
  { value: 'attention', label: '下载/待处理' }
] as const

const quickHubTags = ['Qwen3', 'DeepSeek', 'GLM', 'Gemma', 'Llama', 'Mistral', 'Phi']

const query = ref('')
const scope = ref<(typeof scopes)[number]['value']>('all')
const family = ref('')
const order = ref('catalog')
const searchInput = ref<HTMLInputElement | null>(null)

function triggerLiveWebsiteSearch(immediate = false) {
  clearTimeout(hubSearchTimer)
  if (feed.value.feedUrl) return
  if (immediate) {
    void searchLiveHub(query.value, hubSort.value)
    return
  }
  const q = query.value.trim()
  if (q.length >= 2) {
    hubSearchTimer = setTimeout(() => {
      void searchLiveHub(q, hubSort.value)
    }, 420)
  }
}

function pickQuickTag(tag: string) {
  query.value = query.value === tag ? '' : tag
  scope.value = 'all'
  void searchLiveHub(query.value, hubSort.value)
}

const activeFilters = computed(() =>
  [
    scope.value === 'all' ? '' : scopes.find(item => item.value === scope.value)!.label,
    family.value ? '系列：' + family.value : '',
    query.value.trim() ? '搜索：' + query.value.trim() : ''
  ].filter(Boolean)
)

const targets = ref<Record<string, 'shared' | AiTask>>({})
const families = computed(() => [...new Set(models.value.map(m => m.family))])
const modelsByScope = computed(() => ({
  all: models.value,
  ready: models.value.filter(m => m.state === 'ready'),
  attention: models.value.filter(m =>
    ['detected', 'downloading', 'verifying', 'installing', 'checking', 'failed', 'cancelled', 'interrupted'].includes(m.state)
  )
}))
const countsKnown = computed(() => !loading.value && !error.value)
const activeModel = computed(() => models.value.find(m => m.id === checking.value))
const activePreparation = computed(() =>
  activeOperation.value?.id === checking.value ? activeOperation.value : activeModel.value
)
const visible = computed(() => {
  const needle = query.value.trim().toLowerCase()
  const rows = modelsByScope.value[scope.value]
    .filter(
      m =>
        (!family.value || m.family === family.value) &&
        (!needle ||
          [m.name, m.id, m.family, m.description, m.publisher, m.repoId, m.quantization]
            .filter(Boolean)
            .join(' ')
            .toLowerCase()
            .includes(needle))
    )
    .slice()
  if (order.value === 'size') rows.sort((a, b) => a.bytes - b.bytes)
  else if (order.value === 'downloads') rows.sort((a, b) => (b.downloads ?? 0) - (a.downloads ?? 0))
  else if (order.value === 'name') rows.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'))
  return rows
})

const assignments = (id: string) =>
  props.settings.routingMode === 'shared'
    ? props.settings.shared.connectionId === LOCAL_CONNECTION_ID && props.settings.shared.model === id
      ? '全部写作任务'
      : ''
    : Object.entries(props.settings.tasks)
        .filter(([, p]) => p.connectionId === LOCAL_CONNECTION_ID && p.model === id)
        .map(([key]) => ({ outline: '总纲', chapterOutline: '章纲', prose: '正文', review: '审校' })[key])
        .join('、')

function resetFilters() {
  query.value = ''
  family.value = ''
  scope.value = 'all'
  searchInput.value?.focus()
}
</script>

<template>
  <section class="local-model-store settings-card vsc-model-hub" data-testid="local-model-store">
    <!-- Top VS Code Hub Header & Website Sync Controls -->
    <header class="vsc-hub-header" data-testid="local-model-feed-bar">
      <div class="vsc-hub-title-block">
        <div class="vsc-hub-title-row">
          <h3>在线模型商店（自动同步 GGUF 权重网站）</h3>
          <span class="vsc-hub-badge" :class="{ syncing: feedBusy }">{{ feedSourceLabel }}</span>
        </div>
        <p>{{ lastSyncedText }} · 全部权重均自动拉取官方/社区量化文件并校验 64 位 SHA-256</p>
      </div>

      <div class="vsc-hub-controls">
        <label class="vsc-hub-select">
          <span>模型网站源</span>
          <select
            :value="feed.mirror"
            :disabled="feedBusy"
            aria-label="模型下载镜像通道"
            data-testid="local-model-mirror-select"
            @change="handleQuickMirrorChange(($event.target as HTMLSelectElement).value as LocalModelMirrorId)"
          >
            <option value="hf-mirror">HF-Mirror 国内直连（推荐）</option>
            <option value="huggingface">HuggingFace 官方站</option>
            <option value="custom">自定义镜像源</option>
          </select>
        </label>

        <label v-if="!feed.feedUrl" class="vsc-hub-select">
          <span>网站榜单</span>
          <select
            :value="hubSort"
            :disabled="feedBusy"
            aria-label="网站模型榜单排序"
            data-testid="local-model-hub-sort"
            @change="handleHubSortChange(($event.target as HTMLSelectElement).value as LocalModelHubSort)"
          >
            <option value="trending">全站热门趋势</option>
            <option value="downloads">累计最多下载</option>
            <option value="recent">最新上架更新</option>
          </select>
        </label>

        <button
          type="button"
          class="vsc-hub-btn primary"
          :disabled="feedBusy"
          data-testid="local-model-feed-refresh"
          @click="feed.feedUrl ? syncRemoteFeed() : searchLiveHub(query, hubSort)"
        >
          <WorkbenchIcon name="refresh" :size="13" />
          <span>{{ feedBusy ? '同步网站中…' : '同步最新模型' }}</span>
        </button>

        <button
          type="button"
          class="vsc-hub-btn"
          :aria-expanded="feedDrawerOpen"
          data-testid="local-model-feed-config-toggle"
          @click="feedDrawerOpen = !feedDrawerOpen"
        >
          <WorkbenchIcon name="settings" :size="13" />
          <span>高级源</span>
        </button>
      </div>
    </header>

    <!-- Optional Custom Enterprise Feed / Custom Mirror Drawer -->
    <form v-if="feedDrawerOpen" class="vsc-hub-drawer" data-testid="local-model-feed-drawer" @submit.prevent="saveFeedDrawer">
      <div class="vsc-hub-drawer-grid">
        <label>
          <span>私有模型清单 JSON URL（留空则自动直连上方模型网站实时抓取与搜索全站 GGUF 模型）</span>
          <input
            v-model="draftFeedUrl"
            type="url"
            placeholder="默认留空自动从模型网站同步；仅在使用自建清单时填写 https://..."
            data-testid="local-model-feed-url-input"
          />
        </label>
        <label v-if="draftMirror === 'custom'">
          <span>自定义网站镜像前缀（替代 https://huggingface.co）</span>
          <input
            v-model="draftCustomMirror"
            type="url"
            placeholder="https://hf-mirror.com"
            data-testid="local-model-custom-mirror-input"
          />
        </label>
      </div>
      <div class="vsc-hub-drawer-footer">
        <label class="vsc-hub-check">
          <input v-model="draftAutoUpdate" type="checkbox" data-testid="local-model-feed-autoupdate" />
          <span>打开模型商店时自动连接模型网站同步最新型号与下载链接</span>
        </label>
        <div class="vsc-hub-drawer-actions">
          <button type="button" class="vsc-hub-btn" :disabled="feedBusy" @click="feedDrawerOpen = false">取消</button>
          <button type="submit" class="vsc-hub-btn primary" :disabled="feedBusy" data-testid="local-model-feed-save">保存配置</button>
        </div>
      </div>
    </form>

    <!-- Live Website Search Bar & Quick Family Chips -->
    <div class="vsc-hub-search-bar">
      <div class="vsc-hub-search-input-wrap">
        <WorkbenchIcon name="search" :size="13" />
        <input
          ref="searchInput"
          v-model="query"
          type="text"
          class="vsc-bare-search-input"
          aria-label="搜索模型"
          data-testid="local-model-hub-search-input"
          placeholder="输入任意模型名实时检索网站（如 Qwen3、DeepSeek-R1、GLM-4、Gemma-3、Llama）并回车…"
          @input="triggerLiveWebsiteSearch(false)"
          @keydown.enter.prevent="triggerLiveWebsiteSearch(true)"
          @keydown.escape="query && ($event.stopPropagation(), (query = ''))"
        />
        <button
          v-if="!feed.feedUrl"
          type="button"
          class="vsc-hub-inline-search-btn"
          :disabled="feedBusy"
          data-testid="local-model-hub-search-btn"
          @click="triggerLiveWebsiteSearch(true)"
        >
          全站搜索
        </button>
      </div>

      <div class="vsc-hub-quick-tags" aria-label="热门开源大模型系列快捷检索">
        <button
          v-for="tag in quickHubTags"
          :key="tag"
          type="button"
          class="vsc-hub-tag"
          :class="{ active: query.toLowerCase() === tag.toLowerCase() }"
          @click="pickQuickTag(tag)"
        >
          {{ tag }}
        </button>
      </div>
    </div>

    <!-- Scope Tabs + Family/Order Filters -->
    <div class="vsc-hub-filter-row">
      <div class="vsc-hub-scope-tabs" role="group" aria-label="模型范围">
        <button
          v-for="item in scopes"
          :key="item.value"
          type="button"
          :aria-pressed="scope === item.value"
          class="vsc-hub-scope-tab"
          :class="{ active: scope === item.value }"
          :data-testid="'model-scope-' + item.value"
          @click="scope = item.value"
        >
          <span>{{ item.label }}</span>
          <em>{{ countsKnown ? modelsByScope[item.value].length : '—' }}</em>
        </button>
      </div>

      <div class="vsc-hub-subfilters">
        <select v-model="family" aria-label="筛选模型系列">
          <option value="">全部系列</option>
          <option v-for="item in families" :key="item" :value="item">{{ item }}</option>
        </select>
        <select v-model="order" aria-label="模型排列方式">
          <option value="catalog">网站推荐排序</option>
          <option value="downloads">下载热度从高到低</option>
          <option value="size">文件体积从小到大</option>
          <option value="name">按名称排序</option>
        </select>
        <span class="vsc-hub-count" data-testid="model-store-count">
          共 <b>{{ countsKnown ? models.length : '—' }}</b> 款 · 本机可用 <b>{{ countsKnown ? modelsByScope.ready.length : 0 }}</b> 款
        </span>
      </div>
    </div>

    <div v-if="activeFilters.length" class="vsc-hub-active-filters" role="group" aria-label="当前筛选" data-testid="model-filter-summary">
      <span>当前筛选：{{ activeFilters.join(' / ') }}</span>
      <button type="button" class="vsc-hub-link-btn" data-testid="clear-model-filters" @click="resetFilters">清除筛选</button>
    </div>

    <p v-if="feedNotice" role="status" class="vsc-hub-notice" data-testid="local-model-feed-notice">
      <span>{{ feedNotice }}</span>
      <button type="button" class="vsc-hub-link-btn" @click="dismissActionError">关闭</button>
    </p>

    <div v-if="activePreparation" class="vsc-hub-active-job" role="status">
      <div>
        <b>{{ activePreparation.name }}</b>
        <span v-if="error">状态暂时无法读取，仍可停止本次操作。</span>
        <span v-else-if="activeModel?.operationId && activeModel.operationId === activePreparation.operationId">
          {{ activeModel.message }} · {{ activeModel.progress }}%
        </span>
        <span v-else>正在初始化准备任务…</span>
      </div>
      <button type="button" class="vsc-hub-btn" :disabled="stopping || !activePreparation.operationId" @click="cancel">
        {{ stopping ? '正在停止…' : !activePreparation.operationId ? '等待状态…' : activePreparation.operation === 'install' ? '停止下载安装' : '停止检测' }}
      </button>
    </div>

    <p v-if="error" role="alert" class="vsc-hub-error">
      <span>{{ error }}</span>
      <button type="button" class="vsc-hub-btn" @click="refresh">重新读取</button>
    </p>
    <p v-if="actionError" role="alert" class="vsc-hub-error" data-testid="local-model-action-error">
      <span>{{ actionError }}</span>
      <button type="button" class="vsc-hub-link-btn" @click="dismissActionError">关闭</button>
    </p>

    <div v-if="loading" role="status" class="vsc-hub-empty">正在读取本机与在线模型目录…</div>
    <div v-else-if="!error && !visible.length" class="vsc-hub-empty">
      <b>{{ scope === 'ready' ? '本机还没有已安装就绪的本地模型' : '当前筛选下没有匹配的模型' }}</b>
      <p>{{ scope === 'ready' ? '切换到「在线模型广场」即可从模型网站一键下载安装任意 GGUF 模型。' : '点击「全站搜索」可直接在模型网站检索更多开源模型。' }}</p>
      <div class="vsc-hub-empty-actions">
        <button type="button" class="vsc-hub-btn" data-testid="reset-model-filters" @click="resetFilters">查看全部模型</button>
        <button v-if="query.trim() && !feed.feedUrl" type="button" class="vsc-hub-btn primary" :disabled="feedBusy" @click="triggerLiveWebsiteSearch(true)">
          在网站检索“{{ query.trim() }}”
        </button>
      </div>
    </div>

    <div v-else-if="!error" class="vsc-model-grid">
      <LocalModelCard
        v-for="model in visible"
        :key="model.id"
        :model="model"
        :active="checking === model.id"
        :preparing="!!checking"
        :stopping="stopping"
        :stop-operation="activeOperation?.id === model.id ? activeOperation : undefined"
        :busy="busy"
        :assigned="assignments(model.id)"
        :target="targets[model.id] || 'shared'"
        @update:target="targets[model.id] = $event"
        @install="install(model.id)"
        @inspect="inspect(model.id)"
        @cancel="cancel"
        @use="emit('use', model, targets[model.id] || 'shared')"
      />
    </div>
  </section>
</template>

<style scoped>
.vsc-model-hub {
  display: grid;
  gap: 0.75rem;
  padding: 0.875rem 1rem !important;
  border: 1px solid var(--vsc-border, var(--line)) !important;
  border-radius: var(--radius-panel, 0.375rem) !important;
  background: var(--vsc-bg-editor, var(--surface)) !important;
  color: var(--vsc-fg, var(--ink));
  font: 400 var(--form-text, 0.8125rem) / 1.5 var(--sans);
}
.vsc-hub-header {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.625rem;
  padding-bottom: 0.625rem;
  border-bottom: 1px solid var(--vsc-border, var(--line));
}
.vsc-hub-title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}
.vsc-hub-title-row h3 {
  margin: 0;
  font: 600 var(--form-heading, 0.875rem) / 1.4 var(--sans);
  color: var(--vsc-fg, var(--ink));
}
.vsc-hub-title-block p {
  margin: 0.2rem 0 0;
  color: var(--vsc-fg-muted, var(--muted));
  font: 400 var(--form-help, 0.75rem) / 1.5 var(--sans);
}
.vsc-hub-badge {
  display: inline-flex;
  align-items: center;
  min-height: 1.375rem;
  padding: 0 0.5rem;
  border-radius: var(--radius-control, 0.25rem);
  border: 1px solid color-mix(in srgb, var(--jade) 32%, var(--vsc-border, var(--line)));
  background: color-mix(in srgb, var(--jade) 10%, transparent);
  color: var(--vsc-accent, var(--jade));
  font: 600 var(--form-help, 0.75rem) / 1.3 var(--sans);
}
.vsc-hub-badge.syncing {
  opacity: 0.85;
}
.vsc-hub-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 0.5rem;
}
.vsc-hub-select {
  display: grid;
  gap: 0.2rem;
}
.vsc-hub-select span {
  font: 500 var(--form-help, 0.75rem) / 1.35 var(--sans);
  color: var(--vsc-fg-muted, var(--muted));
}
.vsc-hub-select select,
.vsc-hub-subfilters select,
.vsc-hub-drawer input {
  min-height: var(--form-control-height, 2rem);
  padding: 0 0.5rem;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: var(--radius-control, 0.25rem);
  background: var(--vsc-bg-input, var(--surface));
  color: var(--vsc-fg, var(--ink));
  font: 400 var(--form-text, 0.8125rem) / 1.4 var(--sans);
}
.vsc-hub-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  min-height: var(--form-control-height, 2rem);
  padding: 0 0.625rem;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: var(--radius-control, 0.25rem);
  background: var(--vsc-bg-sidebar, var(--surface-raised));
  color: var(--vsc-fg, var(--ink));
  font: 500 var(--form-text, 0.8125rem) / 1.3 var(--sans);
  cursor: pointer;
}
.vsc-hub-btn:hover:not(:disabled) {
  border-color: var(--vsc-accent, var(--jade));
}
.vsc-hub-btn.primary {
  background: var(--vsc-accent, var(--jade));
  border-color: var(--vsc-accent, var(--jade));
  color: var(--color-surface);
}
.vsc-hub-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.vsc-hub-drawer {
  display: grid;
  gap: 0.625rem;
  padding: 0.625rem 0.75rem;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: var(--radius-panel, 0.375rem);
  background: var(--vsc-bg-sidebar, var(--surface-raised));
}
.vsc-hub-drawer-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(16rem, 1fr));
  gap: 0.625rem;
}
.vsc-hub-drawer-grid label {
  display: grid;
  gap: 0.25rem;
  font: 500 var(--form-help, 0.75rem) / 1.4 var(--sans);
  color: var(--vsc-fg-muted, var(--muted));
}
.vsc-hub-drawer-footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}
.vsc-hub-check {
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
  font: 400 var(--form-help, 0.75rem) / 1.4 var(--sans);
}
.vsc-hub-drawer-actions {
  display: flex;
  gap: 0.375rem;
}
.vsc-hub-search-bar {
  display: grid;
  gap: 0.5rem;
}
.vsc-hub-search-input-wrap {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-height: var(--form-control-height, 2rem);
  padding: 0 0.375rem 0 0.625rem;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: var(--radius-control, 0.25rem);
  background: var(--vsc-bg-input, var(--surface));
}
.vsc-hub-search-input-wrap:focus-within {
  border-color: var(--vsc-accent, var(--jade));
}
.vsc-hub-search-input-wrap input {
  flex: 1;
  min-width: 0;
  border: 0 !important;
  outline: none !important;
  background: transparent !important;
  color: var(--vsc-fg, var(--ink));
  font: 400 var(--form-text, 0.8125rem) / 1.4 var(--sans);
}
.vsc-hub-inline-search-btn {
  min-height: 1.5rem;
  padding: 0 0.5rem;
  border: 1px solid color-mix(in srgb, var(--jade) 35%, var(--vsc-border, var(--line)));
  border-radius: var(--radius-control, 0.25rem);
  background: color-mix(in srgb, var(--jade) 12%, transparent);
  color: var(--vsc-accent, var(--jade));
  font: 600 var(--form-help, 0.75rem) / 1.3 var(--sans);
  cursor: pointer;
}
.vsc-hub-quick-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 0.375rem;
}
.vsc-hub-tag {
  min-height: 1.5rem;
  padding: 0 0.5rem;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: var(--radius-control, 0.25rem);
  background: transparent;
  color: var(--vsc-fg-muted, var(--muted));
  font: 500 var(--form-help, 0.75rem) / 1.3 var(--sans);
  cursor: pointer;
}
.vsc-hub-tag:hover,
.vsc-hub-tag.active {
  color: var(--vsc-accent, var(--jade));
  border-color: var(--vsc-accent, var(--jade));
  background: color-mix(in srgb, var(--jade) 10%, transparent);
}
.vsc-hub-filter-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.625rem;
}
.vsc-hub-scope-tabs {
  display: inline-flex;
  gap: 0.25rem;
}
.vsc-hub-scope-tab {
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
  min-height: var(--form-control-height, 2rem);
  padding: 0 0.625rem;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: var(--radius-control, 0.25rem);
  background: transparent;
  color: var(--vsc-fg-muted, var(--muted));
  font: 500 var(--form-help, 0.75rem) / 1.3 var(--sans);
  cursor: pointer;
}
.vsc-hub-scope-tab.active {
  color: var(--vsc-fg, var(--ink));
  font-weight: 600;
  border-color: var(--vsc-accent, var(--jade));
  background: color-mix(in srgb, var(--jade) 10%, transparent);
}
.vsc-hub-scope-tab em {
  font-style: normal;
  font-size: var(--form-help, 0.75rem);
  opacity: 0.85;
}
.vsc-hub-subfilters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}
.vsc-hub-count {
  font: 400 var(--form-help, 0.75rem) / 1.4 var(--sans);
  color: var(--vsc-fg-muted, var(--muted));
}
.vsc-hub-active-filters,
.vsc-hub-notice,
.vsc-hub-active-job,
.vsc-hub-error {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.625rem;
  margin: 0;
  padding: 0.5rem 0.625rem;
  border-radius: var(--radius-control, 0.25rem);
  border: 1px solid var(--vsc-border, var(--line));
  background: var(--vsc-bg-sidebar, var(--surface-raised));
  font: 400 var(--form-help, 0.75rem) / 1.5 var(--sans);
}
.vsc-hub-error {
  border-color: color-mix(in srgb, var(--color-danger) 45%, var(--vsc-border, var(--line)));
  color: var(--color-danger);
}
.vsc-hub-link-btn {
  border: 0;
  background: transparent;
  color: var(--vsc-accent, var(--jade));
  font: 500 var(--form-help, 0.75rem) / 1.3 var(--sans);
  cursor: pointer;
}
.vsc-hub-empty {
  padding: 1.5rem 1rem;
  text-align: center;
  border: 1px dashed var(--vsc-border, var(--line));
  border-radius: var(--radius-panel, 0.375rem);
  color: var(--vsc-fg-muted, var(--muted));
  font: 400 var(--form-help, 0.75rem) / 1.5 var(--sans);
}
.vsc-hub-empty b {
  font: 600 var(--form-text, 0.8125rem) / 1.4 var(--sans);
  color: var(--vsc-fg, var(--ink));
}
.vsc-hub-empty-actions {
  margin-top: 0.625rem;
  display: inline-flex;
  gap: 0.5rem;
}
.vsc-model-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(18rem, 1fr));
  gap: 0.625rem;
}
</style>
