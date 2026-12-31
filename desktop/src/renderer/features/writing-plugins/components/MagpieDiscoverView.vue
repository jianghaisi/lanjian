<script setup lang="ts">
import { computed, ref } from 'vue'
import { categoryLabel, pluginCategories } from '@lanjian/writing-plugin-contracts'
import WorkbenchIcon from '../../../ui/WorkbenchIcon.vue'
import { capabilityLabels, effectLabels, stageLabels } from '../plugin-labels'
import type {
  DiscoverCatalogView,
  DiscoverPluginItem,
  PluginRoleBadge
} from '../../../../contracts/writing-plugins/discover-contracts'

const props = defineProps<{
  catalog: DiscoverCatalogView | null
  busy: boolean
}>()

const emit = defineEmits<{
  installItem: [item: DiscoverPluginItem]
  manageInstalled: [item: DiscoverPluginItem]
  deriveItem: [item: DiscoverPluginItem]
  openInstallModal: []
  refresh: []
}>()

const searchQuery = ref('')
const selectedRole = ref<'all' | PluginRoleBadge>('all')
const selectedOrigin = ref<'all' | 'official-bundled' | 'remote-feed' | 'public-market'>('all')
const selectedCategory = ref<string>('')
const activeDetail = ref<DiscoverPluginItem | null>(null)

const rolePills: Array<{ id: 'all' | PluginRoleBadge; label: string; icon: string }> = [
  { id: 'all', label: '全部能力', icon: 'plugins' },
  { id: 'policy', label: 'Policy 方法', icon: 'lightbulb' },
  { id: 'tool', label: 'Tool 工具', icon: 'command' },
  { id: 'agent', label: 'Agent 助笔', icon: 'wand' },
  { id: 'genre', label: 'Genre 流派', icon: 'library' }
]

const roleBadgeMeta: Record<PluginRoleBadge, { label: string; tone: string }> = {
  policy: { label: 'Policy · 方法', tone: 'policy' },
  tool: { label: 'Tool · 工具', tone: 'tool' },
  agent: { label: 'Agent · 助笔', tone: 'agent' },
  genre: { label: 'Genre · 流派', tone: 'genre' }
}

const filteredItems = computed(() => {
  const list = props.catalog?.items ?? []
  const needle = searchQuery.value.trim().toLowerCase()
  return list.filter(item => {
    if (selectedRole.value !== 'all' && !item.roleBadges.includes(selectedRole.value)) return false
    if (selectedOrigin.value !== 'all' && item.origin !== selectedOrigin.value) return false
    if (selectedCategory.value && !(item.manifest.categoryIds ?? []).includes(selectedCategory.value)) return false
    if (!needle) return true
    const haystack = [
      item.manifest.name,
      item.id,
      item.manifest.description,
      item.sourceLabel,
      ...(item.manifest.tags ?? []),
      ...(item.manifest.categoryIds ?? []).map(c => categoryLabel(c))
    ]
      .join(' ')
      .toLowerCase()
    return haystack.includes(needle)
  })
})

function resetFilters() {
  searchQuery.value = ''
  selectedRole.value = 'all'
  selectedOrigin.value = 'all'
  selectedCategory.value = ''
}

const stageLabel = (s: string) => (stageLabels as Record<string, string>)[s] || s

function cardIcon(item: DiscoverPluginItem): string {
  if (item.roleBadges.includes('tool')) return 'command'
  if (item.roleBadges.includes('genre')) return 'library'
  if (item.roleBadges.includes('agent')) return 'wand'
  return 'plugins'
}
</script>

<template>
  <section class="magpie-discover" data-testid="magpie-discover-view">
    <!-- Top Filter & Search Strip (Modeled after Magpie's clean Gateway Plugin Marketplace) -->
    <div class="magpie-discover-controls">
      <div class="magpie-search-row">
        <label class="magpie-search-box">
          <WorkbenchIcon name="search" :size="14" />
          <input
            v-model="searchQuery"
            type="search"
            maxlength="160"
            aria-label="搜索插件市场"
            placeholder="搜索插件名称、题材流派、写作方法或工具标识…"
            data-testid="magpie-discover-search"
          >
        </label>

        <select v-model="selectedOrigin" class="magpie-select" aria-label="筛选插件来源" data-testid="magpie-origin-select">
          <option value="all">全部来源</option>
          <option value="official-bundled">官方内置</option>
          <option value="remote-feed">远程注册表源</option>
          <option v-if="catalog?.marketConnected" value="public-market">在线公共市场</option>
        </select>

        <select v-model="selectedCategory" class="magpie-select" aria-label="筛选创作阶段" data-testid="magpie-category-select">
          <option value="">全部分类</option>
          <option v-for="cat in pluginCategories" :key="cat.categoryId" :value="cat.categoryId">
            {{ cat.name }}
          </option>
        </select>
      </div>

      <div class="magpie-role-strip" role="group" aria-label="按插件能力角色筛选">
        <button
          v-for="pill in rolePills"
          :key="pill.id"
          type="button"
          class="magpie-role-pill"
          :class="{ active: selectedRole === pill.id }"
          :aria-pressed="selectedRole === pill.id"
          :data-testid="`magpie-role-${pill.id}`"
          @click="selectedRole = pill.id"
        >
          <WorkbenchIcon :name="pill.icon" :size="12" />
          <span>{{ pill.label }}</span>
        </button>

        <span class="magpie-count-summary">
          共 <b>{{ filteredItems.length }}</b> 款可用插件
          <template v-if="catalog?.feeds?.length"> · 已挂载 {{ catalog.feeds.filter(f => f.enabled).length }} 个远程源</template>
        </span>
      </div>
    </div>

    <!-- Loading State -->
    <div v-if="!catalog" class="magpie-empty-card" data-testid="magpie-discover-loading">
      <WorkbenchIcon name="loader" :size="22" />
      <b>正在同步插件市场与本地内置目录…</b>
    </div>

    <!-- Empty Filter Result -->
    <div v-else-if="!filteredItems.length" class="magpie-empty-card" data-testid="magpie-discover-empty">
      <WorkbenchIcon name="plugins" :size="24" />
      <b>未找到匹配当前筛选条件的插件</b>
      <p>可以清空筛选词，或点击右上角“添加插件 / 订阅源”从 GitHub / HTTPS 链接直接导入。</p>
      <div class="magpie-empty-actions">
        <button type="button" class="magpie-action-btn" @click="resetFilters">重置筛选</button>
        <button type="button" class="magpie-action-btn primary" @click="emit('openInstallModal')">从 URL / 本地包安装</button>
      </div>
    </div>

    <!-- Magpie-Style Responsive Plugin Card Grid -->
    <div v-else class="magpie-card-grid" data-testid="market-catalog">
      <article
        v-for="item in filteredItems"
        :key="item.key"
        class="magpie-plugin-card"
        :class="{ 'is-installed': item.installed, 'is-enabled': item.enabled }"
        :data-plugin-card-id="item.id"
      >
        <header class="magpie-card-top" @click="activeDetail = item">
          <div class="magpie-card-icon">
            <WorkbenchIcon :name="cardIcon(item)" :size="18" />
          </div>
          <div class="magpie-card-heading">
            <div class="magpie-card-title-row">
              <h4 :title="item.manifest.name">{{ item.manifest.name }}</h4>
              <span class="magpie-version-tag">v{{ item.version }}</span>
            </div>
            <div class="magpie-card-sub">
              <span class="magpie-source-pill" :data-origin="item.origin">{{ item.sourceLabel }}</span>
              <span v-if="item.enabled" class="magpie-state-dot active">已启用</span>
              <span v-else-if="item.installed" class="magpie-state-dot">已安装</span>
            </div>
          </div>
        </header>

        <p class="magpie-card-desc" @click="activeDetail = item">{{ item.manifest.description }}</p>

        <div class="magpie-badge-row">
          <span
            v-for="role in item.roleBadges"
            :key="role"
            class="magpie-role-chip"
            :data-tone="roleBadgeMeta[role].tone"
          >
            {{ roleBadgeMeta[role].label }}
          </span>
          <span
            v-for="catId in (item.manifest.categoryIds ?? []).slice(0, 2)"
            :key="catId"
            class="magpie-cat-chip"
          >
            {{ categoryLabel(catId) }}
          </span>
        </div>

        <footer class="magpie-card-footer">
          <span class="magpie-card-stats">
            {{ item.manifest.tools.length }} 工具 · {{ item.manifest.contributions?.length ?? 0 }} 项贡献
          </span>
          <div class="magpie-card-actions">
            <button
              type="button"
              class="magpie-action-btn ghost"
              title="查看清单详情与权限要求"
              @click="activeDetail = item"
            >
              详情
            </button>
            <button
              v-if="item.installed && item.installedCurrentVersion === item.version"
              type="button"
              class="magpie-action-btn"
              :disabled="busy"
              :data-testid="`magpie-manage-${item.id}`"
              @click="emit('manageInstalled', item)"
            >
              <WorkbenchIcon name="settings" :size="12" />
              <span>{{ item.enabled ? '已启用 · 配置' : '去启用' }}</span>
            </button>
            <button
              v-else
              type="button"
              class="magpie-action-btn primary"
              :disabled="busy"
              :data-testid="`magpie-install-${item.id}`"
              @click="emit('installItem', item)"
            >
              <WorkbenchIcon name="download" :size="12" />
              <span>{{ item.installed ? '升级版本' : '安装' }}</span>
            </button>
          </div>
        </footer>
      </article>
    </div>

    <!-- Clean Slide-In / Modal Plugin Inspector Drawer -->
    <div v-if="activeDetail" class="magpie-detail-backdrop" role="dialog" aria-modal="true" data-testid="magpie-plugin-detail" @click.self="activeDetail = null">
      <aside class="magpie-detail-drawer">
        <header class="magpie-detail-header">
          <div>
            <div class="magpie-detail-kicker">
              <span class="magpie-source-pill" :data-origin="activeDetail.origin">{{ activeDetail.sourceLabel }}</span>
              <span>{{ activeDetail.id }} · v{{ activeDetail.version }}</span>
            </div>
            <h3>{{ activeDetail.manifest.name }}</h3>
          </div>
          <button type="button" class="magpie-close-btn" aria-label="关闭详情" @click="activeDetail = null">
            <WorkbenchIcon name="close" :size="15" />
          </button>
        </header>

        <div class="magpie-detail-body">
          <p class="magpie-detail-desc">{{ activeDetail.manifest.description }}</p>

          <div class="magpie-badge-row">
            <span v-for="role in activeDetail.roleBadges" :key="role" class="magpie-role-chip" :data-tone="roleBadgeMeta[role].tone">
              {{ roleBadgeMeta[role].label }}
            </span>
            <span v-for="tag in activeDetail.manifest.tags ?? []" :key="tag" class="magpie-cat-chip">#{{ tag }}</span>
          </div>

          <section class="magpie-detail-section">
            <h4>提供的工具与创作贡献</h4>
            <ul v-if="activeDetail.manifest.tools.length || (activeDetail.manifest.contributions?.length ?? 0)" class="magpie-detail-list">
              <li v-for="tool in activeDetail.manifest.tools" :key="tool.id">
                <b>Tool · {{ tool.id }}</b>
                <span>{{ tool.description }}（{{ effectLabels[tool.effect] || tool.effect }}）</span>
              </li>
              <li v-for="contrib in activeDetail.manifest.contributions ?? []" :key="contrib.id">
                <b>{{ contrib.name }}</b>
                <span>适用阶段：{{ contrib.stages.map(stageLabel).join(' / ') }}</span>
              </li>
            </ul>
            <p v-else class="magpie-muted">该版本未声明附加工具或阶段贡献。</p>
          </section>

          <section class="magpie-detail-section">
            <h4>请求的运行权限</h4>
            <ul v-if="activeDetail.manifest.capabilities.length" class="magpie-cap-list">
              <li v-for="cap in activeDetail.manifest.capabilities" :key="cap">
                <WorkbenchIcon name="review" :size="13" />
                <span>{{ capabilityLabels[cap] || cap }}</span>
              </li>
            </ul>
            <p v-else class="magpie-muted">无需额外系统或作品权限，零副作用安全运行。</p>
          </section>

          <section class="magpie-detail-section">
            <h4>包完整性摘要 (SHA-256)</h4>
            <code class="magpie-digest-code">{{ activeDetail.digest }}</code>
          </section>
        </div>

        <footer class="magpie-detail-footer">
          <button
            v-if="activeDetail.origin === 'official-bundled'"
            type="button"
            class="magpie-action-btn"
            :disabled="busy"
            @click="emit('deriveItem', activeDetail); activeDetail = null"
          >
            复制为个人插件修改
          </button>
          <button
            v-if="activeDetail.installed && activeDetail.installedCurrentVersion === activeDetail.version"
            type="button"
            class="magpie-action-btn primary"
            :disabled="busy"
            @click="emit('manageInstalled', activeDetail); activeDetail = null"
          >
            管理已安装与授权
          </button>
          <button
            v-else
            type="button"
            class="magpie-action-btn primary"
            :disabled="busy"
            @click="emit('installItem', activeDetail); activeDetail = null"
          >
            <WorkbenchIcon name="download" :size="13" />
            <span>预览权限并安装</span>
          </button>
        </footer>
      </aside>
    </div>
  </section>
</template>

<style scoped>
.magpie-discover {
  display: grid;
  gap: 14px;
  min-width: 0;
}
.magpie-discover-controls {
  display: grid;
  gap: 10px;
  padding: 12px 14px;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: var(--vsc-radius-md, 6px);
  background: var(--vsc-bg-sidebar, var(--surface-raised));
}
.magpie-search-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 150px 150px;
  gap: 8px;
}
.magpie-search-box {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 34px;
  padding: 0 10px;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: var(--vsc-radius-sm, 5px);
  background: var(--vsc-bg-input, var(--surface));
  color: var(--vsc-fg-muted, var(--muted));
}
.magpie-search-box:focus-within {
  border-color: var(--jade);
  color: var(--jade);
}
.magpie-search-box input {
  flex: 1;
  min-width: 0;
  border: 0;
  outline: none;
  background: transparent;
  color: var(--vsc-fg, var(--ink));
  font-size: 12.5px;
}
.magpie-select {
  min-height: 34px;
  padding: 0 10px;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: var(--vsc-radius-sm, 5px);
  background: var(--vsc-bg-input, var(--surface));
  color: var(--vsc-fg, var(--ink));
  font-size: 12.5px;
}
.magpie-role-strip {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.magpie-role-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-height: 26px;
  padding: 0 10px;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: 999px;
  background: var(--vsc-bg-editor, var(--surface));
  color: var(--vsc-fg-muted, var(--muted));
  font-size: 12px;
  cursor: pointer;
}
.magpie-role-pill:hover {
  border-color: var(--jade);
  color: var(--vsc-fg, var(--ink));
}
.magpie-role-pill.active {
  border-color: var(--jade);
  background: color-mix(in srgb, var(--jade) 14%, var(--surface));
  color: var(--jade);
  font-weight: 600;
}
.magpie-count-summary {
  margin-left: auto;
  color: var(--vsc-fg-muted, var(--muted));
  font-size: 12px;
}
.magpie-count-summary b {
  color: var(--vsc-fg, var(--ink));
}
.magpie-card-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 288px), 1fr));
  gap: 12px;
}
.magpie-plugin-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px 15px;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: var(--vsc-radius-md, 7px);
  background: var(--vsc-bg-editor, var(--surface));
  transition: border-color 140ms ease, background-color 140ms ease;
}
.magpie-plugin-card:hover {
  border-color: var(--jade);
  background: var(--vsc-bg-sidebar, var(--surface-raised));
}
.magpie-card-top {
  display: flex;
  align-items: flex-start;
  gap: 11px;
  cursor: pointer;
}
.magpie-card-icon {
  flex: 0 0 36px;
  width: 36px;
  height: 36px;
  display: grid;
  place-items: center;
  border: 1px solid color-mix(in srgb, var(--jade) 25%, var(--line));
  border-radius: 7px;
  background: color-mix(in srgb, var(--jade) 10%, var(--surface));
  color: var(--jade);
}
.magpie-card-heading {
  flex: 1;
  min-width: 0;
}
.magpie-card-title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.magpie-card-title-row h4 {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  color: var(--vsc-fg, var(--ink));
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.magpie-version-tag {
  flex: none;
  padding: 1px 6px;
  border-radius: 4px;
  border: 1px solid var(--vsc-border, var(--line));
  color: var(--vsc-fg-muted, var(--muted));
  font-size: 11px;
  font-family: var(--mono, monospace);
}
.magpie-card-sub {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 4px;
}
.magpie-source-pill {
  padding: 1px 7px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--jade) 10%, transparent);
  color: var(--jade);
  font-size: 11px;
  font-weight: 500;
}
.magpie-state-dot {
  font-size: 11px;
  color: var(--vsc-fg-muted, var(--muted));
}
.magpie-state-dot.active {
  color: var(--jade);
  font-weight: 600;
}
.magpie-card-desc {
  margin: 0;
  color: var(--vsc-fg-muted, var(--ink-muted));
  font-size: 12.5px;
  line-height: 1.55;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
  cursor: pointer;
}
.magpie-badge-row {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}
.magpie-role-chip,
.magpie-cat-chip {
  padding: 2px 7px;
  border-radius: 4px;
  font-size: 11px;
  border: 1px solid var(--vsc-border, var(--line));
  background: var(--vsc-bg-sidebar, var(--surface-raised));
  color: var(--vsc-fg-muted, var(--muted));
}
.magpie-role-chip[data-tone='tool'] {
  border-color: color-mix(in srgb, var(--jade) 35%, var(--line));
  color: var(--jade);
}
.magpie-role-chip[data-tone='agent'] {
  border-color: color-mix(in srgb, var(--vsc-accent, var(--jade)) 40%, var(--line));
  color: var(--vsc-fg, var(--ink));
}
.magpie-card-footer {
  margin-top: auto;
  padding-top: 10px;
  border-top: 1px solid var(--vsc-border, var(--line));
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.magpie-card-stats {
  font-size: 11.5px;
  color: var(--vsc-fg-muted, var(--muted));
}
.magpie-card-actions {
  display: flex;
  align-items: center;
  gap: 6px;
}
.magpie-action-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-height: 27px;
  padding: 0 10px;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: var(--vsc-radius-sm, 4px);
  background: var(--vsc-bg-sidebar, var(--surface-raised));
  color: var(--vsc-fg, var(--ink));
  font-size: 12px;
  cursor: pointer;
}
.magpie-action-btn:hover:not(:disabled) {
  border-color: var(--jade);
  color: var(--jade);
}
.magpie-action-btn.ghost {
  background: transparent;
}
.magpie-action-btn.primary {
  background: var(--jade);
  border-color: var(--jade);
  color: var(--color-surface, #fff);
}
.magpie-action-btn.primary:hover:not(:disabled) {
  background: var(--jade-deep, var(--jade));
  color: var(--color-surface, #fff);
}
.magpie-empty-card {
  display: grid;
  justify-items: center;
  gap: 10px;
  padding: 36px 20px;
  border: 1px dashed var(--vsc-border-strong, var(--line-strong));
  border-radius: 7px;
  background: var(--vsc-bg-sidebar, var(--surface-raised));
  text-align: center;
}
.magpie-empty-card p {
  margin: 0;
  color: var(--vsc-fg-muted, var(--muted));
  font-size: 12.5px;
}
.magpie-empty-actions {
  display: flex;
  gap: 8px;
}
.magpie-detail-backdrop {
  position: fixed;
  inset: 0;
  z-index: 1115;
  display: flex;
  justify-content: flex-end;
  background: color-mix(in srgb, #000 38%, transparent);
}
.magpie-detail-drawer {
  width: min(500px, 100%);
  height: 100%;
  display: flex;
  flex-direction: column;
  border-left: 1px solid var(--vsc-border-strong, var(--line-strong));
  background: var(--vsc-bg-editor, var(--surface));
  color: var(--vsc-fg, var(--ink));
  box-shadow: -12px 0 40px rgba(0, 0, 0, 0.25);
}
.magpie-detail-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 18px 20px 14px;
  border-bottom: 1px solid var(--vsc-border, var(--line));
}
.magpie-detail-kicker {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 11.5px;
  color: var(--vsc-fg-muted, var(--muted));
  margin-bottom: 6px;
}
.magpie-detail-header h3 {
  margin: 0;
  font-size: 17px;
}
.magpie-close-btn {
  width: 28px;
  height: 28px;
  display: grid;
  place-items: center;
  border: 1px solid transparent;
  border-radius: 4px;
  background: transparent;
  color: var(--vsc-fg-muted, var(--muted));
  cursor: pointer;
}
.magpie-close-btn:hover {
  border-color: var(--vsc-border, var(--line));
  color: var(--vsc-fg, var(--ink));
}
.magpie-detail-body {
  flex: 1;
  overflow-y: auto;
  padding: 18px 20px;
  display: grid;
  align-content: start;
  gap: 16px;
}
.magpie-detail-desc {
  margin: 0;
  font-size: 13px;
  line-height: 1.65;
}
.magpie-detail-section {
  display: grid;
  gap: 8px;
  padding-top: 14px;
  border-top: 1px solid var(--vsc-border, var(--line));
}
.magpie-detail-section h4 {
  margin: 0;
  font-size: 12.5px;
  color: var(--vsc-fg-muted, var(--muted));
}
.magpie-detail-list,
.magpie-cap-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 8px;
  font-size: 12.5px;
}
.magpie-detail-list li {
  display: grid;
  gap: 2px;
  padding: 8px 10px;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: 5px;
  background: var(--vsc-bg-sidebar, var(--surface-raised));
}
.magpie-detail-list li span,
.magpie-muted {
  color: var(--vsc-fg-muted, var(--muted));
  font-size: 12px;
}
.magpie-cap-list li {
  display: flex;
  align-items: center;
  gap: 7px;
}
.magpie-digest-code {
  display: block;
  padding: 8px 10px;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: 5px;
  background: var(--vsc-bg-sidebar, var(--surface-raised));
  font-size: 11.5px;
  overflow-wrap: anywhere;
}
.magpie-detail-footer {
  padding: 14px 20px;
  border-top: 1px solid var(--vsc-border, var(--line));
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
@media (max-width: 760px) {
  .magpie-search-row {
    grid-template-columns: 1fr;
  }
}
</style>
