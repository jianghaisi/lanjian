<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { categoryLabel, pluginCategories, type MarketQuery, type MarketRelease } from '@lanjian/writing-plugin-contracts'
import ArchiveAction from '../../../ui/ArchiveAction.vue'
import UiToggleGroup from '../../../ui/UiToggleGroup.vue'
import { pluginError } from '../plugin-error'
import { capabilityLabels, effectLabels, stageLabels } from '../plugin-labels'
import type { BundledPlugin } from '../../../../contracts/writing-plugins/bundled'
import type { MarketStatus } from '../../../../contracts/writing-plugins/marketplace'
import type { PluginInstallPreview, PluginManagementView, WritingPluginsApi } from '../../../../contracts/writing-plugins/management-contracts'

// 只声明本组件用到的 API 成员：完整 WritingPluginsApi 是四个接口的交叉类型，
// 叠加 PluginManifest 里递归的 ToolSchema 会让 vue-tsc 的类型实例化过深（TS2589）。
type MarketApi = Pick<WritingPluginsApi, 'bundledPlugins' | 'deriveBundledPlugin' | 'previewBundledPlugin' | 'marketCatalog' | 'marketLogin' | 'marketLogout' | 'marketStatus' | 'marketVersions' | 'previewDownload' | 'refreshPublication' | 'retryPublication' | 'withdrawPublication'>
const props = defineProps<{ api: MarketApi; installed: PluginManagementView | null; active?: boolean; local?: boolean }>()
const emit = defineEmits<{ preview: [preview: PluginInstallPreview]; create: []; library: []; derived: [id: string]; manage: [id: string, digest: string] }>()
type CatalogEntry = MarketRelease | BundledPlugin
const isBundled = (entry: CatalogEntry): entry is BundledPlugin => 'origin' in entry
const entryKey = (entry: CatalogEntry) => isBundled(entry) ? entry.manifest.id : entry.operationId
const sourceLabel = (entry: CatalogEntry) => isBundled(entry) ? '官方 · 随应用提供' : entry.distribution === 'official' ? '官方' : '社区'
const detailTitleId = props.local ? 'bundled-detail-title' : 'market-detail-title'

const capabilityLabel = (cap: string) => capabilityLabels[cap] || cap

const stageLabel = (stage: string) => stageLabels[stage] || stage
const status = ref<MarketStatus | null>(null), page = shallowRef<{ releases: CatalogEntry[]; nextOffset: number | null } | null>(null)
const selected = shallowRef<CatalogEntry | null>(null), versions = shallowRef<CatalogEntry[]>([])
// 上游来源在发布载荷里存在，但 MarketRelease 类型还没声明它；用运行时判断收窄。
const selectedUpstream = computed(() => {
  const entry = selected.value
  if (!entry || !('upstream' in entry)) return null
  return (entry as { upstream?: { pluginId: string; version: string } | null }).upstream ?? null
})
const busy = ref(false), error = ref(''), notice = ref(''), composing = ref(false), recordsOpen = ref(false)
const query = ref(''), categories = ref<string[]>([])
const source = ref<MarketQuery['source']>('all'), applied = ref<MarketQuery | null>(null)
const versionOffset = ref(0), nextVersions = ref<number | null>(null)
const detailHeading = ref<HTMLElement | null>(null), catalog = ref<HTMLElement | null>(null)
const detailDialog = ref<HTMLDialogElement | null>(null)
const closingDetail = ref(false)
let alive = true, timer: ReturnType<typeof setTimeout> | undefined, detailOperation = '', detailEpoch = 0
const labels = { uploading: '待上传', validating: '自动校验中', published: '已公开', 'validation-failed': '校验失败', withdrawn: '已下架' }
const sources = [{ value: 'all', label: '全部来源' }, { value: 'official', label: '官方' }, { value: 'community', label: '社区' }] as const
const sourceItems = computed(() => sources.map(item => ({ ...item, disabled: busy.value || composing.value })))
const categoryName = (id: string) => pluginCategories.find(category => category.categoryId === id)?.name ?? categoryLabel(id)
const categoryOrder = new Map(pluginCategories.map((category, index) => [category.categoryId, index]))
const sortByCategory = (entries: CatalogEntry[]) => [...entries].sort((a, b) => {
  const order = (entry: CatalogEntry) => Math.min(...(entry.manifest.categoryIds ?? []).map(id => categoryOrder.get(id) ?? pluginCategories.length), pluginCategories.length)
  return order(a) - order(b) || a.manifest.name.localeCompare(b.manifest.name, 'zh-CN')
})
const categoryPressed = (id: string) => categories.value.includes(id)
const loadMoreAvailable = computed(() => !!page.value && page.value.nextOffset !== null && !unapplied.value)
let requestedOffset: number | null = null
function toggleCategory(id: string) { void chooseCategory(id) }
function catalogScroll() {
  const element = catalog.value
  if (!element || busy.value || !loadMoreAvailable.value || requestedOffset !== null) return
  if (element.scrollTop + element.clientHeight >= element.scrollHeight - element.clientHeight * 0.4) {
    const nextOffset = page.value!.nextOffset
    if (nextOffset === null) return
    requestedOffset = nextOffset
    void search(nextOffset)
  }
}
const changes = computed(() => {
  const release = selected.value, plugin = props.installed?.plugins.find(p => p.id === release?.manifest.id)
  if (!release || !plugin) return ''
  const current = plugin.versions.find(v => v.digest === plugin.current)!
  return plugin.versions.some(v => v.digest === release.digest) ? '此版本已经安装，可在“已安装”中管理。' : `本机当前为 ${current.manifest.version}。安装此版本后，可在“已安装”中核对权限并切换。`
})
const isMyRelease = (entry: CatalogEntry) => !isBundled(entry) && status.value?.auth.state === 'signed-in' && entry.publisherId === status.value.auth.publisherId
const isInstalled = (release: CatalogEntry) => props.installed?.plugins.some(p => p.id === release.manifest.id && p.versions.some(v => v.digest === release.digest))
const filters = (offset = 0): MarketQuery => ({ query: query.value.trim(), categories: [...new Set(categories.value)], tags: [], source: source.value, offset, limit: 10 })
const unapplied = computed(() => applied.value && JSON.stringify(filters(applied.value.offset)) !== JSON.stringify(applied.value))
async function act(operation: () => Promise<void>, current = () => alive): Promise<void> {
  if (busy.value) return
  busy.value = true; error.value = ''; notice.value = ''
  try { await operation() } catch (cause) { if (current()) error.value = pluginError(cause, '插件操作失败，请重试。') }
  finally { if (alive) busy.value = false }
}
async function refreshStatus(): Promise<void> {
  if (props.local) return
  const result = await props.api.marketStatus()
  if (!alive) return
  status.value = result; scheduleAuthPoll()
}
function scheduleAuthPoll() {
  clearTimeout(timer)
  if (status.value?.auth.state === 'waiting' && props.active !== false) timer = setTimeout(() => { if (busy.value) scheduleAuthPoll(); else void act(refreshStatus) }, 1500)
}
async function retry(): Promise<void> {
  if (props.local) await search()
  else if (!status.value) await act(async () => { await refreshStatus(); if (status.value?.available) await loadCatalog() })
  else if (selected.value) await detail(selected.value, versionOffset.value)
  else await search()
}
async function loadCatalog(offset = 0): Promise<void> {
  if (!offset && catalog.value) catalog.value.scrollTop = 0
  const request = filters(offset)
  let result: { releases: CatalogEntry[]; nextOffset: number | null }
  try {
    if (props.local) {
      const entries = (await props.api.bundledPlugins()).filter(p => {
        const m = p.manifest
        return `${m.name} ${m.description} ${(m.tags ?? []).join(' ')}`.toLocaleLowerCase().includes(request.query.toLocaleLowerCase()) && request.categories.every(c => m.categoryIds?.includes(c)) && request.tags.every(t => m.tags?.includes(t))
      })
      result = { releases: entries.slice(offset, offset + request.limit), nextOffset: offset + request.limit < entries.length ? offset + request.limit : null }
    } else result = await props.api.marketCatalog(request)
    if (!alive) return
    const releases = offset && applied.value && JSON.stringify(filters(applied.value.offset)) === JSON.stringify(applied.value)
      ? [...(page.value?.releases ?? []), ...result.releases]
      : result.releases
    page.value = { releases: sortByCategory(releases), nextOffset: result.nextOffset }
    applied.value = request
  } finally {
    if (requestedOffset === offset) requestedOffset = null
  }
}
async function search(offset = 0): Promise<void> {
  if (composing.value) return
  await act(() => loadCatalog(offset))
  await nextTick()
  catalogScroll()
}
async function chooseCategory(id: string) {
  if (busy.value || composing.value) return
  categories.value = categories.value.includes(id) ? categories.value.filter(c => c !== id) : [...categories.value, id]
  await search()
}
async function clearFilters() {
  if (busy.value || composing.value) return
  query.value = ''; categories.value = []; source.value = 'all'; await search()
}
async function detail(release: CatalogEntry, offset = 0, trigger?: EventTarget | null): Promise<void> {
  if (busy.value) return
  const epoch = ++detailEpoch, current = () => alive && epoch === detailEpoch
  if (trigger instanceof HTMLElement) {
    detailOperation = entryKey(release); selected.value = release; versions.value = []; versionOffset.value = 0; nextVersions.value = null
  }
  await act(async () => {
    if (isBundled(release)) { const bundled: CatalogEntry = release; versions.value = [bundled]; selected.value = bundled; return }
    const market = release as MarketRelease
    const result = await props.api.marketVersions(market.manifest.id, { query: '', categories: [], tags: [], source: 'all', offset, limit: 10 })
    if (!current()) return
    const found = result.releases.find(v => v.operationId === market.operationId) ?? result.releases[0]
    if (!found) { error.value = '该插件暂无可下载的公开版本，请刷新列表。'; return }
    selected.value = found; versions.value = result.releases; versionOffset.value = offset; nextVersions.value = result.nextOffset
  }, current)
}
async function back() {
  if (closingDetail.value) return
  const epoch = ++detailEpoch
  if (detailDialog.value?.open) {
    closingDetail.value = true
    await nextTick()
    await Promise.allSettled(detailDialog.value.getAnimations({ subtree: true }).map(animation => animation.finished))
    if (!alive || epoch !== detailEpoch) return
    detailDialog.value.close()
  }
  closingDetail.value = false; selected.value = null; recordsOpen.value = false; error.value = ''
  await nextTick()
  const trigger = Array.from(catalog.value?.querySelectorAll<HTMLElement>('[data-release-id]') ?? []).find(el => el.dataset.releaseId === detailOperation)
  ;(trigger && !trigger.matches(':disabled') ? trigger : catalog.value)?.focus({ preventScroll: true })
}
async function download() {
  if (closingDetail.value) return
  const release = selected.value, epoch = detailEpoch, current = () => alive && epoch === detailEpoch
  // Snapshot before contextBridge: Vue proxies are rejected on entry.
  if (release && versions.value.length) await act(async () => {
    const preview = isBundled(release) ? await props.api.previewBundledPlugin({ pluginId: release.manifest.id, digest: release.digest }) : await props.api.previewDownload(JSON.parse(JSON.stringify(release)))
    if (current()) { detailDialog.value?.close(); emit('preview', preview) }
  }, current)
}
async function copyPersonal() {
  const release = selected.value, epoch = detailEpoch
  if (!release || !isBundled(release) || closingDetail.value) return
  await act(async () => {
    const draft = await props.api.deriveBundledPlugin({ pluginId: release.manifest.id, digest: release.digest })
    if (alive && epoch === detailEpoch && props.active !== false) { detailDialog.value?.close(); selected.value = null; emit('derived', draft.id) }
  })
}
function manageInstalled() {
  const release = selected.value
  if (!release || busy.value || closingDetail.value || !isInstalled(release)) return
  ++detailEpoch; detailDialog.value?.close(); selected.value = null
  emit('manage', release.manifest.id, release.digest)
}
async function login() { await act(async () => { await props.api.marketLogin(); await refreshStatus(); if (alive) notice.value = '请在系统浏览器完成登录，再返回这里。' }) }
async function operation(id: string, kind: 'refresh' | 'retry' | 'withdraw') {
  await act(async () => {
    const result = await (kind === 'refresh' ? props.api.refreshPublication(id) : kind === 'retry' ? props.api.retryPublication(id) : props.api.withdrawPublication(id))
    await refreshStatus()
    if (alive) { notice.value = `版本${labels[result.state]}。`; if (kind === 'withdraw') { page.value = null; selected.value = null; await loadCatalog() } }
  })
}
onMounted(() => { void act(async () => { await refreshStatus(); if (alive && (props.local || status.value?.available)) await loadCatalog() }) })
watch(() => props.active, active => { if (active) void act(refreshStatus); else { ++detailEpoch; clearTimeout(timer) } })
// Keep the catalog mounted. Native dialog supplies focus containment and an inert
// background; explicitly leave the top layer while the install preview is shown.
watch([selected, () => props.active], async () => {
  await nextTick()
  if (!alive) return
  if (selected.value && props.active !== false) {
    if (!detailDialog.value?.open) { detailDialog.value?.showModal(); detailHeading.value?.focus({ preventScroll: true }) }
  } else {
    if (closingDetail.value) selected.value = null
    detailDialog.value?.close(); closingDetail.value = false
  }
})
onBeforeUnmount(() => { alive = false; ++detailEpoch; clearTimeout(timer); detailDialog.value?.close() })
</script>

<template>
  <section class="plugin-market" :data-testid="local ? 'plugin-library' : 'plugin-market'" :aria-busy="busy" @compositionstart="composing = true" @compositionend="composing = false">
    <header v-if="!local && status?.available" class="market-heading">
      <div v-if="!local && status?.available" class="account-actions" aria-label="市场账户操作">
        <button v-if="status.auth.state === 'signed-in'" type="button" class="text-button" :disabled="busy" :aria-pressed="recordsOpen" @click="recordsOpen = !recordsOpen; selected = null; act(refreshStatus)"><span>我的发布</span><small v-if="status.pending.length">{{ status.pending.length }} 项待处理</small></button>
        <button v-if="status.auth.state === 'signed-in'" type="button" class="text-button muted" :disabled="busy" @click="act(async () => { await api.marketLogout(); recordsOpen = false; await refreshStatus() })">退出账号</button>
        <button v-else type="button" class="text-button" :disabled="busy || status.auth.state === 'waiting'" @click="login">{{ status.auth.state === 'waiting' ? '等待浏览器登录…' : '登录以发布' }}</button>
        <ArchiveAction compact :disabled="busy" @click="emit('create')">创建插件</ArchiveAction>
      </div>
    </header>
    <p v-if="error && !selected" role="alert" class="message error">{{ error }}<span v-if="page"> 已保留当前查询结果。</span><button class="text-button" type="button" :disabled="busy" @click="retry">重试</button></p>
    <p v-if="status?.auth.state === 'failed'" role="alert" class="message">登录未完成或已过期，可以重新打开系统浏览器登录。</p>
    <p v-if="notice" role="status" class="message">{{ notice }}</p>
    <p v-if="!local && !status && !error" role="status" class="muted">正在读取市场状态…</p>
    <div v-if="!local && status && !status.available" class="market-empty disconnected">
      <p class="market-kicker">创作始终可以继续</p><h4>公共市场尚未连接</h4>
      <p>公共市场用于在线分享与下载；本地插件库、我的创作和已安装插件不受影响。</p>
      <div class="actions"><ArchiveAction variant="primary" @click="emit('library')">浏览本地插件库</ArchiveAction><ArchiveAction @click="emit('create')">创建我的插件</ArchiveAction><ArchiveAction :disabled="busy" @click="act(async () => { await refreshStatus(); if (status?.available) await loadCatalog() })">重新检查</ArchiveAction></div>
    </div>
    <template v-if="local || status?.available">
      <section v-if="recordsOpen && status" class="publications">
        <button type="button" class="text-button back-button" @click="back">返回市场</button>
        <div class="section-heading"><h4>我的发布</h4><button type="button" class="text-button" :disabled="busy" @click="act(refreshStatus)">刷新状态</button></div>
        <p class="muted">在“我的创作”中编辑插件，核对发布预览后提交。自动校验通过即可公开。</p>
        <p v-if="!status.pending.length && !status.publications.length" class="market-empty">还没有发布记录。先把你的写作方法做成一个插件。</p>
        <article v-for="pending in status.pending" :key="pending.operationId" class="publication-row"><div><strong>{{ pending.name }}</strong><small>{{ pending.version }} · 结果待确认</small></div><div class="actions"><ArchiveAction compact :disabled="busy" @click="operation(pending.operationId, 'refresh')">查询状态</ArchiveAction><ArchiveAction compact :disabled="busy" @click="operation(pending.operationId, 'retry')">查询后继续上传</ArchiveAction></div></article>
        <article v-for="release in status.publications" :key="entryKey(release)" class="publication-row"><div><strong>{{ release.manifest.name }}</strong><small>{{ release.manifest.version }} · {{ labels[release.state] }}</small><p v-if="release.failure" class="muted">包校验失败或上传中断，请修改后使用新版本号。</p></div><div class="actions"><ArchiveAction compact :disabled="busy" @click="operation(release.operationId, 'refresh')">查询状态</ArchiveAction><ArchiveAction v-if="release.state === 'published'" compact :disabled="busy" @click="operation(release.operationId, 'withdraw')">下架此版本</ArchiveAction></div></article>
      </section>
      <div v-else class="market-browser">
        <div class="market-browser-grid">
          <aside class="market-sidebar" aria-label="插件分类">
            <button type="button" class="market-sidebar-item" :class="{ selected: !categories.length }" :aria-pressed="!categories.length" :disabled="busy || composing" @click="categories = []; search()"><span>全部插件</span></button>
            <div class="market-sidebar-rule" aria-hidden="true"></div>
            <button v-for="category in pluginCategories" :key="category.categoryId" type="button" class="market-sidebar-item" :class="{ selected: categoryPressed(category.categoryId) }" :aria-pressed="categoryPressed(category.categoryId)" :disabled="busy || composing" @click="toggleCategory(category.categoryId)"><span>{{ categoryName(category.categoryId) }}</span></button>
          </aside>
          <div class="market-browser-main">
            <div class="market-controls">
              <form class="market-search" @submit.prevent="search()"><div class="search-input"><input v-model="query" :disabled="busy" maxlength="200" :aria-label="local ? '本地插件关键词' : '市场关键词'" placeholder="搜索插件、题材或写作方法" /></div><ArchiveAction type="submit" variant="primary" :disabled="busy || composing">查找插件</ArchiveAction><ArchiveAction variant="secondary" :disabled="busy || composing" @click="clearFilters">清空筛选</ArchiveAction></form>
              <div v-if="!local" class="market-filters"><div class="filter-row"><span class="filter-label">来源</span><UiToggleGroup v-model="source" label="插件来源" :items="sourceItems" @update:model-value="search()" /></div></div>
            </div>
            <div ref="catalog" class="catalog" tabindex="-1" :aria-label="local ? '本地插件列表' : '市场插件列表'" data-testid="market-catalog" @scroll.passive="catalogScroll">
          <button v-for="release in page?.releases ?? []" :key="entryKey(release)" type="button" :disabled="busy" class="catalog-item" aria-haspopup="dialog" :data-release-id="entryKey(release)" @click="detail(release, 0, $event.currentTarget)">
            <span class="book-cover" :data-category="release.manifest.categoryIds?.[0] ?? 'tools'">
              <span class="book-cover-top"><span class="source-label">{{ sourceLabel(release) }}<span v-if="isMyRelease(release)"> · 我发布的</span></span><small>{{ isInstalled(release) ? '已安装' : `v${release.manifest.version}` }}</small></span>
              <span class="book-cover-title"><strong :title="release.manifest.name">{{ release.manifest.name }}</strong></span>
            </span>
            <span class="book-info"><span class="card-description">{{ release.manifest.description }}</span><span class="card-meta"><span>{{ release.manifest.tools.length }} 个工具 · {{ release.manifest.contributions?.length ?? 0 }} 项写作贡献</span><span class="knowledge-open-plugin">查看详情 <span aria-hidden="true">↗</span></span></span></span>
          </button>
        </div>
            <div v-if="page && !page.releases.length && !busy" class="market-empty"><h4>没有找到匹配的插件</h4><p>换一个关键词，或减少筛选条件再试试。</p><button type="button" class="text-button" @click="clearFilters">清空筛选</button></div>
            <p v-if="busy && loadMoreAvailable" class="catalog-loading" role="status">正在加载更多插件…</p>
          </div>
        </div>
      </div>
      <dialog ref="detailDialog" class="detail" :class="{ 'detail-closing': closingDetail }" :data-testid="local ? 'bundled-detail' : 'market-detail'" :aria-labelledby="detailTitleId" :aria-busy="busy" @cancel.prevent="back" @keydown.esc.stop>
        <template v-if="selected">
        <header class="detail-header"><div class="detail-title"><div><p class="market-kicker">写作插件 · {{ sourceLabel(selected) }}<span v-if="isMyRelease(selected)"> · 我发布的</span></p><h3 :id="detailTitleId" ref="detailHeading" tabindex="-1">{{ selected.manifest.name }}</h3><div class="chips"><span v-for="id in selected.manifest.categoryIds" :key="id">{{ categoryLabel(id) }}</span><span v-for="tag in selected.manifest.tags" :key="tag">#{{ tag }}</span></div></div></div><button type="button" class="detail-close" aria-label="关闭插件详情" @click="back">关闭</button></header>
        <div class="detail-scroll">
          <p v-if="error" role="alert" class="message error">{{ error }}<button class="text-button" type="button" :disabled="busy" @click="retry">重试</button></p>
          <p v-if="busy" role="status" class="muted">正在读取插件内容…</p>
        <div class="detail-layout">
          <div class="detail-content">
            <p class="description">{{ selected.manifest.description }}</p>
            <section class="detail-section"><h4>写作指导与工具</h4><ul class="impact-list"><li v-for="tool in selected.manifest.tools" :key="tool.id"><span>{{ tool.description }}</span><small>{{ effectLabels[tool.effect] || tool.effect }}</small></li><li v-for="contribution in selected.manifest.contributions ?? []" :key="contribution.id"><span>{{ contribution.name }}</span><small>{{ contribution.stages.map(stageLabel).join(' · ') }}</small><details v-if="contribution.kind === 'context-fragment'" class="guidance-preview"><summary>查看完整写作指导</summary><p>{{ contribution.text }}</p></details><p v-if="contribution.requires?.length" class="muted">需要搭配：<span v-for="dep in contribution.requires" :key="`${dep.pluginId}.${dep.contributionId}`">{{ dep.pluginId }} / {{ dep.contributionId }} </span></p><p v-if="contribution.exclusiveGroup" class="muted">与同组贡献互斥：{{ contribution.exclusiveGroup }}</p></li></ul><p v-if="!selected.manifest.tools.length && !selected.manifest.contributions?.length" class="muted">此版本尚未声明写作工具或贡献。</p></section>
            <section class="detail-section"><h4>需要你允许的能力</h4><ul class="permission-list"><li v-for="cap in selected.manifest.capabilities" :key="cap">{{ capabilityLabel(cap) }}</li></ul><p v-if="!selected.manifest.capabilities.length" class="muted">无需额外权限。</p></section>
            <details class="technical-details"><summary>版本与来源信息</summary><p v-if="selectedUpstream">派生自 {{ selectedUpstream.pluginId }} · {{ selectedUpstream.version }}</p><p>插件标识：{{ selected.manifest.id }}</p><p>版本摘要</p><code>{{ selected.digest }}</code></details>
          </div>
          <aside class="install-card" aria-label="下载此版本">
            <h4>安装到岚笺</h4><label>{{ local ? '随应用版本' : '公开版本' }}<select :value="entryKey(selected)" :disabled="busy" @change="selected = versions.find(v => entryKey(v) === ($event.target as HTMLSelectElement).value) ?? selected"><option v-for="version in versions" :key="entryKey(version)" :value="entryKey(version)">{{ version.manifest.version }}</option></select></label>
            <div v-if="versionOffset || nextVersions !== null" class="actions"><button v-if="versionOffset" type="button" class="text-button" :disabled="busy" @click="detail(selected)">最新版本</button><button v-if="nextVersions !== null" type="button" class="text-button" :disabled="busy" @click="detail(selected, nextVersions!)">更早版本</button></div>
            <p v-if="changes" class="muted">{{ changes }}</p><ArchiveAction v-if="isInstalled(selected)" variant="primary" :disabled="busy" @click="manageInstalled">管理已安装</ArchiveAction><ArchiveAction v-else variant="primary" :disabled="busy || !versions.length" @click="download">{{ local ? '预览并安装' : '下载并预览安装' }}</ArchiveAction><ArchiveAction v-if="local" :disabled="busy" @click="copyPersonal">复制后修改</ArchiveAction>
            <p class="muted">先核对安装内容，再选择权限与适用作品。</p><p class="validation-note">{{ local ? '官方随应用提供 · 本地安装' : '包格式自动校验通过' }}<br /><span>{{ local ? '写作指导插件需在“这本书的写作组合”中选用；修改请创建个人副本。' : '未经人工审核；写作效果请试用判断。' }}</span></p>
          </aside>
        </div>
        </div>
        </template>
      </dialog>
    </template>
  </section>
</template>

<style scoped>
.guidance-preview{margin-top:10px;font-size:13px}.guidance-preview summary{cursor:pointer;color:var(--jade)}.guidance-preview p{margin-top:10px;white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.8;border-left:2px solid var(--line);padding-left:12px}
.plugin-market{display:grid;grid-template-columns:minmax(0,1fr);gap:18px;min-width:0;font:400 14px/1.65 var(--sans);color:var(--ink);container-type:inline-size}
h3,h4,p{margin:0}h3{font:600 24px/1.45 var(--serif);letter-spacing:.025em}h4{font:600 17px/1.5 var(--serif)}button,input,select{font:inherit}button{cursor:pointer}button:disabled{cursor:default;opacity:.5}:focus-visible{outline:2px solid var(--jade);outline-offset:3px}.market-heading-copy{display:flex;align-items:flex-start;gap:14px;min-width:0}.market-heading-copy>div{display:grid;gap:5px;min-width:0}.market-heading-mark{display:grid;place-items:center;flex:none;width:42px;height:42px;border:1px solid color-mix(in srgb,var(--jade) 24%,var(--line));border-radius:12px;color:var(--jade);background:var(--surface-raised);box-shadow:0 3px 0 color-mix(in srgb,var(--jade) 12%,transparent)}.market-kicker{font-size:11px;letter-spacing:.12em;color:var(--jade)}.muted{color:var(--ink-muted);font-size:12px;line-height:1.7}.account-actions,.actions{display:flex;align-items:center;gap:12px;flex-wrap:wrap}.account-actions .text-button{display:grid;gap:1px}.account-actions .text-button small{font-size:10px;color:var(--muted)}.text-button{border:0;padding:2px 0;background:none;color:var(--jade);font-size:12px;text-align:left}.text-button:hover{text-decoration:underline;text-underline-offset:4px}.message{padding:12px 16px;background:var(--paper);border-left:2px solid var(--jade);border-radius:0 10px 10px 0;font-size:13px;overflow-wrap:anywhere}.message .text-button{margin-left:12px}.error{color:var(--danger,var(--color-danger));border-color:currentColor}
.market-browser{display:grid;gap:16px;min-width:0}.market-browser-grid{display:grid;grid-template-columns:184px minmax(0,1fr);gap:22px;align-items:start;min-width:0}.market-sidebar{position:sticky;top:8px;display:grid;gap:2px;min-width:0;padding:14px 8px 18px 0;align-content:start}.market-sidebar-heading{display:flex;align-items:center;justify-content:space-between;padding:4px 12px 12px;color:var(--muted);font-size:12px}.market-sidebar-heading small{font-size:10px}.market-sidebar-item{position:relative;display:flex;align-items:center;gap:12px;min-width:0;min-height:36px;padding:6px 12px;border:1px solid transparent;border-radius:8px;background:transparent;color:var(--ink);text-align:left;font-size:13px;transition:background 160ms,border-color 160ms,color 160ms,transform 180ms}.market-sidebar-item>svg{flex:none;color:var(--jade)}.market-sidebar-item>span{flex:1;min-width:0;overflow-wrap:anywhere}.market-sidebar-item>small{flex:none;color:var(--muted);font-size:10px}.market-sidebar-item:hover:not(:disabled){background:var(--surface);border-color:var(--line);transform:translateX(2px)}.market-sidebar-item.selected{background:var(--surface-raised);border-color:var(--line);box-shadow:0 3px 8px color-mix(in srgb,var(--color-ink) 5%,transparent);font-weight:600}.market-sidebar-item.selected::before{position:absolute;inset-block:10px;inset-inline-start:-1px;width:3px;border-radius:3px;background:var(--studio-coral,var(--jade));content:''}.market-sidebar-rule{height:1px;margin:10px 12px;background:var(--line)}.market-sidebar-note{padding:12px 12px 0;color:var(--muted);font-size:11px;line-height:1.6}.market-browser-main{display:grid;gap:16px;min-width:0;padding:24px 28px 28px;border:1px solid var(--line);border-radius:16px 16px 8px 8px;background:color-mix(in srgb,var(--surface-raised) 96%,transparent);box-shadow:0 2px 0 var(--surface-raised),0 3px 0 var(--line),0 12px 36px color-mix(in srgb,var(--color-ink) 6%,transparent)}.market-search{display:flex;align-items:stretch;gap:10px}.search-input{display:flex;align-items:center;gap:10px;flex:1;min-width:0;min-height:42px;border:1px solid var(--line);border-radius:24px;padding:0 14px;background:var(--surface-raised);color:var(--jade);transition:border-color .16s ease,box-shadow .16s ease}.search-input:hover{border-color:color-mix(in srgb,var(--jade) 45%,var(--line))}.search-input:focus-within{outline:none;border-color:var(--jade);box-shadow:0 0 0 3px color-mix(in srgb,var(--jade) 12%,transparent)}.search-input input{border:0;background:transparent;color:var(--ink);outline:none;min-width:0;width:100%;padding:8px 0;box-shadow:none;font:13px/1.6 var(--sans)}.market-filters{display:grid;gap:12px;padding:4px 0 16px;border-bottom:1px solid var(--line)}.filter-row{display:flex;align-items:center;gap:14px;flex-wrap:wrap}.filter-label{flex:0 0 42px;font-size:12px;color:var(--ink-muted)}.advanced-filters{font-size:12px;color:var(--jade)}summary{cursor:pointer;list-style-position:inside}.advanced-filters[open]>summary{margin-bottom:2px}.advanced-fields{display:flex;align-items:end;gap:12px;flex-wrap:wrap;padding-top:10px;color:var(--ink-muted)}.advanced-fields label{flex:1;min-width:150px}label{display:grid;gap:6px;font-size:12px}label input,select{width:100%;box-sizing:border-box;min-width:0;min-height:36px;padding:8px 10px;border:1px solid var(--line);border-radius:6px;background:var(--surface);color:var(--ink)}
.results-heading,.section-heading{display:flex;align-items:center;justify-content:space-between;gap:12px}.results-heading h4{font:600 18px/1.5 var(--serif)}.results-heading>div{min-width:0;overflow-wrap:anywhere}.catalog{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,220px),1fr));gap:22px 20px;min-width:0;align-content:start}.catalog-item{display:flex;flex-direction:column;align-self:stretch;min-width:0;min-height:218px;padding:0;overflow:hidden;text-align:left;border:1px solid var(--line);border-radius:6px 10px 10px 4px;background:var(--surface);color:var(--ink);overflow-wrap:anywhere;box-shadow:2px 3px 0 var(--surface-raised),3px 4px 0 var(--line),0 6px 12px color-mix(in srgb,var(--color-ink) 4%,transparent);transition:border-color 180ms,background-color 180ms,box-shadow 200ms,transform 220ms cubic-bezier(.2,.7,.2,1)}.catalog-item:hover:not(:disabled),.catalog-item:focus-visible:not(:disabled){border-color:var(--jade);background:var(--surface-raised);box-shadow:2px 4px 0 var(--surface-raised),3px 5px 0 var(--line),0 10px 20px color-mix(in srgb,var(--color-ink) 8%,transparent);transform:translateY(-3px)}.catalog-item:active:not(:disabled){transform:translateY(-1px)}.catalog-item:focus-visible{outline:2px solid var(--jade);outline-offset:4px}.book-cover{position:relative;isolation:isolate;display:grid;gap:12px;min-height:124px;padding:16px 16px 16px 22px;border-inline-start:5px solid var(--studio-mint,var(--jade));background:color-mix(in srgb,var(--jade) 8%,var(--surface-raised));color:var(--ink)}.book-cover::before{position:absolute;inset:0;z-index:-1;background:var(--studio-paper-material,linear-gradient(120deg,var(--surface-raised),var(--surface)));opacity:.25;content:'';pointer-events:none}.book-cover[data-category=genre],.book-cover[data-category=plot],.book-cover[data-category=characters]{border-inline-start-color:color-mix(in srgb,var(--studio-coral,var(--gold)) 58%,var(--surface-raised));background:color-mix(in srgb,var(--studio-coral,var(--gold)) 8%,var(--surface-raised))}.book-cover[data-category=research],.book-cover[data-category=review]{border-inline-start-color:color-mix(in srgb,var(--gold) 55%,var(--surface-raised));background:color-mix(in srgb,var(--gold) 8%,var(--surface-raised))}.book-cover-top{display:flex;align-items:center;justify-content:space-between;gap:8px;min-width:0}.source-label{min-width:0;color:var(--jade);font-size:10px;letter-spacing:.04em}.book-cover-top>small{flex:none;padding:2px 7px;border:1px solid color-mix(in srgb,var(--jade) 28%,var(--line));border-radius:999px;color:var(--jade);background:color-mix(in srgb,var(--surface-raised) 76%,transparent);font-size:10px}.book-cover-title{display:flex;align-items:center;gap:10px;min-width:0}.plugin-mark{display:flex;align-items:center;justify-content:center;flex:0 0 38px;width:38px;height:38px;border:1px solid color-mix(in srgb,var(--jade) 20%,var(--line));border-radius:8px;background:var(--surface-raised);color:var(--jade)}.book-cover-title strong{display:-webkit-box;min-width:0;overflow:hidden;font:600 18px/1.45 var(--serif);-webkit-box-orient:vertical;-webkit-line-clamp:2}.book-cover-categories{display:-webkit-box;overflow:hidden;color:var(--muted);font-size:10px;line-height:1.5;-webkit-box-orient:vertical;-webkit-line-clamp:1}.book-info{display:grid;flex:1;gap:8px;min-width:0;padding:10px 16px 12px 22px;border-top:1px solid var(--line);background:var(--surface-raised)}.card-description{display:-webkit-box;overflow:hidden;color:var(--ink-muted);font-size:12px;line-height:1.7;-webkit-box-orient:vertical;-webkit-line-clamp:2}.card-meta{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:auto;color:var(--muted);font-size:11px}.knowledge-open-plugin{display:flex;align-items:center;gap:6px;color:var(--jade);white-space:nowrap}.knowledge-open-plugin>span{display:grid;place-items:center;width:24px;height:24px;border:1px solid var(--line);border-radius:50%;background:var(--surface-raised);transition:transform 180ms,background 160ms,color 160ms}.catalog-item:hover .knowledge-open-plugin>span,.catalog-item:focus-visible .knowledge-open-plugin>span{transform:rotate(45deg);background:var(--studio-coral,var(--jade));border-color:var(--studio-coral,var(--jade));color:var(--ink)}.pagination{display:flex;align-items:center;justify-content:center;gap:14px;font-size:12px;color:var(--ink-muted)}.pagination>span{padding:4px 10px;border:1px solid var(--line);border-radius:999px;background:var(--surface-raised);font-variant-numeric:tabular-nums}.market-footnote{display:flex;align-items:center;gap:8px;padding-top:10px;font-size:11px;color:var(--ink-muted)}
.market-empty{display:grid;justify-items:center;gap:14px;text-align:center;padding:46px 24px;border:1px solid var(--line);border-radius:12px;background:var(--surface-raised);color:var(--ink-muted);font-size:13px}.market-empty h4{color:var(--ink);font-size:21px}.market-empty .actions{margin-top:8px}.empty-mark{color:var(--jade);padding:16px;border:1px solid var(--line);border-radius:12px;margin-bottom:4px;background:var(--surface-raised);box-shadow:0 4px 0 color-mix(in srgb,var(--studio-mint,var(--jade)) 25%,transparent)}.disconnected{max-width:880px;min-height:280px;justify-self:center;align-content:center;padding:40px 28px;border-radius:14px;background:var(--studio-paper-material,var(--surface-raised));box-shadow:var(--studio-shadow-soft,0 8px 24px color-mix(in srgb,var(--ink) 8%,transparent))}.disconnected .market-kicker{margin-top:2px}.disconnected h4{font-size:24px}.disconnected>p:not(.market-kicker){max-width:54ch;line-height:1.8}.detail{display:none;box-sizing:border-box;width:min(900px,calc(100vw - 48px));max-width:none;max-height:calc(100dvh - 64px);margin:auto;padding:0;border:1px solid var(--line-strong,var(--line));border-radius:12px;background:var(--surface);color:var(--ink);font:400 14px/1.6 var(--sans);box-shadow:0 24px 80px color-mix(in srgb, var(--color-ink) 25%, transparent);overflow:hidden}.detail[open]{display:flex;flex-direction:column}.detail::backdrop{background:color-mix(in srgb, var(--color-ink) 50%, transparent)}.detail-header{display:flex;align-items:flex-start;justify-content:space-between;gap:20px;padding:22px 26px;border-bottom:1px solid var(--line);flex-shrink:0}.detail-close{display:grid;place-items:center;flex:0 0 32px;width:32px;height:32px;border:1px solid var(--line);border-radius:9px;background:transparent;color:var(--ink-muted);transition:color .16s ease,border-color .16s ease,background-color .16s ease}.detail-close:hover{color:var(--jade);border-color:var(--jade);background:var(--surface-raised)}.detail-scroll{display:grid;gap:16px;min-height:0;overflow:auto;overscroll-behavior:contain;padding:22px 26px;scrollbar-gutter:stable}.back-button{display:flex;align-items:center;gap:6px;justify-self:start}.detail-title{display:flex;align-items:flex-start;gap:16px;min-width:0;max-height:35dvh;overflow:auto;padding:2px}.detail-title>.plugin-mark{width:48px;height:48px;flex-basis:48px;border-radius:12px}.detail-title>div{min-width:0;overflow-wrap:anywhere}.detail-title h3{margin:2px 0 8px}.chips{display:flex;flex-wrap:wrap;gap:6px}.chips>span{padding:3px 9px;border:1px solid var(--line);border-radius:999px;font-size:12px;color:var(--ink-muted);background:var(--surface-raised)}.detail-layout{display:grid;grid-template-columns:minmax(0,1fr) 252px;gap:26px;align-items:start}.detail-content{display:grid;gap:22px;min-width:0;overflow-wrap:anywhere}.description{font-size:14px;line-height:1.9}.detail-section{display:grid;gap:12px;padding-top:20px;border-top:1px solid var(--line)}.impact-list{list-style:none;display:grid;gap:14px;margin:0;padding:0;font-size:13px}.impact-list li{display:grid;gap:4px}.impact-list small{color:var(--jade);font-size:11px}.permission-list{margin:0;padding-left:18px;font-size:13px;line-height:1.9}.install-card{position:sticky;top:12px;display:grid;gap:14px;padding:20px;border:1px solid var(--line);border-top:3px solid var(--jade);border-radius:12px;background:var(--surface-raised);min-width:0;overflow-wrap:anywhere}.validation-note{border-top:1px solid var(--line);padding-top:14px;font-size:11px;color:var(--jade);line-height:1.9}.validation-note span{color:var(--ink-muted)}.technical-details{font-size:12px;color:var(--ink-muted);border-top:1px solid var(--line);padding-top:16px}.technical-details p{margin-top:12px}.technical-details code{display:block;margin-top:8px;padding:10px 12px;border:1px solid var(--line);border-radius:8px;background:var(--surface-raised)}code{font-size:11px;overflow-wrap:anywhere}.publications{display:grid;gap:12px;min-width:0}.publication-row{display:flex;align-items:center;justify-content:space-between;gap:14px;padding:16px 18px;border:1px solid var(--line);border-radius:12px;background:var(--surface);flex-wrap:wrap;overflow-wrap:anywhere}.publication-row>div:first-child{min-width:0}.publication-row strong{font:600 17px/1.5 var(--serif)}.publication-row small{display:block;color:var(--ink-muted);font-size:12px;margin-top:4px}
@container (max-width:900px){.market-browser-grid{grid-template-columns:160px minmax(0,1fr);gap:12px}.market-sidebar{padding-inline-end:6px}.market-browser-main{padding:14px}}
@container (max-width:700px){.market-heading{align-items:flex-start;gap:14px}.market-heading h3{font-size:22px}.account-actions{width:100%;justify-content:flex-end}.market-browser-grid{grid-template-columns:minmax(0,1fr);gap:10px}.market-sidebar{position:static;grid-template-columns:repeat(auto-fit,minmax(125px,1fr));gap:5px;padding:10px;border:1px solid var(--line);border-radius:10px;background:var(--surface)}.market-sidebar-heading{grid-column:1/-1;padding:0 4px 6px}.market-sidebar-rule,.market-sidebar-note{grid-column:1/-1}.market-sidebar-item{min-height:32px;padding:5px 7px;font-size:11px}.market-sidebar-item.selected::before{inset-inline-start:-1px}.catalog{grid-template-columns:repeat(auto-fill,minmax(min(100%,230px),1fr))}.detail-title h3{font-size:22px}}
@container (max-width:480px){.market-heading-copy{gap:10px}.market-heading-mark{width:36px;height:36px}.market-browser-main{padding:12px}.market-search{flex-wrap:wrap}.market-search>.search-input{flex-basis:100%}.catalog{grid-template-columns:minmax(0,1fr)}.filter-row{gap:8px}.detail-title h3{font-size:20px}}
@media(max-width:760px){.detail{width:calc(100vw - 24px);max-height:calc(100dvh - 32px)}.detail-header{padding:18px;gap:12px}.detail-scroll{padding:18px}.detail-layout{grid-template-columns:minmax(0,1fr);gap:24px}.detail-title>.plugin-mark{display:none}.detail-title h3{font-size:21px}}
@media(max-height:540px){.market-heading-copy .muted{display:none}.market-browser{gap:10px}.market-browser-main{padding-block:10px}.catalog-item{min-height:170px}.book-cover{min-height:96px}}
@media(prefers-reduced-motion:reduce){.catalog-item,.market-sidebar-item,.knowledge-open-plugin>span{transition:none}.catalog-item:hover:not(:disabled){transform:none}.catalog-item:hover .knowledge-open-plugin>span{transform:none}}
.detail[open]{animation:plugin-detail-enter var(--duration-panel) ease-out both}
.detail[open]::backdrop{animation:plugin-backdrop-enter var(--duration-panel) ease-out both}
.detail[open].detail-closing{pointer-events:none;animation:plugin-detail-leave var(--duration-fast) ease-in both}
.detail[open].detail-closing::backdrop{animation:plugin-backdrop-leave var(--duration-fast) ease-in both}
@keyframes plugin-detail-enter{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
@keyframes plugin-detail-leave{from{opacity:1;transform:none}to{opacity:0;transform:translateY(6px)}}
@keyframes plugin-backdrop-enter{from{opacity:0}to{opacity:1}}
@keyframes plugin-backdrop-leave{from{opacity:1}to{opacity:0}}
.plugin-market { --market-accent:var(--jade); }
.market-heading-copy { gap:0; }
.market-heading-mark, .empty-mark { display:none; }
.market-heading { padding:0 0 8px; }
.market-heading h3 { font:600 18px/1.4 var(--sans);letter-spacing:0; }
.market-heading .market-kicker { display:none; }
.market-kicker { letter-spacing:0;color:var(--muted); }
.market-browser { min-height:0; }
.market-browser-grid { min-height:0; height:100%; grid-template-columns:164px minmax(0,1fr); gap:16px; }
.market-sidebar { position:static; padding:8px 0; }
.market-sidebar-item { min-height:32px; padding:5px 10px; border-radius:4px; color:var(--ink-muted); }
.market-sidebar-item > svg { display:none; }
.market-sidebar-item:hover:not(:disabled), .market-sidebar-item.selected { background:var(--surface-raised); border-color:var(--line); box-shadow:none; transform:none; color:var(--ink); }
.market-sidebar-item.selected::before { background:var(--jade); }
.market-sidebar-rule { margin:6px 10px; }
.market-sidebar-note { padding:8px 10px 0; }
.market-browser-main { min-height:0; height:100%; grid-template-rows:auto minmax(0,1fr) auto; gap:10px; padding:14px 16px 12px; border-radius:6px; background:var(--surface-raised); box-shadow:none; }
.market-controls { min-width:0; }
.market-search { gap:8px; }
.search-input { min-height:36px; border-radius:5px; padding-inline:10px; background:var(--surface); }
.search-input input { padding-block:6px; }
.market-filters { padding-block:4px 8px; }
.catalog { min-height:0; height:100%; overflow:auto; align-content:start; grid-template-columns:repeat(auto-fill,minmax(min(100%,220px),1fr)); grid-auto-rows:minmax(150px,auto); gap:10px; padding:1px 2px 12px 1px; scrollbar-gutter:stable; }
.catalog-item { min-height:150px; border-radius:5px; background:var(--surface); box-shadow:none; transition:border-color 140ms,background-color 140ms; }
.catalog-item:hover:not(:disabled), .catalog-item:focus-visible:not(:disabled) { border-color:var(--jade); background:var(--surface-raised); box-shadow:0 0 0 1px color-mix(in srgb,var(--jade) 18%,transparent); transform:none; }
.book-cover { min-height:80px; gap:7px; padding:10px 12px; border:0; background:var(--surface); }
.book-cover::before { display:none; }
.book-cover:is([data-category=genre],[data-category=plot],[data-category=characters],[data-category=research],[data-category=review]) { border:0; background:var(--surface); }
.book-cover-title { gap:0; }
.book-cover-title strong { font:600 15px/1.45 var(--sans); }
.book-cover-top > small { padding:1px 5px; border-radius:3px; }
.book-info { gap:5px; padding:8px 12px 9px; }
.card-description { line-height:1.5; }
.knowledge-open-plugin > span { width:auto; height:auto; border:0; border-radius:0; background:none; }
.catalog-item:hover .knowledge-open-plugin > span, .catalog-item:focus-visible .knowledge-open-plugin > span { transform:none; background:none; border-color:transparent; color:var(--jade); }
.detail-title > .plugin-mark { display:none; }
.detail-close { width:auto; min-width:44px; padding-inline:8px; border-radius:4px; font-size:12px; }
@container (max-width:700px) { .market-browser-grid { height:auto; grid-template-columns:minmax(0,1fr); }.market-browser-main { height:clamp(420px,70vh,720px); }.catalog { height:auto; }.plugin-navigation-title { font-size:14px; } }
</style>
