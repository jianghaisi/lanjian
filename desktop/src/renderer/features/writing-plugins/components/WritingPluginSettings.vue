<script setup lang="ts">
import { pluginError } from '../plugin-error'
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import ArchiveAction from '../../../ui/ArchiveAction.vue'
import WorkbenchIcon from '../../../ui/WorkbenchIcon.vue'
import { capabilityLabels as labels } from '../plugin-labels'
import PluginFilters from './PluginFilters.vue'
import BookPluginComposition from './BookPluginComposition.vue'
import PersonalPlugins from './PersonalPlugins.vue'
import PluginMarket from './PluginMarket.vue'
import MagpieDiscoverView from './MagpieDiscoverView.vue'
import MagpieInstallModal from './MagpieInstallModal.vue'
import { categoryLabel, inPluginView } from '../../../../contracts/writing-plugins/contributions'
import {
  derivePluginRoleBadges,
  type DiscoverCatalogView,
  type DiscoverPluginItem,
  type PluginRegistryFeedInput
} from '../../../../contracts/writing-plugins/discover-contracts'
import {
  supportedPluginCapabilities,
  type PluginInstallPreview,
  type PluginManagementView,
  type PluginVersionView,
  type WritingPluginsApi
} from '../../../../contracts/writing-plugins/management-contracts'

type PluginHubSection = 'discover' | 'installed' | 'stack' | 'personal' | 'market'
type LegacyInitialSection = 'discover' | 'library' | 'installed' | 'market' | 'personal' | 'stack'

const props = defineProps<{
  api: WritingPluginsApi
  bookScopeKey: string | null
  initialSection?: LegacyInitialSection
}>()

function normalizeSection(raw?: LegacyInitialSection): PluginHubSection {
  if (!raw || raw === 'library' || raw === 'market' || raw === 'discover') return 'discover'
  return raw
}

const view = ref<PluginManagementView | null>(null)
const discoverCatalog = ref<DiscoverCatalogView | null>(null)
const preview = ref<PluginInstallPreview | null>(null)
const installModalOpen = ref(false)
const installModalError = ref('')
const busy = ref(false)
const error = ref('')
const notice = ref('')
const section = ref<PluginHubSection>(normalizeSection(props.initialSection))
const personalDraftId = ref('')
const installedList = ref<HTMLElement | null>(null)
const personalVisited = ref(section.value === 'personal')
const marketVisited = ref(false)
const previewSource = ref('本地安装包，摘要已核验')

function navigate(next: PluginHubSection) {
  section.value = next
  preview.value = null
  notice.value = ''
  if (next === 'personal') personalVisited.value = true
  if (next === 'market') marketVisited.value = true
}

function openPersonalCopy(id: string) {
  personalDraftId.value = id
  navigate('personal')
  notice.value = '已创建个人副本，可以自由编辑；原插件保持不变。'
}

async function derivePersonalCopy(plugin: NonNullable<PluginManagementView['plugins']>[number]) {
  await act(async () => {
    const draft = await props.api.deriveDraft({ pluginId: plugin.id, digest: plugin.current })
    if (alive) openPersonalCopy(draft.id)
  })
}

const editing = ref<string | null>(null)
const chosenDigest = ref('')
const acceptedGrants = ref<string[]>([])
const removing = ref<string | null>(null)
let alive = true
onBeforeUnmount(() => {
  alive = false
})

const supported = (cap: string) =>
  supportedPluginCapabilities.includes(cap as (typeof supportedPluginCapabilities)[number])
const activePlugin = computed(() => view.value?.plugins.find(p => p.id === editing.value))
const selectedVersion = computed(() => activePlugin.value?.versions.find(v => v.digest === chosenDigest.value))
const currentVersion = (p: NonNullable<PluginManagementView['plugins']>[number]) =>
  p.versions.find(v => v.digest === p.current)!
const addedCapabilities = computed(() => {
  const plugin = activePlugin.value
  return plugin
    ? selectedVersion.value?.manifest.capabilities.filter(
        cap => !currentVersion(plugin).manifest.capabilities.includes(cap)
      ) ?? []
    : []
})

const source = ref<'all' | 'official' | 'community' | 'mine'>('all')
const category = ref('')
const query = ref('')
const categories = computed(() =>
  [...new Set(view.value?.plugins.flatMap(p => currentVersion(p).manifest.categoryIds ?? []) ?? [])].sort()
)
const filtered = computed(
  () =>
    view.value?.plugins.filter(p => {
      const m = currentVersion(p).manifest
      return (
        inPluginView(p.provenance, source.value) &&
        (!category.value || m.categoryIds?.includes(category.value)) &&
        `${m.name} ${m.description} ${(m.tags ?? []).join(' ')}`
          .toLocaleLowerCase()
          .includes(query.value.trim().toLocaleLowerCase())
      )
    }) ?? []
)

const availableTools = (v: PluginVersionView) =>
  v.manifest.tools.filter(t => t.capabilities.every(c => supported(c) && v.grants.includes(c))).length
const selectableTools = computed(
  () =>
    selectedVersion.value?.manifest.tools.filter(t =>
      t.capabilities.every(c => supported(c) && acceptedGrants.value.includes(c))
    ).length ?? 0
)
const selectableContributions = computed(
  () =>
    selectedVersion.value?.manifest.contributions?.filter(
      c =>
        c.kind === 'context-fragment' ||
        c.kind === 'creative-policy' ||
        c.kind === 'team-preset' ||
        (c.kind === 'tool-reference'
          ? selectedVersion.value?.manifest.tools.find(t => t.id === c.toolId)?.capabilities
          : c.tool.capabilities
        )?.every(cap => supported(cap) && acceptedGrants.value.includes(cap))
    ).length ?? 0
)

async function buildFallbackDiscoverCatalog(installedView: PluginManagementView | null): Promise<DiscoverCatalogView> {
  const bundled = typeof props.api.bundledPlugins === 'function' ? await props.api.bundledPlugins() : []
  const items: DiscoverPluginItem[] = bundled.map(b => {
    const inst = installedView?.plugins.find(p => p.id === b.manifest.id)
    const curVer = inst ? inst.versions.find(v => v.digest === inst.current)?.manifest.version ?? null : null
    return {
      key: `bundled:${b.manifest.id}:${b.digest}`,
      id: b.manifest.id,
      version: b.manifest.version,
      digest: b.digest,
      origin: 'official-bundled',
      sourceLabel: '官方内置',
      manifest: b.manifest,
      roleBadges: derivePluginRoleBadges(b.manifest),
      installed: Boolean(inst),
      installedCurrentVersion: curVer,
      enabled: Boolean(inst?.enabled),
      bookEnabled: Boolean(inst?.bookEnabled)
    }
  })
  return {
    items,
    feeds: [],
    marketConnected: false,
    updatedAt: new Date().toISOString()
  }
}

async function reload() {
  const withBook = Boolean(props.bookScopeKey)
  const [nextView, nextDiscover] = await Promise.all([
    props.api.list(withBook),
    typeof props.api.discoverCatalog === 'function'
      ? props.api.discoverCatalog(withBook)
      : Promise.resolve(null)
  ])
  if (!alive) return
  view.value = nextView
  discoverCatalog.value = nextDiscover ?? (await buildFallbackDiscoverCatalog(nextView))
}

async function act(operation: () => Promise<void>) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  notice.value = ''
  try {
    await operation()
  } catch (cause) {
    if (alive) error.value = pluginError(cause, '操作未完成，请刷新后重试。')
  } finally {
    if (alive) busy.value = false
  }
}

function edit(id: string, digest?: string) {
  const p = view.value?.plugins.find(p => p.id === id)
  if (!p || (digest && !p.versions.some(v => v.digest === digest))) {
    editing.value = null
    throw new Error('这个插件版本已不在本机，请刷新目录后重新安装。')
  }
  editing.value = id
  removing.value = null
  chooseVersion(digest ?? p.current)
}

async function revealInstalled(id: string, digest: string) {
  source.value = 'all'
  category.value = ''
  query.value = ''
  navigate('installed')
  edit(id, digest)
  await nextTick()
  if (!alive || section.value !== 'installed' || editing.value !== id) return
  const row = Array.from(installedList.value?.querySelectorAll<HTMLElement>('[data-plugin-id]') ?? []).find(
    el => el.dataset.pluginId === id
  )
  row?.focus({ preventScroll: true })
  row?.querySelector('.plugin-editor')?.scrollIntoView({ block: 'nearest' })
}

async function manageInstalled(id: string, digest: string) {
  await act(async () => {
    await reload()
    if (alive) await revealInstalled(id, digest)
  })
}

function chooseVersion(digest: string) {
  chosenDigest.value = digest
  acceptedGrants.value = [...(activePlugin.value?.versions.find(v => v.digest === digest)?.grants ?? [])].filter(
    supported
  )
}

async function choosePackage() {
  installModalError.value = ''
  await act(async () => {
    const token = await props.api.choosePackage()
    if (!token || !alive) return
    const result = await props.api.previewInstall(token)
    if (alive) {
      installModalOpen.value = false
      preview.value = result
      previewSource.value = '本地安装包 · SHA-256 已核验'
      editing.value = null
      removing.value = null
    }
  })
}

async function handleInstallFromUrl(payload: { url: string; expectedDigest?: string }) {
  if (typeof props.api.previewUrlInstall !== 'function') return
  installModalError.value = ''
  busy.value = true
  try {
    const result = await props.api.previewUrlInstall(payload)
    if (!alive) return
    installModalOpen.value = false
    preview.value = result
    previewSource.value = `HTTPS 远程包 (${new URL(payload.url).hostname}) · SHA-256 已校验`
    editing.value = null
    removing.value = null
  } catch (cause) {
    if (alive) installModalError.value = pluginError(cause, '下载或校验该链接失败，请检查 URL 与包格式。')
  } finally {
    if (alive) busy.value = false
  }
}

async function handleSaveFeeds(feeds: PluginRegistryFeedInput[]) {
  if (typeof props.api.saveRegistryFeeds !== 'function') return
  installModalError.value = ''
  busy.value = true
  try {
    await props.api.saveRegistryFeeds(feeds)
    await reload()
    if (alive) {
      installModalOpen.value = false
      notice.value = '远程插件注册表源已保存并完成同步。'
    }
  } catch (cause) {
    if (alive) installModalError.value = pluginError(cause, '保存插件注册表源失败。')
  } finally {
    if (alive) busy.value = false
  }
}

async function handleRefreshFeeds() {
  const refreshFn = props.api.refreshRegistryFeeds
  if (typeof refreshFn !== 'function') {
    await act(reload)
    return
  }
  await act(async () => {
    const refreshed = await refreshFn()
    if (alive) {
      discoverCatalog.value = refreshed
      notice.value = `发现市场已刷新（共 ${refreshed.items.length} 款可用插件）。`
    }
  })
}

async function handleInstallDiscoverItem(item: DiscoverPluginItem) {
  await act(async () => {
    if (item.origin === 'official-bundled') {
      const result = await props.api.previewBundledPlugin({ pluginId: item.id, digest: item.digest })
      if (alive) {
        preview.value = result
        previewSource.value = '官方随应用内置插件'
      }
      return
    }
    if (item.origin === 'remote-feed' && item.packageUrl && typeof props.api.previewUrlInstall === 'function') {
      const result = await props.api.previewUrlInstall({ url: item.packageUrl, expectedDigest: item.digest })
      if (alive) {
        preview.value = result
        previewSource.value = `${item.sourceLabel} · 注册表摘要已校验`
      }
      return
    }
    if (item.origin === 'public-market' && item.operationId) {
      const versions = await props.api.marketVersions(item.id, {
        query: '',
        categories: [],
        tags: [],
        source: 'all',
        offset: 0,
        limit: 10
      })
      const matched = versions.releases.find(r => r.operationId === item.operationId) ?? versions.releases[0]
      if (!matched) throw new Error('未能找到可下载的市场版本。')
      const result = await props.api.previewDownload(JSON.parse(JSON.stringify(matched)))
      if (alive) {
        preview.value = result
        previewSource.value = '在线公共市场 · 下载摘要已校验'
      }
    }
  })
}

async function handleDeriveDiscoverItem(item: DiscoverPluginItem) {
  if (item.origin !== 'official-bundled') return
  await act(async () => {
    const draft = await props.api.deriveBundledPlugin({ pluginId: item.id, digest: item.digest })
    if (alive) openPersonalCopy(draft.id)
  })
}

function handleManageDiscoverItem(item: DiscoverPluginItem) {
  const inst = view.value?.plugins.find(p => p.id === item.id)
  if (!inst) return
  void manageInstalled(inst.id, inst.current)
}

async function install() {
  const plan = preview.value!
  await act(async () => {
    await props.api.install(plan.planId)
    if (!alive) return
    await reload()
    if (!alive) return
    await revealInstalled(plan.manifest.id, plan.digest)
    if (!alive) return
    notice.value =
      chosenDigest.value !== activePlugin.value?.current
        ? '此版本已安装，尚未切换。请核对下方版本与权限。'
        : activePlugin.value?.enabled
          ? '此版本已安装，可核对现有权限。'
          : '已安装。确认下方权限后即可启用插件。'
  })
}

async function saveAuthorization() {
  const p = activePlugin.value!
  const revision = view.value!.revision
  const digest = chosenDigest.value
  const grants = [...acceptedGrants.value]
  await act(async () => {
    if (digest !== p.current) await props.api.selectVersion({ id: p.id, revision, digest, grants })
    else await props.api.setEnabled({ id: p.id, revision, enabled: true, grants })
    if (!alive) return
    editing.value = null
    await reload()
    notice.value =
      digest !== p.current
        ? p.enabled
          ? '应用版本已切换。已固定版本的组合和进行中的任务保持原版本。'
          : '版本已切换，插件仍未启用。请在“版本与权限”中确认权限后启用。'
        : '插件已启用，可在“作品编排”中配置本书写作组合。'
  })
}

async function quickToggleGlobal(plugin: NonNullable<PluginManagementView['plugins']>[number]) {
  if (plugin.enabled) {
    await disable(plugin.id)
    return
  }
  const ver = currentVersion(plugin)
  const autoGrants = ver.manifest.capabilities.filter(supported)
  if (autoGrants.length > 0 && ver.grants.length === 0) {
    // Open permission review drawer on first grant so user explicitly approves capabilities
    edit(plugin.id)
    acceptedGrants.value = autoGrants
    return
  }
  const revision = view.value!.revision
  await act(async () => {
    await props.api.setEnabled({ id: plugin.id, revision, enabled: true, grants: ver.grants.length ? ver.grants : autoGrants })
    if (!alive) return
    await reload()
    notice.value = `已启用「${ver.manifest.name}」。`
  })
}

async function disable(id: string) {
  const revision = view.value!.revision
  await act(async () => {
    await props.api.setEnabled({ id, revision, enabled: false, grants: [] })
    if (!alive) return
    editing.value = null
    await reload()
    notice.value = '已停用，后续调用和结果发布将被阻止。'
  })
}

async function bookToggle(id: string, enabled: boolean) {
  const snapshot = view.value!
  if (!snapshot.book) return
  await act(async () => {
    await props.api.setBookEnabled({ id, enabled, revision: snapshot.revision, bookToken: snapshot.book!.token })
    if (!alive) return
    await reload()
    const plugin = view.value?.plugins.find(p => p.id === id)
    notice.value = enabled
      ? plugin && !currentVersion(plugin).manifest.tools.length
        ? '已为本书启用，可在“作品编排”页签选用具体写作指导。'
        : '已为本书启用，AI 助笔现在可以调用该插件的工具。'
      : '本书已停止使用该插件。'
  })
}

async function uninstall(id: string) {
  const revision = view.value!.revision
  await act(async () => {
    await props.api.uninstall({ id, revision })
    if (!alive) return
    removing.value = null
    editing.value = null
    await reload()
    notice.value = '插件已卸载。所有作品内容保留。'
  })
}

onMounted(() => {
  void act(reload)
})
</script>

<template>
  <section class="writing-plugins magpie-hub settings-card" data-testid="writing-plugin-settings" :aria-busy="busy">
    <!-- Magpie-Style Unified Marketplace Top Navigation Bar -->
    <header class="magpie-hub-header">
      <div class="magpie-hub-brand">
        <WorkbenchIcon name="plugins" :size="18" />
        <div>
          <h2>插件市场</h2>
          <small>发现写作方法、工具与流派扩展，支持多源注册表与 GitHub / 本地包安装</small>
        </div>
      </div>

      <div class="magpie-hub-actions">
        <button
          type="button"
          class="magpie-top-btn"
          :disabled="busy"
          data-testid="magpie-refresh-btn"
          @click="handleRefreshFeeds"
        >
          <WorkbenchIcon :name="busy ? 'loader' : 'refresh'" :size="13" />
          <span>刷新</span>
        </button>
        <button
          type="button"
          class="magpie-top-btn"
          :disabled="busy"
          data-testid="plugin-choose"
          @click="choosePackage"
        >
          <WorkbenchIcon name="folder-open" :size="13" />
          <span>本地包</span>
        </button>
        <button
          type="button"
          class="magpie-top-btn primary"
          :disabled="busy"
          data-testid="plugin-open-install-modal"
          @click="installModalOpen = true"
        >
          <WorkbenchIcon name="plus" :size="13" />
          <span>从 URL / 源安装</span>
        </button>
      </div>
    </header>

    <nav class="magpie-hub-tabs" aria-label="写作插件页面">
      <button
        type="button"
        :class="{ active: section === 'discover' }"
        :aria-current="section === 'discover' ? 'page' : undefined"
        data-testid="plugins-nav-discover"
        :disabled="busy"
        @click="navigate('discover')"
      >
        <WorkbenchIcon name="globe" :size="14" />
        <span>发现市场</span>
        <small v-if="discoverCatalog">{{ discoverCatalog.items.length }}</small>
      </button>
      <button
        type="button"
        :class="{ active: section === 'installed' }"
        :aria-current="section === 'installed' ? 'page' : undefined"
        data-testid="plugins-nav-installed"
        :disabled="busy"
        @click="navigate('installed')"
      >
        <WorkbenchIcon name="layers" :size="14" />
        <span>已安装</span>
        <small v-if="view">{{ view.plugins.length }}</small>
      </button>
      <button
        type="button"
        :class="{ active: section === 'stack' }"
        :aria-current="section === 'stack' ? 'page' : undefined"
        data-testid="plugins-nav-stack"
        :disabled="busy"
        @click="navigate('stack')"
      >
        <WorkbenchIcon name="library" :size="14" />
        <span>作品编排</span>
      </button>
      <button
        type="button"
        :class="{ active: section === 'personal' }"
        :aria-current="section === 'personal' ? 'page' : undefined"
        data-testid="plugins-nav-personal"
        :disabled="busy"
        @click="navigate('personal')"
      >
        <WorkbenchIcon name="file-code" :size="14" />
        <span>创作工坊</span>
      </button>
      <button
        v-if="discoverCatalog?.marketConnected"
        type="button"
        :class="{ active: section === 'market' }"
        :aria-current="section === 'market' ? 'page' : undefined"
        data-testid="plugins-nav-market"
        :disabled="busy"
        @click="navigate('market')"
      >
        <WorkbenchIcon name="upload" :size="14" />
        <span>发布中心</span>
      </button>
    </nav>

    <p v-if="error" class="magpie-banner error" role="alert">
      <WorkbenchIcon name="alert" :size="14" />
      <span>{{ error }}</span>
    </p>
    <p v-if="notice" class="magpie-banner notice" role="status">
      <WorkbenchIcon name="check-circle" :size="14" />
      <span>{{ notice }}</span>
    </p>

    <div class="plugin-content">
      <!-- Pre-Install Security & Capability Verification Card -->
      <article v-if="preview" class="plugin-panel magpie-preview-panel" data-testid="plugin-preview">
        <p class="plugin-eyebrow">安装前核对 · {{ previewSource }}</p>
        <h3>{{ preview.manifest.name }} <span>v{{ preview.manifest.version }}</span></h3>
        <p>{{ preview.manifest.description }}</p>
        <p class="plugin-meta">{{ preview.manifest.tools.length }} 个工具 · {{ preview.fileCount }} 个文件 · {{ (preview.unpackedBytes / 1024).toFixed(1) }} KB</p>
        <p v-if="preview.existingVersion">本机当前版本 {{ preview.existingVersion }}；安装后可自由切换版本，运行中的任务不受影响。</p>
        <ul v-if="preview.manifest.capabilities.length" class="magpie-preview-caps">
          <li v-for="cap in preview.manifest.capabilities" :key="cap">
            <WorkbenchIcon name="review" :size="13" />
            <span>{{ labels[cap] || cap }}</span>
            <small v-if="!supported(cap)">（当前版本暂不支持）</small>
            <small v-else-if="preview.addedCapabilities.includes(cap)">· 待授权</small>
          </li>
        </ul>
        <p v-else class="plugin-meta">无需额外权限，零副作用运行。</p>
        <details>
          <summary>查看工具清单与 SHA-256 包摘要</summary>
          <ul>
            <li v-for="tool in preview.manifest.tools" :key="tool.id">{{ tool.id }}：{{ tool.description }}</li>
          </ul>
          <code>{{ preview.digest }}</code>
        </details>
        <div class="plugin-actions">
          <ArchiveAction :disabled="busy" @click="preview = null">取消</ArchiveAction>
          <ArchiveAction variant="primary" :disabled="busy" data-testid="plugin-install" @click="install">确认安装</ArchiveAction>
        </div>
      </article>

      <!-- 1. Magpie Discover Marketplace -->
      <MagpieDiscoverView
        v-show="section === 'discover' && !preview"
        :catalog="discoverCatalog"
        :busy="busy"
        @install-item="handleInstallDiscoverItem"
        @manage-installed="handleManageDiscoverItem"
        @derive-item="handleDeriveDiscoverItem"
        @open-install-modal="installModalOpen = true"
        @refresh="handleRefreshFeeds"
      />

      <!-- 2. Magpie Installed Plugins with Inline Switches & Permission Drawer -->
      <section
        ref="installedList"
        v-show="section === 'installed' && !preview"
        class="installed-plugins"
        aria-label="已安装插件"
      >
        <div v-if="view && !view.plugins.length" class="plugin-empty">
          <WorkbenchIcon name="plugins" :size="26" />
          <h3>尚未安装任何插件</h3>
          <p>前往“发现市场”一键安装官方内置或社区注册表插件，也可从 GitHub / 本地包直接导入。</p>
          <div class="plugin-actions">
            <ArchiveAction variant="primary" @click="navigate('discover')">浏览发现市场</ArchiveAction>
            <ArchiveAction @click="installModalOpen = true">从 URL / 本地包安装</ArchiveAction>
          </div>
        </div>

        <template v-else-if="view?.plugins.length">
          <div class="magpie-installed-scope-bar">
            <span>
              <WorkbenchIcon name="library" :size="13" />
              <template v-if="view.book">当前作品范围：<b>{{ view.book.title }}</b></template>
              <template v-else>当前位于书架；打开作品后可按书独立开关插件</template>
            </span>
          </div>

          <PluginFilters
            :source="source"
            v-model:category="category"
            v-model:query="query"
            :categories="categories"
            :count="filtered.length"
            @update:source="source = $event as typeof source"
          />

          <p v-if="!filtered.length" class="plugin-empty">当前筛选条件下暂无已安装插件。</p>

          <article
            v-for="plugin in filtered"
            :key="plugin.id"
            class="plugin-panel magpie-installed-card"
            :data-plugin-id="plugin.id"
            tabindex="-1"
          >
            <div class="magpie-installed-top">
              <div class="magpie-installed-info">
                <div class="magpie-installed-title">
                  <h3>{{ currentVersion(plugin).manifest.name }}</h3>
                  <span class="magpie-ver-pill">v{{ currentVersion(plugin).manifest.version }}</span>
                  <span class="plugin-status" :class="{ muted: !plugin.enabled }">
                    {{ plugin.enabled ? '全局已启用' : '未启用' }}
                  </span>
                  <span v-if="view.book && plugin.bookEnabled" class="plugin-status book">本书已启用</span>
                </div>
                <p class="magpie-installed-desc">{{ currentVersion(plugin).manifest.description }}</p>
                <p class="plugin-meta">
                  {{ currentVersion(plugin).manifest.runtime === 'declarative' ? '声明式插件' : '沙箱代码插件' }}
                  ·
                  {{
                    plugin.provenance.distribution === 'official'
                      ? '官方发布'
                      : plugin.provenance.distribution === 'community'
                        ? '社区发布'
                        : '本地/URL 安装'
                  }}
                  <span v-if="currentVersion(plugin).manifest.tools.length">
                    · 已授权工具 {{ availableTools(currentVersion(plugin)) }} / {{ currentVersion(plugin).manifest.tools.length }}
                  </span>
                  <span v-for="id in currentVersion(plugin).manifest.categoryIds ?? []" :key="id"> · {{ categoryLabel(id) }}</span>
                </p>
              </div>

              <!-- Magpie Inline Switches -->
              <div class="magpie-inline-toggles">
                <label class="magpie-switch">
                  <input
                    type="checkbox"
                    :checked="plugin.enabled"
                    :disabled="busy"
                    :data-testid="`plugin-toggle-global-${plugin.id}`"
                    @change="quickToggleGlobal(plugin)"
                  >
                  <span>全局启用</span>
                </label>
                <label v-if="view.book" class="magpie-switch">
                  <input
                    type="checkbox"
                    :checked="plugin.bookEnabled"
                    :disabled="busy || (!plugin.enabled && !plugin.bookEnabled)"
                    :data-testid="`plugin-toggle-book-${plugin.id}`"
                    @change="bookToggle(plugin.id, !plugin.bookEnabled)"
                  >
                  <span>本书启用</span>
                </label>
              </div>
            </div>

            <div class="plugin-actions">
              <ArchiveAction compact :disabled="busy" @click="editing === plugin.id ? (editing = null) : edit(plugin.id)">
                版本与权限配置
              </ArchiveAction>
              <ArchiveAction compact :disabled="busy" @click="derivePersonalCopy(plugin)">派生到创作工坊</ArchiveAction>
              <ArchiveAction v-if="view.book && plugin.bookEnabled" compact :disabled="busy" @click="navigate('stack')">
                配置作品编排
              </ArchiveAction>
              <ArchiveAction compact variant="danger" :disabled="busy" @click="removing = plugin.id; editing = null">
                卸载
              </ArchiveAction>
            </div>

            <form v-if="editing === plugin.id && selectedVersion" class="plugin-editor" @submit.prevent="saveAuthorization">
              <label>
                使用版本
                <select :value="chosenDigest" :disabled="busy" @change="chooseVersion(($event.target as HTMLSelectElement).value)">
                  <option v-for="version in plugin.versions" :key="version.digest" :value="version.digest">
                    {{ version.manifest.version }}{{ version.digest === plugin.current ? '（当前）' : '' }}
                  </option>
                </select>
              </label>
              <div v-if="chosenDigest !== plugin.current" class="plugin-version-review" aria-label="版本切换核对">
                <p><strong>当前 {{ currentVersion(plugin).manifest.version }} → 待切换 {{ selectedVersion.manifest.version }}</strong></p>
                <p>{{ selectedVersion.manifest.name }} · {{ selectedVersion.manifest.description }}</p>
              </div>
              <fieldset :disabled="busy">
                <legend>允许的能力授权</legend>
                <label v-for="cap in selectedVersion.manifest.capabilities" :key="cap" class="plugin-grant">
                  <input v-model="acceptedGrants" type="checkbox" :value="cap" :disabled="!supported(cap)">
                  {{ labels[cap] || cap }}
                  <span v-if="addedCapabilities.includes(cap)" class="plugin-new-capability">新增权限</span>
                  <span v-if="!supported(cap)">（暂不支持）</span>
                </label>
                <p v-if="!selectedVersion.manifest.capabilities.length">此版本无需额外权限。</p>
              </fieldset>
              <p class="plugin-meta">本次授权后有 {{ selectableTools }} 个工具、{{ selectableContributions }} 项写作贡献可用。</p>
              <div class="plugin-actions">
                <ArchiveAction :disabled="busy" @click="editing = null">取消</ArchiveAction>
                <ArchiveAction type="submit" variant="primary" :disabled="busy || (!selectableTools && !selectableContributions)">
                  {{ chosenDigest === plugin.current ? '确认权限并启用' : '确认切换版本' }}
                </ArchiveAction>
              </div>
            </form>

            <div v-if="removing === plugin.id" class="plugin-editor" role="group" aria-label="确认卸载">
              <p>卸载会取消此插件的待答和运行任务，并移除所有已安装版本。已保存的作品内容全部保留。</p>
              <div class="plugin-actions">
                <ArchiveAction :disabled="busy" @click="removing = null">取消</ArchiveAction>
                <ArchiveAction variant="danger" :disabled="busy" @click="uninstall(plugin.id)">确认卸载</ArchiveAction>
              </div>
            </div>
          </article>
        </template>
      </section>

      <!-- 3. Book & Knowledge Stack Composition -->
      <section v-show="section === 'stack' && !preview" class="magpie-stack-view" data-testid="magpie-stack-view">
        <div v-if="!view?.library && !(view?.book && bookScopeKey)" class="plugin-empty">
          <WorkbenchIcon name="library" :size="24" />
          <h3>请先打开一部作品以编排本书写作插件组合</h3>
          <p>打开作品后，可在这里自由组合已启用插件的流派指导、大纲策略、审校清单与工具集。</p>
        </div>
        <BookPluginComposition
          v-if="view?.library"
          scope="library"
          book-scope-key="knowledge-library-methods"
          :api="api"
          :view="view"
          :disabled="busy"
          @manage="manageInstalled"
          @install="choosePackage"
          @applied="act(async () => { await reload(); notice = '知识库提取方法组合已保存。' })"
        />
        <BookPluginComposition
          v-if="view?.book && bookScopeKey"
          :api="api"
          :view="view"
          :book-scope-key="bookScopeKey"
          :disabled="busy"
          @manage="manageInstalled"
          @install="choosePackage"
          @applied="act(async () => { await reload(); notice = '本书写作插件组合已保存。' })"
        />
      </section>

      <!-- 4. Personal Plugin Authoring Studio -->
      <PersonalPlugins
        v-if="personalVisited"
        v-show="section === 'personal' && !preview"
        :inert="section !== 'personal' || !!preview"
        :active="section === 'personal' && !preview"
        :open-draft-id="personalDraftId"
        :api="api"
        @action="notice = ''"
        @preview="preview = $event; previewSource = '创作工坊构建的本地插件'"
      />

      <!-- 5. Optional Connected Public Market Publisher Account Portal -->
      <PluginMarket
        v-if="marketVisited"
        v-show="section === 'market' && !preview"
        :inert="section !== 'market' || !!preview"
        :active="section === 'market' && !preview"
        :api="api"
        :installed="view"
        @manage="manageInstalled"
        @library="navigate('discover')"
        @create="navigate('personal')"
        @preview="preview = $event; previewSource = '在线公共市场版本'"
      />
    </div>

    <!-- Multi-Source Install & Registry Feed Modal -->
    <MagpieInstallModal
      :open="installModalOpen"
      :busy="busy"
      :feeds="discoverCatalog?.feeds ?? []"
      :error-message="installModalError"
      @close="installModalOpen = false; installModalError = ''"
      @install-url="handleInstallFromUrl"
      @choose-local-package="choosePackage"
      @save-feeds="handleSaveFeeds"
      @refresh-feeds="handleRefreshFeeds"
    />
  </section>
</template>

<style scoped>
.writing-plugins.magpie-hub {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 0.75rem;
  width: 100%;
  min-width: 0;
  max-width: 1180px;
  margin: 0 auto;
  padding: 1rem 1.25rem 1.5rem;
  box-sizing: border-box;
  color: var(--vsc-fg, var(--color-ink));
  font-family: var(--sans);
  font-size: var(--form-text);
  line-height: 1.6;
  container-type: inline-size;
}
.magpie-hub-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  flex-wrap: wrap;
}
.magpie-hub-brand {
  display: flex;
  align-items: center;
  gap: 0.625rem;
}
.magpie-hub-brand h2 {
  margin: 0;
  font-size: var(--form-heading);
  font-weight: 600;
}
.magpie-hub-brand small {
  display: block;
  color: var(--vsc-fg-muted, var(--color-muted));
  font-size: var(--form-help);
}
.magpie-hub-actions {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}
.magpie-top-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
  min-height: var(--form-control-height);
  padding: 0 0.7rem;
  border: 1px solid var(--vsc-border, var(--color-line));
  border-radius: var(--radius-panel);
  background: var(--vsc-bg-sidebar, var(--surface-raised));
  color: var(--vsc-fg, var(--color-ink));
  font-size: var(--form-help);
  cursor: pointer;
}
.magpie-top-btn:hover:not(:disabled) {
  border-color: var(--jade);
  color: var(--jade);
}
.magpie-top-btn.primary {
  background: var(--jade);
  border-color: var(--jade);
  color: var(--color-surface);
}
.magpie-top-btn.primary:hover:not(:disabled) {
  background: var(--jade-deep, var(--jade));
  color: var(--color-surface);
}
.magpie-hub-tabs {
  display: flex;
  align-items: center;
  gap: 0.375rem;
  border-bottom: 1px solid var(--vsc-border, var(--color-line));
  overflow-x: auto;
  scrollbar-width: none;
}
.magpie-hub-tabs::-webkit-scrollbar {
  display: none;
}
.magpie-hub-tabs button {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
  min-height: var(--form-control-height);
  padding: 0 0.75rem;
  border: 0;
  border-bottom: 2px solid transparent;
  background: transparent;
  color: var(--vsc-fg-muted, var(--color-muted));
  font-size: var(--form-text);
  cursor: pointer;
  white-space: nowrap;
}
.magpie-hub-tabs button:hover:not(:disabled) {
  color: var(--vsc-fg, var(--color-ink));
}
.magpie-hub-tabs button.active {
  color: var(--jade);
  border-bottom-color: var(--jade);
  font-weight: 600;
}
.magpie-hub-tabs button small {
  padding: 0.0625rem 0.375rem;
  border-radius: 999px;
  background: color-mix(in srgb, var(--jade) 12%, transparent);
  color: var(--jade);
  font-size: var(--form-help);
}
.magpie-banner {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin: 0;
  padding: 0.5rem 0.75rem;
  border-radius: var(--radius-panel);
  font-size: var(--form-help);
}
.magpie-banner.error {
  border: 1px solid color-mix(in srgb, var(--color-danger) 40%, var(--color-line));
  background: color-mix(in srgb, var(--color-danger) 8%, var(--color-surface));
  color: var(--color-danger);
}
.magpie-banner.notice {
  border: 1px solid color-mix(in srgb, var(--jade) 35%, var(--color-line));
  background: color-mix(in srgb, var(--jade) 8%, var(--color-surface));
  color: var(--jade);
}
.plugin-content {
  min-width: 0;
}
.installed-plugins,
.magpie-stack-view {
  display: grid;
  gap: 0.75rem;
  min-width: 0;
}
.magpie-installed-scope-bar {
  padding: 0.5rem 0.75rem;
  border: 1px solid var(--vsc-border, var(--color-line));
  border-radius: var(--radius-panel);
  background: var(--vsc-bg-sidebar, var(--surface-raised));
  font-size: var(--form-help);
  color: var(--vsc-fg-muted, var(--color-muted));
}
.magpie-installed-scope-bar span {
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
}
.magpie-installed-scope-bar b {
  color: var(--vsc-fg, var(--color-ink));
}
.plugin-panel {
  border: 1px solid var(--vsc-border, var(--color-line));
  border-radius: var(--radius-panel);
  padding: 0.95rem 1.125rem;
  background: var(--vsc-bg-editor, var(--color-surface));
  min-width: 0;
}
.magpie-installed-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
  flex-wrap: wrap;
}
.magpie-installed-info {
  flex: 1;
  min-width: 240px;
}
.magpie-installed-title {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}
.magpie-installed-title h3 {
  margin: 0;
  font-size: var(--form-heading);
  font-weight: 600;
}
.magpie-ver-pill {
  padding: 0.0625rem 0.375rem;
  border: 1px solid var(--vsc-border, var(--color-line));
  border-radius: var(--radius-panel);
  font-size: var(--form-help);
  color: var(--vsc-fg-muted, var(--color-muted));
}
.magpie-installed-desc {
  margin: 0.375rem 0;
  font-size: var(--form-text);
  color: var(--vsc-fg, var(--color-ink));
}
.magpie-inline-toggles {
  display: flex;
  align-items: center;
  gap: 0.875rem;
  padding: 0.375rem 0.625rem;
  border: 1px solid var(--vsc-border, var(--color-line));
  border-radius: var(--radius-panel);
  background: var(--vsc-bg-sidebar, var(--surface-raised));
}
.magpie-switch {
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
  font-size: var(--form-help);
  cursor: pointer;
}
.magpie-switch input {
  accent-color: var(--jade);
}
.plugin-actions {
  display: flex;
  gap: 0.5rem;
  flex-wrap: wrap;
  margin-top: 0.75rem;
  padding-top: 0.625rem;
  border-top: 1px solid var(--vsc-border, var(--color-line));
}
.plugin-meta,
.plugin-eyebrow {
  margin: 0;
  font-size: var(--form-help);
  color: var(--vsc-fg-muted, var(--color-muted));
}
.plugin-status {
  padding: 0.125rem 0.5rem;
  border: 1px solid color-mix(in srgb, var(--jade) 30%, var(--color-line));
  border-radius: 999px;
  background: color-mix(in srgb, var(--jade) 10%, transparent);
  color: var(--jade);
  font-size: var(--form-help);
  font-weight: 600;
}
.plugin-status.muted {
  border-color: var(--vsc-border, var(--color-line));
  background: transparent;
  color: var(--vsc-fg-muted, var(--color-muted));
}
.plugin-editor {
  margin-top: 0.875rem;
  padding-top: 0.875rem;
  border-top: 1px solid var(--vsc-border, var(--color-line));
}
.plugin-editor select {
  display: block;
  margin-top: 0.375rem;
  min-height: var(--form-control-height);
  padding: 0 0.625rem;
  border: 1px solid var(--vsc-border, var(--color-line));
  border-radius: var(--radius-panel);
  background: var(--vsc-bg-input, var(--color-surface));
  color: var(--vsc-fg, var(--color-ink));
}
.plugin-editor fieldset {
  margin: 0.75rem 0;
  padding: 0.625rem 0.875rem;
  border: 1px solid var(--vsc-border, var(--color-line));
  border-radius: var(--radius-panel);
  background: var(--vsc-bg-sidebar, var(--surface-raised));
}
.plugin-grant {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.3125rem 0;
}
.plugin-grant input {
  accent-color: var(--jade);
}
.plugin-new-capability {
  font-size: var(--form-help);
  color: var(--jade);
}
.magpie-preview-caps {
  list-style: none;
  padding: 0;
  margin: 0.625rem 0;
  display: grid;
  gap: 0.375rem;
}
.magpie-preview-caps li {
  display: flex;
  align-items: center;
  gap: 0.4375rem;
  font-size: var(--form-text);
}
.plugin-empty {
  padding: 2rem 1.25rem;
  border: 1px dashed var(--vsc-border-strong, var(--color-line));
  border-radius: var(--radius-panel);
  text-align: center;
  display: grid;
  gap: 0.625rem;
  justify-items: center;
  background: var(--vsc-bg-sidebar, var(--surface-raised));
}
.plugin-empty h3,
.plugin-empty p {
  margin: 0;
}
.plugin-empty p {
  color: var(--vsc-fg-muted, var(--color-muted));
  font-size: var(--form-help);
}
code {
  overflow-wrap: anywhere;
  font-size: var(--form-help);
  font-family: var(--mono, monospace);
}
</style>
