<script setup>
import LocalModelStore from '../../features/models/components/LocalModelStore.vue'
import ModelConnectionsSettings from '../../features/models/components/ModelConnectionsSettings.vue'
import StudioIcon from '../../ui/StudioIcon.vue'
import WorkbenchIcon from '../../ui/WorkbenchIcon.vue'
import ThemeSelector from './ThemeSelector.vue'
import AppearanceReadingSettings from './AppearanceReadingSettings.vue'
import AppearanceVisualSettings from './AppearanceVisualSettings.vue'
import SoundPreferences from './SoundPreferences.vue'
import McpVoiceSettingsPanel from './McpVoiceSettingsPanel.vue'
import {
  channelForGenre,
  genreCatalog,
  genreChannelLabel,
  genreChannels,
  genreStrategy,
  genresForChannel,
  subgenresForGenre
} from '../../../contracts/worldbuilding/genre-catalog'
import { settingsCategories, settingsSectionTabs as tabsForSettingsCategory } from '../services/settings-navigation'
import {
  defaultSectionForScope,
  searchSettingsCards,
  sectionMatchesScope,
  settingsSections
} from '../services/settings-navigation'
import { toRefs, ref, computed, watch } from 'vue'
import { useWorkspace } from '../workspace-context'

defineProps({ navigationPages: { type: Object, default: null } })
const workspace = useWorkspace()
const {
  activeSettingsCategory,
  ai,
  appVersion,
  assistantWidth,
  autoBackupDraft,
  autoBackupDraftDirty,
  autoBackupLoading,
  autoBackupRunning,
  autoBackupStatus,
  autoBackupTime,
  bookProfile,
  busy,
  chapters,
  chooseAutoBackupDirectory,
  contextBudgetPreferences,
  createWorkspaceBackup,
  current,
  desktop,
  explorerWidth,
  exportManuscript,
  interfaceFontSize,
  migrateProject,
  migrationPreview,
  modelSettingsDirty,
  modelReturnLabel,
  returnFromModelSettings,
  openWorkspaceRestore,
  promptDraft,
  promptDraftDirty,
  promptProfile,
  rebuildReadableMirrors,
  refreshLocalModels,
  refreshModelAssignments,
  researchSettings,
  resetAppearancePreferences,
  resetContextEvidencePreferences,
  resetPromptOverride,
  retrySqliteMirrors,
  runAutomaticBackup,
  saveAppearancePreferences,
  saveAutoBackupPreferences,
  saveContextBudgetPreferences,
  savePromptOverride,
  saveResearchSettings,
  saveWritingPreferences,
  selectPromptTask,
  selectSettingsCategory,
  selectSettingsSection,
  selectTheme,
  selectedPromptEntry,
  selectedPromptTask,
  settingsSection,
  sqliteStorageStatus,
  themeChoice,
  themeError,
  useLocalModel,
  workspaceBackupResult
} = toRefs(workspace)

const setInterfaceFontSize = value => {
  interfaceFontSize.value = value
}
const settingsRoot = ref(null)
const settingsPaneRef = ref(null)
const searchInputRef = ref(null)

// 题材提示词工坊：页内直切起点 25 大类（男频 15 / 女频 10 + 220+ 细分类）并即时刷新四套提示词基线
const promptWorkshopChannel = ref('male')
watch(
  () => bookProfile.value?.genre,
  nextGenre => {
    if (nextGenre && genreCatalog.some(g => g.id === nextGenre)) {
      promptWorkshopChannel.value = channelForGenre(nextGenre)
    }
  },
  { immediate: true }
)

const promptChannelGenres = computed(() => genresForChannel(promptWorkshopChannel.value))
const promptGenreSubgenres = computed(() => subgenresForGenre(bookProfile.value?.genre || ''))
const promptLiveStrategy = computed(() =>
  genreStrategy(bookProfile.value?.genre || '', bookProfile.value?.subgenre || '')
)
const promptGenreSwitching = ref(false)

async function applyPromptWorkshopGenre(nextGenre, nextSubgenre = '') {
  if (!current.value || !bookProfile.value || promptGenreSwitching.value) return
  if (
    promptDraftDirty.value &&
    !window.confirm('当前任务提示词有未保存修改，切换题材将按新题材刷新提示词基线，是否继续？')
  ) {
    return
  }
  promptGenreSwitching.value = true
  try {
    bookProfile.value.genre = nextGenre
    const validSubs = subgenresForGenre(nextGenre).map(([label]) => label)
    bookProfile.value.subgenre = validSubs.includes(nextSubgenre) ? nextSubgenre : ''
    promptWorkshopChannel.value = channelForGenre(nextGenre)
    await workspace.saveBookProfile?.({ quiet: true })
    workspace.notifications?.success?.(
      `已切换题材为「${genreChannelLabel(nextGenre)} · ${nextGenre}${bookProfile.value.subgenre ? ` / ${bookProfile.value.subgenre}` : ''}」，四套阶段提示词已同步更新`
    )
  } finally {
    promptGenreSwitching.value = false
  }
}

function selectPromptWorkshopChannel(channelId) {
  if (promptWorkshopChannel.value === channelId) return
  promptWorkshopChannel.value = channelId
  const list = genresForChannel(channelId)
  if (list.length && !list.some(item => item.id === bookProfile.value?.genre)) {
    void applyPromptWorkshopGenre(list[0].id, '')
  }
}

function onPromptGenreSelectChange(event) {
  const nextGenre = String(event.target?.value || '').trim()
  if (!nextGenre) return
  void applyPromptWorkshopGenre(nextGenre, '')
}

function onPromptSubgenreSelectChange(event) {
  const nextSub = String(event.target?.value || '').trim()
  if (!bookProfile.value?.genre) return
  void applyPromptWorkshopGenre(bookProfile.value.genre, nextSub)
}

// 联网采风模型列表按需拉取
const researchModels = ref([])
const researchModelsLoading = ref(false)
const researchModelsLoaded = ref(false)
const researchModelsError = ref('')
const researchModelOptions = computed(() => {
  const fetched = [...new Set(researchModels.value.map(model => String(model ?? '').trim()).filter(Boolean))]
  const currentModel = String(researchSettings.value.model ?? '').trim()
  const options = fetched.map(model => ({ value: model, label: model }))
  if (currentModel && !fetched.includes(currentModel)) {
    options.push({ value: currentModel, label: `${currentModel}（当前已存）` })
  }
  return options
})
async function loadResearchModels() {
  if (researchModelsLoading.value) return
  researchModelsLoading.value = true
  researchModelsError.value = ''
  try {
    const result = await desktop.value.research.listModels({
      baseUrl: researchSettings.value.baseUrl,
      apiKey: researchSettings.value.apiKey || undefined
    })
    researchModels.value = Array.isArray(result?.models) ? result.models.filter(model => typeof model === 'string') : []
    researchModelsLoaded.value = true
    if (!researchModels.value.length) researchModelsError.value = '接口未返回可用的联网模型，请核对接口地址与密钥。'
  } catch (error) {
    researchModelsLoaded.value = false
    researchModelsError.value = error instanceof Error && error.message ? error.message : '读取联网模型列表失败，请稍后重试。'
  } finally {
    researchModelsLoading.value = false
  }
}
watch(
  () => settingsSection.value === 'advanced' && researchSettings.value.apiKeyConfigured,
  ready => {
    if (ready) void loadResearchModels()
  }
)

// 自动保存与历史版本节奏
const autosaveCheckpointSeconds = computed({
  get: () => Math.max(0.25, (Number(bookProfile.value.autosaveDelayMs) || 1_500) / 1_000),
  set: seconds => {
    bookProfile.value.autosaveDelayMs = Math.round(Math.min(60, Math.max(0.25, Number(seconds) || 1.5)) * 1_000)
  }
})
const autosaveVersionSeconds = computed({
  get: () => Math.max(1, Math.round((Number(bookProfile.value.autosaveMergeWindowMs) || 300_000) / 1_000)),
  set: seconds => {
    bookProfile.value.autosaveMergeWindowMs = Math.min(600, Math.max(1, Number(seconds) || 30)) * 1_000
  }
})

// 「AI 携带资料量」三档人话预设
const contextPresets = [
  {
    id: 'light-64k',
    title: '轻量省流（64K 窗口）',
    badge: '省费极速',
    summary: '每次仅携带当前章纲、核心出场人物与最近 2 章摘要，API 消耗最低、响应最快。',
    values: {
      modelContextLimit: 64_000,
      inputBudgetTokens: 48_000,
      outputReservePercent: 20,
      systemReserveTokens: 8_000,
      recentSummaryCount: 2
    }
  },
  {
    id: 'balanced-150k',
    title: '标准均衡（150K 窗口）',
    badge: '日常推荐',
    summary: '携带总纲/卷纲、相关设定与最近 3 章摘要，兼顾长篇连载一致性与生成速度。',
    values: {
      modelContextLimit: 150_000,
      inputBudgetTokens: 120_000,
      outputReservePercent: 25,
      systemReserveTokens: 10_000,
      recentSummaryCount: 3
    }
  },
  {
    id: 'deep-300k',
    title: '长篇深读（300K 窗口）',
    badge: '百万字长篇',
    summary: '携带大纲、设定、最近 5 章摘要与更多前文伏笔，适合大上下文模型（Gemini / Claude / DeepSeek）。',
    values: {
      modelContextLimit: 300_000,
      inputBudgetTokens: 240_000,
      outputReservePercent: 25,
      systemReserveTokens: 12_000,
      recentSummaryCount: 5
    }
  }
]

const activeContextPresetId = computed(() => {
  const pref = contextBudgetPreferences.value
  if (!pref) return ''
  const matched = contextPresets.find(
    p =>
      Number(pref.modelContextLimit) === p.values.modelContextLimit &&
      Number(pref.inputBudgetTokens) === p.values.inputBudgetTokens &&
      Number(pref.recentSummaryCount) === p.values.recentSummaryCount
  )
  return matched ? matched.id : 'custom'
})

function applyContextPreset(preset) {
  Object.assign(contextBudgetPreferences.value, preset.values)
}

// 分类标签、双标签作用域（「通用设置」 vs 「当前作品设置」）与卡片级实时检索
const BOOK_ONLY_SECTIONS = new Set(['routing', 'context', 'writing', 'prompts'])
const GLOBAL_ONLY_SECTIONS = new Set(['appearance', 'connection', 'local-models', 'advanced'])

const activeScope = ref(BOOK_ONLY_SECTIONS.has(settingsSection.value) ? 'book' : 'global')
const settingsSectionTabs = computed(() => tabsForSettingsCategory(activeSettingsCategory.value.id))
const scopedSectionTabs = computed(() =>
  settingsSectionTabs.value.filter(tab => sectionMatchesScope(tab.id, activeScope.value))
)
const currentSectionMeta = computed(
  () => settingsSections.find(s => s.id === settingsSection.value) || settingsSections[0]
)
const currentSectionDisplayLabel = computed(() => {
  if (settingsSection.value === 'project') {
    return activeScope.value === 'global' ? '恢复备份到书架' : '本书存储与备份'
  }
  return currentSectionMeta.value.label
})
const isAdvancedSection = computed(() => settingsSection.value === 'advanced')

const settingsFilterQuery = ref('')
const isSearching = computed(() => settingsFilterQuery.value.trim().length > 0)
const allSearchHits = computed(() => (isSearching.value ? searchSettingsCards(settingsFilterQuery.value) : []))
const globalSearchHits = computed(() => allSearchHits.value.filter(card => card.scope === 'global'))
const bookSearchHits = computed(() => allSearchHits.value.filter(card => card.scope === 'book'))
const activeScopeHits = computed(() =>
  activeScope.value === 'global' ? globalSearchHits.value : bookSearchHits.value
)
const currentSectionHits = computed(() =>
  activeScopeHits.value.filter(card => card.sectionId === settingsSection.value)
)
const currentSectionMatchedTestIds = computed(() => new Set(currentSectionHits.value.map(card => card.testId)))

function isCardVisible(testId) {
  if (!isSearching.value) return true
  if (!currentSectionHits.value.length) return false
  return currentSectionMatchedTestIds.value.has(testId)
}

const anyVisualCardVisible = computed(
  () =>
    !isSearching.value ||
    isCardVisible('appearance-backdrop-settings') ||
    isCardVisible('appearance-motion-settings') ||
    isCardVisible('appearance-button-hover-settings') ||
    isCardVisible('appearance-accent-settings') ||
    isCardVisible('appearance-file-settings')
)

const categoryIcons = {
  common: 'palette',
  ai: 'wand',
  writing: 'file-md',
  data: 'database',
  advanced: 'settings'
}

function leafLabelForScope(leaf) {
  if (leaf.id === 'project') {
    return activeScope.value === 'global' ? '恢复备份到书架' : '本书存储与备份'
  }
  return leaf.label
}

function leafHitCount(sectionId) {
  if (!isSearching.value) return 0
  return activeScopeHits.value.filter(card => card.sectionId === sectionId).length
}

function tabsOfCategory(categoryId) {
  const leaves = tabsForSettingsCategory(categoryId).filter(leaf => sectionMatchesScope(leaf.id, activeScope.value))
  if (!isSearching.value) return leaves
  return leaves.filter(leaf => leafHitCount(leaf.id) > 0)
}

const visibleCategories = computed(() =>
  settingsCategories.filter(category => tabsOfCategory(category.id).length > 0)
)

function scrollPaneToTop() {
  if (settingsPaneRef.value) settingsPaneRef.value.scrollTop = 0
}

function invokeSelectSection(sectionId) {
  return workspace.selectSettingsSection(sectionId)
}

function invokeSelectCategory(categoryId) {
  return workspace.selectSettingsCategory(categoryId)
}

function switchSettingsScope(nextScope) {
  activeScope.value = nextScope
  if (isSearching.value) {
    const targetHits = nextScope === 'global' ? globalSearchHits.value : bookSearchHits.value
    if (targetHits.length && !targetHits.some(hit => hit.sectionId === settingsSection.value)) {
      void invokeSelectSection(targetHits[0].sectionId)
    }
    scrollPaneToTop()
    return
  }
  if (!sectionMatchesScope(settingsSection.value, nextScope)) {
    void invokeSelectSection(defaultSectionForScope(nextScope, settingsSection.value))
  }
  scrollPaneToTop()
}

function handleSearchEscape(event) {
  if (settingsFilterQuery.value) {
    event.stopPropagation()
    event.preventDefault()
    settingsFilterQuery.value = ''
  }
}

function clearSettingsSearch() {
  settingsFilterQuery.value = ''
  searchInputRef.value?.focus()
}

function selectTocCategory(categoryId) {
  const leaves = tabsOfCategory(categoryId)
  if (leaves.length) {
    void invokeSelectSection(leaves[0].id)
  } else {
    void invokeSelectCategory(categoryId)
  }
  scrollPaneToTop()
}

function selectTocLeaf(sectionId) {
  void invokeSelectSection(sectionId)
  scrollPaneToTop()
}

watch(
  () => settingsSection.value,
  nextId => {
    if (BOOK_ONLY_SECTIONS.has(nextId)) {
      activeScope.value = 'book'
    } else if (GLOBAL_ONLY_SECTIONS.has(nextId)) {
      activeScope.value = 'global'
    }
  }
)

watch(settingsFilterQuery, raw => {
  const q = raw.trim()
  if (!q) return
  if (activeScope.value === 'global' && !globalSearchHits.value.length && bookSearchHits.value.length) {
    activeScope.value = 'book'
  } else if (activeScope.value === 'book' && !bookSearchHits.value.length && globalSearchHits.value.length) {
    activeScope.value = 'global'
  }
  const hits = activeScope.value === 'global' ? globalSearchHits.value : bookSearchHits.value
  if (hits.length && !hits.some(hit => hit.sectionId === settingsSection.value)) {
    void invokeSelectSection(hits[0].sectionId)
  }
  scrollPaneToTop()
})
</script>

<template>
  <div
    ref="settingsRoot"
    class="settings-editor settings-page vsc-settings-workbench"
    :class="{ 'model-settings-page': settingsSection === 'connection' || settingsSection === 'routing' }"
  >
    <!-- Top VS Code Pinned Search & Scope Tabs Header -->
    <header class="vsc-settings-header">
      <div class="vsc-settings-search-bar">
        <WorkbenchIcon name="search" :size="14" />
        <input
          ref="searchInputRef"
          v-model="settingsFilterQuery"
          type="text"
          class="vsc-bare-search-input"
          aria-label="搜索设置项"
          data-testid="settings-window-search"
          placeholder="搜索设置（如：主题、壁纸、字号、音效、API 接口、模型商店、语音、MCP、自动保存、备份）…"
          @keydown.escape="handleSearchEscape"
        />
        <span v-if="isSearching" class="vsc-search-count" data-testid="settings-search-total-count">
          找到 {{ allSearchHits.length }} 项
        </span>
        <button
          v-if="settingsFilterQuery"
          type="button"
          class="vsc-settings-clear-btn"
          aria-label="清空设置搜索"
          data-testid="settings-search-clear"
          @click="clearSettingsSearch"
        >
          <WorkbenchIcon name="close" :size="12" />
          <span>清空</span>
        </button>
      </div>

      <div class="vsc-settings-scope-bar">
        <div class="vsc-scope-tablist" role="tablist" aria-label="设置作用范围">
          <button
            type="button"
            role="tab"
            class="vsc-scope-tab"
            :class="{ active: activeScope === 'global' }"
            :aria-selected="activeScope === 'global'"
            data-testid="settings-scope-tab-global"
            @click="switchSettingsScope('global')"
          >
            <WorkbenchIcon name="globe" :size="13" />
            <span class="vsc-scope-tab-title">通用设置</span>
            <small class="vsc-scope-tab-sub">所有作品生效</small>
            <em v-if="isSearching" class="vsc-scope-count">{{ globalSearchHits.length }}</em>
          </button>

          <button
            type="button"
            role="tab"
            class="vsc-scope-tab"
            :class="{ active: activeScope === 'book' }"
            :aria-selected="activeScope === 'book'"
            data-testid="settings-scope-tab-book"
            @click="switchSettingsScope('book')"
          >
            <WorkbenchIcon :name="current ? 'file-md' : 'shelf'" :size="13" />
            <span class="vsc-scope-tab-title">当前作品设置</span>
            <small class="vsc-scope-tab-sub">{{ current ? `《${current.title}》` : '未打开作品' }}</small>
            <em v-if="isSearching" class="vsc-scope-count">{{ bookSearchHits.length }}</em>
          </button>
        </div>

        <span class="vsc-scope-explain" data-testid="settings-scope-explanation">
          {{
            activeScope === 'global'
              ? '保存在本机软件中，对书架和所有作品统一生效'
              : current
                ? `仅保存在《${current.title}》内，不会影响其他小说`
                : '打开任意作品后，可单独配置该作品的模型、提示词与备份'
          }}
        </span>
      </div>
    </header>

    <!-- VS Code Two-Column Settings Layout: Pinned Left TOC Tree + Independent Scrollable Right Pane -->
    <div class="vsc-settings-body">
      <aside class="vsc-settings-toc" aria-label="设置目录">
        <nav class="settings-category-navigation vsc-toc-tree" aria-label="设置分类">
          <div v-for="category in visibleCategories" :key="category.id" class="vsc-toc-group">
            <button
              type="button"
              class="vsc-toc-cat-btn"
              :class="{ selected: activeSettingsCategory.id === category.id }"
              :aria-current="activeSettingsCategory.id === category.id ? 'page' : undefined"
              :data-testid="`settings-category-${category.id}`"
              @click="selectTocCategory(category.id)"
            >
              <WorkbenchIcon :name="categoryIcons[category.id] || 'settings'" :size="13" />
              <span>{{ category.label }}</span>
            </button>

            <div class="vsc-toc-leaves">
              <button
                v-for="leaf in tabsOfCategory(category.id)"
                :key="leaf.id"
                type="button"
                class="vsc-toc-leaf-btn"
                :class="{ active: settingsSection === leaf.id }"
                :data-testid="`settings-toc-leaf-${leaf.id}`"
                @click="selectTocLeaf(leaf.id)"
              >
                <span>{{ leafLabelForScope(leaf) }}</span>
                <em v-if="isSearching" class="vsc-toc-hit-count">{{ leafHitCount(leaf.id) }}</em>
              </button>
            </div>
          </div>

          <p v-if="isSearching && !visibleCategories.length" class="vsc-toc-empty">
            当前作用范围无匹配项
          </p>
        </nav>
      </aside>

      <div ref="settingsPaneRef" class="vsc-settings-pane">
        <!-- Empty Search Result State -->
        <section v-if="isSearching && !activeScopeHits.length" class="settings-section settings-page-section vsc-empty-search-card" data-testid="settings-search-empty">
          <b>在「{{ activeScope === 'global' ? '通用设置' : '当前作品设置' }}」中没有找到与“{{ settingsFilterQuery.trim() }}”匹配的项</b>
          <p v-if="activeScope === 'global' && bookSearchHits.length">
            在「当前作品设置」中找到了 {{ bookSearchHits.length }} 项相关设置。
          </p>
          <p v-else-if="activeScope === 'book' && globalSearchHits.length">
            在「通用设置」中找到了 {{ globalSearchHits.length }} 项相关设置。
          </p>
          <p v-else>可尝试搜索关键词：主题、壁纸、字号、音效、API 接口、模型商店、语音、MCP、自动保存、提示词、导出。</p>
          <div class="vsc-inline-actions">
            <button
              v-if="activeScope === 'global' && bookSearchHits.length"
              type="button"
              class="control-button primary"
              @click="switchSettingsScope('book')"
            >
              查看当前作品设置中的 {{ bookSearchHits.length }} 项匹配
            </button>
            <button
              v-else-if="activeScope === 'book' && globalSearchHits.length"
              type="button"
              class="control-button primary"
              @click="switchSettingsScope('global')"
            >
              查看通用设置中的 {{ globalSearchHits.length }} 项匹配
            </button>
            <button type="button" class="control-button secondary" @click="clearSettingsSearch">清空搜索词</button>
          </div>
        </section>

        <template v-else>
          <!-- Section Breadcrumb & Scoped Category Subtabs -->
          <div class="vsc-pane-heading">
            <div class="vsc-pane-breadcrumb">
              <span class="vsc-crumb-cat">{{ activeSettingsCategory.label }}</span>
              <span class="vsc-crumb-sep" aria-hidden="true">/</span>
              <h2>{{ currentSectionDisplayLabel }}</h2>
              <span v-if="activeScope === 'book'" class="vsc-crumb-badge">
                {{ current ? `仅《${current.title}》生效` : '单部作品专属' }}
              </span>
              <span v-else class="vsc-crumb-badge global">所有作品通用</span>
            </div>

            <div
              v-if="scopedSectionTabs.length > 1"
              class="settings-section-tabs vsc-settings-subtabs"
              role="tablist"
              :aria-label="`${activeSettingsCategory.label}设置子页`"
            >
              <button
                v-for="tab in scopedSectionTabs"
                :key="tab.id"
                type="button"
                role="tab"
                class="settings-section-tab vsc-settings-subtab"
                :class="{ active: settingsSection === tab.id }"
                :aria-selected="settingsSection === tab.id"
                :data-testid="`settings-section-tab-${tab.id}`"
                @click="selectTocLeaf(tab.id)"
              >
                {{ tab.label }}
              </button>
            </div>
          </div>

          <div v-if="isSearching && currentSectionHits.length" class="vsc-active-filter-banner" data-testid="settings-active-filter-banner">
            <span>已为你过滤出本页匹配的 <b>{{ currentSectionHits.length }}</b> 项设置（搜索：“{{ settingsFilterQuery.trim() }}”）</span>
            <button type="button" class="control-button secondary" @click="clearSettingsSearch">显示本页全部设置</button>
          </div>

          <!-- 1. 外观与画面 (Global) -->
          <template v-if="settingsSection === 'appearance'">
            <section
              v-show="!isSearching || isCardVisible('appearance-toolbar-card')"
              class="settings-section settings-page-section appearance-section vsc-compact-toolbar-card"
              data-testid="appearance-toolbar-card"
            >
              <div class="vsc-inline-bar">
                <div>
                  <b>外观偏好管理</b>
                  <small>主题配色、自定义背景壁纸、历史皮肤 CSS 与写作排版实时生效并保存在本机，所有作品共用。</small>
                </div>
                <div class="vsc-inline-actions">
                  <button class="control-button secondary" type="button" @click="resetAppearancePreferences">恢复默认外观</button>
                  <button class="control-button primary save-action" type="button" @click="saveAppearancePreferences(true)">
                    <StudioIcon name="save" :size="15" />保存外观设置
                  </button>
                </div>
              </div>
            </section>

            <ThemeSelector v-show="isCardVisible('theme-settings')" :model-value="themeChoice" :error="themeError" @update:model-value="selectTheme" />
            <div
              v-show="anyVisualCardVisible"
              class="vsc-visual-filter-host"
              :data-hide-backdrop="!isCardVisible('appearance-backdrop-settings') || undefined"
              :data-hide-motion="!isCardVisible('appearance-motion-settings') || undefined"
              :data-hide-hover="!isCardVisible('appearance-button-hover-settings') || undefined"
              :data-hide-accent="!isCardVisible('appearance-accent-settings') || undefined"
              :data-hide-file="!isCardVisible('appearance-file-settings') || undefined"
            >
              <AppearanceVisualSettings :theme="themeChoice" @update:theme="selectTheme" @save="saveAppearancePreferences(false)" />
            </div>
            <AppearanceReadingSettings
              v-show="isCardVisible('appearance-reading-settings')"
              :interface-font-size="interfaceFontSize"
              @update:interface-font-size="setInterfaceFontSize"
              @save="saveAppearancePreferences(false)"
            />
            <SoundPreferences v-show="isCardVisible('sound-preferences')" />

            <section
              v-show="isCardVisible('appearance-sidebar-width-card')"
              class="settings-section settings-page-section appearance-section"
              data-testid="appearance-sidebar-width-card"
            >
              <header>
                <div>
                  <b>侧边栏默认宽度</b>
                  <small>也可在工作台中直接拖拽左右分栏边缘实时调整。</small>
                </div>
              </header>
            <div class="appearance-sliders">
              <label>
                <span><b>左侧资源管理器宽度</b><small>{{ Math.round(explorerWidth || 256) }} px</small></span>
                <input
                  v-assist-field="{
                    id: 'AppShell.explorerWidth',
                    read: () => explorerWidth,
                    write: value => {
                      explorerWidth = Number(value)
                      saveAppearancePreferences(false)
                    }
                  }"
                  v-model.number="explorerWidth"
                  type="range"
                  min="200"
                  max="420"
                  step="4"
                  @change="saveAppearancePreferences(false)"
                />
              </label>
              <label>
                <span><b>右侧 AI 助手栏宽度</b><small>{{ Math.round(assistantWidth || 380) }} px</small></span>
                <input
                  v-assist-field="{
                    id: 'AppShell.assistantWidth',
                    read: () => assistantWidth,
                    write: value => {
                      assistantWidth = Number(value)
                      saveAppearancePreferences(false)
                    }
                  }"
                  v-model.number="assistantWidth"
                  type="range"
                  min="280"
                  max="720"
                  step="4"
                  @change="saveAppearancePreferences(false)"
                />
              </label>
            </div>
          </section>
        </template>

        <!-- 2. API 接口 & 本书模型 -->
        <ModelConnectionsSettings
          v-if="settingsSection === 'connection' || settingsSection === 'routing'"
          :key="(current?.id || 'bookshelf') + ':' + settingsSection"
          :local-api="desktop.localModels"
          :api="desktop.modelConnections"
          :book-available="Boolean(current)"
          :page="settingsSection"
          :embedded="Boolean(current)"
          :return-label="modelReturnLabel"
          @dirty="modelSettingsDirty = $event"
          @changed="refreshModelAssignments"
          @navigate="selectSettingsSection"
          @return="returnFromModelSettings"
        />

        <!-- 3. 在线模型商店 (Live Website Hub) -->
        <LocalModelStore
          v-if="settingsSection === 'local-models'"
          :api="desktop.localModels"
          :settings="ai"
          :busy="busy"
          @use="useLocalModel"
          @changed="refreshLocalModels"
        />

        <!-- 4. AI 携带资料量 (原上下文预算：三档人话卡片 + 高级折叠) -->
        <section
          v-if="settingsSection === 'context'"
          class="settings-section settings-page-section"
          data-testid="settings-page-context-budget"
        >
          <template v-if="!current">
            <div class="vsc-bookshelf-scope-card" data-testid="context-bookshelf-scope-hint">
              <b>当前尚未打开作品（位于书架页）</b>
              <p>「AI 携带资料量」属于单部小说专属设置，用于按该书篇幅决定每次让 AI 写章节时自动附带多少前文摘要与人物设定。从书架进入任意一部作品后即可配置。</p>
              <button type="button" class="control-button primary" @click="switchSettingsScope('global')">切回「通用设置」配置 API 接口与默认模型</button>
            </div>
          </template>

          <template v-else>
            <header>
              <div>
                <b>每次让 AI 写作或审稿时，自动附带多少前文和设定资料？</b>
                <small>点选下方任一档位即可自动配好上下文窗口；资料超出上限时会明确提醒，绝不悄悄截断关键设定。</small>
              </div>
            </header>

            <div class="vsc-preset-grid" role="radiogroup" aria-label="AI 携带资料量档位">
              <button
                v-for="preset in contextPresets"
                :key="preset.id"
                type="button"
                class="vsc-preset-card"
                :class="{ selected: activeContextPresetId === preset.id }"
                :aria-checked="activeContextPresetId === preset.id"
                role="radio"
                :data-testid="`context-preset-${preset.id}`"
                @click="applyContextPreset(preset)"
              >
                <div class="vsc-preset-card-top">
                  <b>{{ preset.title }}</b>
                  <span class="vsc-preset-tag">{{ preset.badge }}</span>
                </div>
                <p>{{ preset.summary }}</p>
              </button>
            </div>

            <div class="vsc-setting-rows">
              <div class="vsc-setting-row">
                <div class="vsc-setting-copy">
                  <b>事实变动提醒范围</b>
                  <small>控制审校时提示哪些角色状态或设定变化；明显前后矛盾始终提示。</small>
                </div>
                <select
                  v-assist-field="{
                    id: 'AppShell.contextBudgetPreferences.minimumFactImportance',
                    read: () => contextBudgetPreferences.minimumFactImportance,
                    write: value => {
                      contextBudgetPreferences.minimumFactImportance = String(value)
                    },
                    identity: () => contextBudgetPreferences
                  }"
                  v-model="contextBudgetPreferences.minimumFactImportance"
                  data-testid="fact-review-minimum-importance"
                >
                  <option value="high">仅提醒重大剧情/设定变化</option>
                  <option value="medium">提醒重大与常规变化（推荐）</option>
                  <option value="low">显示全部细微变化</option>
                </select>
              </div>

              <label class="vsc-setting-row">
                <div class="vsc-setting-copy">
                  <b>自动收起未变化的重复事实</b>
                  <small>与已确认设定一致的内容不再重复弹窗打扰。</small>
                </div>
                <span class="vsc-switch-inline">
                  <input
                    v-assist-field="{
                      id: 'AppShell.contextBudgetPreferences.showFactConfirmations',
                      read: () => contextBudgetPreferences.showFactConfirmations,
                      write: value => {
                        contextBudgetPreferences.showFactConfirmations = Boolean(value)
                      },
                      identity: () => contextBudgetPreferences
                    }"
                    v-model="contextBudgetPreferences.showFactConfirmations"
                    type="checkbox"
                    data-testid="show-fact-confirmations"
                  />
                  <span>{{ contextBudgetPreferences.showFactConfirmations ? '显示未变化事实' : '自动收起重复项（推荐）' }}</span>
                </span>
              </label>

              <label class="vsc-setting-row">
                <div class="vsc-setting-copy">
                  <b>发送给 AI 前先预览本次携带资料清单</b>
                  <small>开启后，点击发送会先列出本次附带的大纲、设定与前文摘要，确认后再真正调用模型。</small>
                </div>
                <span class="vsc-switch-inline">
                  <input
                    v-model="contextBudgetPreferences.alwaysConfirmBeforeSend"
                    type="checkbox"
                    data-testid="always-confirm-ai-context"
                  />
                  <span>{{ contextBudgetPreferences.alwaysConfirmBeforeSend ? '每次发送前预览' : '直接发送（可在底栏查看账本）' }}</span>
                </span>
              </label>
            </div>

            <details class="vsc-advanced-fold" data-testid="context-advanced-fold">
              <summary>
                高级 Token 参数微调
                <span v-if="activeContextPresetId === 'custom'">（当前为自定义数值）</span>
              </summary>
              <div class="settings-form field-grid context-budget-form">
                <label>
                  <span>模型上下文总窗口 (tokens)</span>
                  <input
                    v-assist-field="{
                      id: 'AppShell.contextBudgetPreferences.modelContextLimit',
                      read: () => contextBudgetPreferences.modelContextLimit,
                      write: value => {
                        contextBudgetPreferences.modelContextLimit = Number(value)
                      },
                      identity: () => contextBudgetPreferences
                    }"
                    v-model.number="contextBudgetPreferences.modelContextLimit"
                    type="number"
                    min="16000"
                    max="2000000"
                    step="1000"
                    data-testid="context-model-limit"
                  />
                </label>
                <label>
                  <span>作品资料输入上限 (tokens)</span>
                  <input
                    v-assist-field="{
                      id: 'AppShell.contextBudgetPreferences.inputBudgetTokens',
                      read: () => contextBudgetPreferences.inputBudgetTokens,
                      write: value => {
                        contextBudgetPreferences.inputBudgetTokens = Number(value)
                      },
                      identity: () => contextBudgetPreferences
                    }"
                    v-model.number="contextBudgetPreferences.inputBudgetTokens"
                    type="number"
                    min="4000"
                    max="1000000"
                    step="1000"
                    data-testid="context-input-budget"
                  />
                </label>
                <label>
                  <span>模型输出预留比例 (%)</span>
                  <input
                    v-assist-field="{
                      id: 'AppShell.contextBudgetPreferences.outputReservePercent',
                      read: () => contextBudgetPreferences.outputReservePercent,
                      write: value => {
                        contextBudgetPreferences.outputReservePercent = Number(value)
                      },
                      identity: () => contextBudgetPreferences
                    }"
                    v-model.number="contextBudgetPreferences.outputReservePercent"
                    type="number"
                    min="10"
                    max="60"
                    step="1"
                    data-testid="context-output-reserve"
                  />
                </label>
                <label>
                  <span>系统提示词预留 (tokens)</span>
                  <input
                    v-assist-field="{
                      id: 'AppShell.contextBudgetPreferences.systemReserveTokens',
                      read: () => contextBudgetPreferences.systemReserveTokens,
                      write: value => {
                        contextBudgetPreferences.systemReserveTokens = Number(value)
                      },
                      identity: () => contextBudgetPreferences
                    }"
                    v-model.number="contextBudgetPreferences.systemReserveTokens"
                    type="number"
                    min="1000"
                    max="100000"
                    step="1000"
                    data-testid="context-system-reserve"
                  />
                </label>
                <label>
                  <span>自动携带近期章节摘要数 (章)</span>
                  <input
                    v-assist-field="{
                      id: 'AppShell.contextBudgetPreferences.recentSummaryCount',
                      read: () => contextBudgetPreferences.recentSummaryCount,
                      write: value => {
                        contextBudgetPreferences.recentSummaryCount = Number(value)
                      },
                      identity: () => contextBudgetPreferences
                    }"
                    v-model.number="contextBudgetPreferences.recentSummaryCount"
                    type="number"
                    min="2"
                    max="5"
                    step="1"
                    data-testid="context-recent-summary-count"
                  />
                </label>
                <label>
                  <span>结构化格式自动修复次数</span>
                  <select
                    v-assist-field="{
                      id: 'AppShell.contextBudgetPreferences.structuredRepairAttempts',
                      read: () => contextBudgetPreferences.structuredRepairAttempts,
                      write: value => {
                        contextBudgetPreferences.structuredRepairAttempts = Number(value)
                      },
                      identity: () => contextBudgetPreferences
                    }"
                    v-model.number="contextBudgetPreferences.structuredRepairAttempts"
                    data-testid="structured-repair-attempts"
                  >
                    <option :value="0">不自动修复</option>
                    <option :value="1">自动修复 1 次（推荐）</option>
                    <option :value="2">自动修复 2 次</option>
                    <option :value="3">自动修复 3 次</option>
                  </select>
                </label>
              </div>
            </details>

            <footer class="vsc-section-footer">
              <small>已手动固定或排除的参考资料可一键恢复为自动选取。</small>
              <div class="vsc-inline-actions">
                <button
                  class="control-button secondary"
                  type="button"
                  :disabled="busy || (!contextBudgetPreferences.pinnedEvidenceKeys.length && !contextBudgetPreferences.excludedEvidenceKeys.length)"
                  @click="resetContextEvidencePreferences"
                >
                  恢复自动选资料
                </button>
                <button class="control-button primary save-action" type="button" :disabled="busy" @click="saveContextBudgetPreferences">
                  <StudioIcon name="save" :size="15" />保存资料范围设置
                </button>
              </div>
            </footer>
          </template>
        </section>

        <!-- 5. 写作偏好 & 自动保存 (Book-scoped) -->
        <template v-if="settingsSection === 'writing'">
          <section v-if="!current" class="settings-section settings-page-section" data-testid="settings-page-writing-preferences">
            <div class="vsc-bookshelf-scope-card">
              <b>当前尚未打开作品（位于书架页）</b>
              <p>每部小说的叙事展开节奏、事实审校强度与自动保存时间间隔均为该作品独立保存。请先从书架打开一部作品，或切回「通用设置」调整软件外观与模型接口。</p>
              <button type="button" class="control-button primary" @click="switchSettingsScope('global')">切换到「通用设置」</button>
            </div>
          </section>

          <template v-else>
            <section
              v-show="isCardVisible('settings-page-writing-preferences')"
              class="settings-section settings-page-section writing-preferences"
              data-testid="settings-page-writing-preferences"
            >
              <header>
                <div>
                  <b>AI 正文叙事与审校偏好</b>
                  <small>仅影响本书之后新生成的候选稿，不会自动改写已保存章节。</small>
                </div>
              </header>

              <div class="vsc-setting-group">
                <span class="vsc-group-label">正文叙事展开风格</span>
                <div class="writing-preference-options vsc-radio-cards" role="radiogroup" aria-label="正文展开方式">
                  <label :class="{ selected: bookProfile.proseExpansionMode === 'web-serial' }">
                    <input
                      v-assist-field="{
                        id: 'AppShell.bookProfile.proseExpansionMode',
                        read: () => bookProfile.proseExpansionMode,
                        write: value => {
                          bookProfile.proseExpansionMode = String(value)
                        },
                        identity: () => bookProfile
                      }"
                      v-model="bookProfile.proseExpansionMode"
                      type="radio"
                      value="web-serial"
                    />
                    <span><b>网文连载展开（推荐）</b><small>对话互动、情绪反应与场面细节更丰富，贴合网文阅读节奏。</small></span>
                  </label>
                  <label :class="{ selected: bookProfile.proseExpansionMode === 'balanced' }">
                    <input
                      v-assist-field="{
                        id: 'AppShell.bookProfile.proseExpansionMode',
                        read: () => bookProfile.proseExpansionMode,
                        write: value => {
                          bookProfile.proseExpansionMode = String(value)
                        },
                        identity: () => bookProfile
                      }"
                      v-model="bookProfile.proseExpansionMode"
                      type="radio"
                      value="balanced"
                    />
                    <span><b>均衡叙事</b><small>对白、动作、环境与心理描写保持均衡，不刻意拉长对话。</small></span>
                  </label>
                  <label :class="{ selected: bookProfile.proseExpansionMode === 'compact' }">
                    <input
                      v-assist-field="{
                        id: 'AppShell.bookProfile.proseExpansionMode',
                        read: () => bookProfile.proseExpansionMode,
                        write: value => {
                          bookProfile.proseExpansionMode = String(value)
                        },
                        identity: () => bookProfile
                      }"
                      v-model="bookProfile.proseExpansionMode"
                      type="radio"
                      value="compact"
                    />
                    <span><b>紧凑推进</b><small>高密度推进核心剧情与冲突，适合快节奏高潮章节。</small></span>
                  </label>
                </div>
              </div>

              <div class="vsc-setting-group">
                <span class="vsc-group-label">一致性审校严格度</span>
                <div class="writing-preference-options vsc-radio-cards two-cols" role="radiogroup" aria-label="事实审校强度">
                  <label :class="{ selected: bookProfile.reviewStrictness === 'balanced' }">
                    <input
                      v-assist-field="{
                        id: 'AppShell.bookProfile.reviewStrictness',
                        read: () => bookProfile.reviewStrictness,
                        write: value => {
                          bookProfile.reviewStrictness = String(value)
                        },
                        identity: () => bookProfile
                      }"
                      v-model="bookProfile.reviewStrictness"
                      type="radio"
                      value="balanced"
                    />
                    <span><b>标准平衡审校（推荐）</b><small>重点核对人物身份、境界战力、关键道具与已确立的世界规则。</small></span>
                  </label>
                  <label :class="{ selected: bookProfile.reviewStrictness === 'strict' }">
                    <input
                      v-assist-field="{
                        id: 'AppShell.bookProfile.reviewStrictness',
                        read: () => bookProfile.reviewStrictness,
                        write: value => {
                          bookProfile.reviewStrictness = String(value)
                        },
                        identity: () => bookProfile
                      }"
                      v-model="bookProfile.reviewStrictness"
                      type="radio"
                      value="strict"
                    />
                    <span><b>严密设定审校</b><small>额外逐条比对时间线细节、资源账本与精密设定（适合硬核推理/设定流）。</small></span>
                  </label>
                </div>
              </div>

              <footer class="vsc-section-footer">
                <small>
                  当前生效：{{
                    bookProfile.proseExpansionMode === 'web-serial'
                      ? '网文连载展开'
                      : bookProfile.proseExpansionMode === 'balanced'
                        ? '均衡叙事'
                        : '紧凑推进'
                  }}
                  · {{ bookProfile.reviewStrictness === 'balanced' ? '标准平衡审校' : '严密设定审校' }}
                </small>
                <button
                  class="control-button primary save-action"
                  type="button"
                  :disabled="busy"
                  data-testid="save-writing-preferences"
                  @click="saveWritingPreferences"
                >
                  <StudioIcon name="save" :size="15" />保存写作偏好
                </button>
              </footer>
            </section>

            <section
              v-show="isCardVisible('settings-page-autosave-preferences')"
              class="settings-section settings-page-section writing-preferences autosave-preferences"
              data-testid="settings-page-autosave-preferences"
            >
              <header>
                <div>
                  <b>自动保存与历史版本节奏</b>
                  <small>控制停笔自动存草稿与记录历史快照的间隔。</small>
                </div>
              </header>

              <div class="vsc-setting-rows">
                <label class="vsc-setting-row">
                  <div class="vsc-setting-copy">
                    <b>启用正文自动保存</b>
                    <small>开启后停笔自动写入防丢草稿，并按下方间隔生成可回退的历史版本。</small>
                  </div>
                  <span class="vsc-switch-inline">
                    <input
                      v-assist-field="{
                        id: 'definition.bookProfile.autosaveEnabled',
                        read: () => bookProfile.autosaveEnabled,
                        write: value => {
                          bookProfile.autosaveEnabled = Boolean(value)
                        },
                        identity: () => bookProfile
                      }"
                      v-model="bookProfile.autosaveEnabled"
                      data-testid="book-autosave-enabled"
                      type="checkbox"
                    />
                    <span>{{ bookProfile.autosaveEnabled ? '已开启' : '仅手动保存' }}</span>
                  </span>
                </label>

                <label class="vsc-setting-row">
                  <div class="vsc-setting-copy">
                    <b>防丢草稿停笔等待（秒）</b>
                    <small>停笔达到该秒数即更新防丢草稿，不产生多余历史版本。</small>
                  </div>
                  <input
                    v-assist-field="{
                      id: 'definition.autosaveCheckpointDelaySeconds',
                      read: () => autosaveCheckpointSeconds,
                      write: value => {
                        autosaveCheckpointSeconds = Number(value)
                      }
                    }"
                    v-model.number="autosaveCheckpointSeconds"
                    data-testid="book-autosave-delay"
                    type="number"
                    min="0.25"
                    max="60"
                    step="0.25"
                    :disabled="!bookProfile.autosaveEnabled"
                  />
                </label>

                <label class="vsc-setting-row">
                  <div class="vsc-setting-copy">
                    <b>生成历史版本间隔（秒）</b>
                    <small>连续写作停止达到该秒数后记录一条正式历史快照；手动保存和切章也会立即留痕。</small>
                  </div>
                  <input
                    v-assist-field="{
                      id: 'definition.autosaveVersionIdleSeconds',
                      read: () => autosaveVersionSeconds,
                      write: value => {
                        autosaveVersionSeconds = Number(value)
                      }
                    }"
                    v-model.number="autosaveVersionSeconds"
                    data-testid="book-autosave-merge-window"
                    type="number"
                    min="1"
                    max="600"
                    step="1"
                    :disabled="!bookProfile.autosaveEnabled"
                  />
                </label>
              </div>

              <footer class="vsc-section-footer">
                <small>
                  {{
                    bookProfile.autosaveEnabled
                      ? `停笔 ${autosaveCheckpointSeconds} 秒存草稿 · ${autosaveVersionSeconds} 秒生成历史版本`
                      : '已设为手动保存模式'
                  }}
                </small>
                <button
                  class="control-button primary save-action"
                  type="button"
                  :disabled="busy"
                  data-testid="save-autosave-preferences"
                  @click="saveWritingPreferences"
                >
                  <StudioIcon name="save" :size="15" />保存自动保存设置
                </button>
              </footer>
            </section>
          </template>
        </template>

        <!-- 6. 题材提示词工坊 (Book-scoped) -->
        <template v-if="settingsSection === 'prompts'">
          <section v-if="!current" class="settings-section settings-page-section">
            <div class="vsc-bookshelf-scope-card">
              <b>当前尚未打开作品（位于书架页）</b>
              <p>每部作品可按起点男频（玄幻、仙侠、都市、历史、科幻、悬疑、诸天无限等 15 类）与女频（古代言情、仙侠奇缘、现代言情、玄幻言情、科幻空间等 10 类）定制独立的谋篇、章纲、正文与审校提示词，互不干扰。从书架进入任意作品后即可编辑。</p>
              <button type="button" class="control-button primary" @click="switchSettingsScope('global')">切换到「通用设置」</button>
            </div>
          </section>

          <section
            v-else
            class="settings-section settings-page-section prompt-workshop"
            data-testid="prompt-workshop"
          >
            <header class="vsc-inline-bar">
              <div>
                <b>题材提示词工坊（当前题材：{{ genreCatalog.some(g => g.id === bookProfile?.genre) ? `${genreChannelLabel(bookProfile.genre)} · ` : '' }}{{ promptProfile?.genreLabel || bookProfile?.genre || '待选定题材' }}）</b>
                <small>切换起点 25 大类与细分类后，立即刷新本书总纲、章纲、正文与审校四套提示词基线。</small>
              </div>
              <span v-if="selectedPromptEntry" class="vsc-crumb-badge">{{ selectedPromptEntry.customized ? '本书已自定义' : '使用内置题材基线' }}</span>
            </header>

            <!-- 页内起点 25 大类（男频 15 / 女频 10 + 细分类）直切栏 -->
            <div class="vsc-prompt-genre-bar" data-testid="prompt-workshop-genre-switcher">
              <div class="vsc-prompt-genre-controls">
                <div class="vsc-prompt-channel-pills" role="radiogroup" aria-label="题材频道">
                  <button
                    v-for="ch in genreChannels"
                    :key="ch.id"
                    type="button"
                    role="radio"
                    class="vsc-subpill-btn"
                    :class="{ active: promptWorkshopChannel === ch.id }"
                    :aria-checked="promptWorkshopChannel === ch.id"
                    :disabled="busy || promptGenreSwitching"
                    :data-testid="`prompt-genre-channel-${ch.id}`"
                    @click="selectPromptWorkshopChannel(ch.id)"
                  >
                    <span>{{ ch.label }}</span>
                    <small>{{ genresForChannel(ch.id).length }} 类</small>
                  </button>
                </div>

                <label class="vsc-prompt-select-field">
                  <span>主类别</span>
                  <select
                    aria-label="提示词主类别"
                    data-testid="prompt-genre-select"
                    :value="bookProfile?.genre || ''"
                    :disabled="busy || promptGenreSwitching"
                    @change="onPromptGenreSelectChange"
                  >
                    <option v-if="!bookProfile?.genre" value="" disabled>选择主类别…</option>
                    <option
                      v-if="bookProfile?.genre && !promptChannelGenres.some(g => g.id === bookProfile.genre)"
                      :value="bookProfile.genre"
                    >
                      {{ bookProfile.genre }}（当前）
                    </option>
                    <option v-for="g in promptChannelGenres" :key="g.id" :value="g.id">
                      {{ g.label }}（{{ g.subgenres.length }} 细分）
                    </option>
                  </select>
                </label>

                <label class="vsc-prompt-select-field">
                  <span>细分类</span>
                  <select
                    aria-label="提示词细分类"
                    data-testid="prompt-subgenre-select"
                    :value="bookProfile?.subgenre || ''"
                    :disabled="busy || promptGenreSwitching || !bookProfile?.genre"
                    @change="onPromptSubgenreSelectChange"
                  >
                    <option value="">通用基线（不限细分）</option>
                    <option
                      v-if="bookProfile?.subgenre && !promptGenreSubgenres.some(([label]) => label === bookProfile.subgenre)"
                      :value="bookProfile.subgenre"
                    >
                      {{ bookProfile.subgenre }}（当前）
                    </option>
                    <option v-for="[subLabel] in promptGenreSubgenres" :key="subLabel" :value="subLabel">
                      {{ subLabel }}
                    </option>
                  </select>
                </label>
              </div>
              <p v-if="bookProfile?.genre" class="vsc-prompt-strategy-note" data-testid="prompt-genre-strategy-note">
                <b>题材创作策略：</b>{{ promptLiveStrategy }}
              </p>
            </div>

            <template v-if="promptProfile && selectedPromptEntry">
              <div v-if="promptProfile.baselineChanged" class="vsc-inline-alert" role="status">
                <b>题材基线已变更：</b>你切换过题材，当前保留了本书自定义覆写，可核对保存或点击「恢复题材默认」应用新题材基线。
              </div>

              <nav class="vsc-subpill-tabs" aria-label="提示词任务">
                <button
                  v-for="entry in promptProfile.entries"
                  :key="entry.task"
                  type="button"
                  class="vsc-subpill-btn"
                  :class="{ active: entry.task === selectedPromptTask }"
                  :aria-pressed="entry.task === selectedPromptTask"
                  @click="selectPromptTask(entry.task)"
                >
                  <span>{{ entry.label }}</span>
                  <small>{{ entry.customized ? '已改' : '默认' }}</small>
                </button>
              </nav>

              <label class="vsc-prompt-textarea-field">
                <span><b>{{ selectedPromptEntry.label }}</b> · {{ selectedPromptEntry.description }}</span>
                <textarea
                  v-assist-field="{
                    id: 'AppShell.promptDraft',
                    read: () => promptDraft,
                    write: value => {
                      promptDraft = String(value)
                    }
                  }"
                  v-model="promptDraft"
                  aria-label="当前任务提示词"
                  rows="10"
                  spellcheck="false"
                />
              </label>

              <details class="vsc-advanced-fold" data-testid="prompt-context-ledger">
                <summary>查看内置题材基线与不可覆盖安全门禁</summary>
                <div class="vsc-fold-stack">
                  <div>
                    <b>固定系统安全门禁（始终生效）</b>
                    <ul class="vsc-compact-list">
                      <li v-for="item in selectedPromptEntry.guardrails" :key="item">{{ item }}</li>
                    </ul>
                  </div>
                  <div>
                    <b>内置默认提示词参考</b>
                    <pre class="vsc-code-preview">{{ selectedPromptEntry.builtIn }}</pre>
                  </div>
                </div>
              </details>

              <footer class="vsc-section-footer">
                <small>{{ promptDraftDirty ? '当前有未保存的提示词修改' : '提示词已同步至作品数据库' }}</small>
                <div class="vsc-inline-actions">
                  <button class="control-button secondary" type="button" :disabled="!selectedPromptEntry.customized || busy" @click="resetPromptOverride">
                    恢复题材默认
                  </button>
                  <button class="control-button primary save-action" type="button" :disabled="!promptDraftDirty || busy" @click="savePromptOverride">
                    <StudioIcon name="save" :size="15" />保存本书提示词
                  </button>
                </div>
              </footer>
            </template>

            <div v-else class="vsc-inline-bar" data-testid="settings-page-prompts-empty">
              <div>
                <b>请先在上方选择一个小说题材类型</b>
                <small>选定任意男频或女频题材后，系统会自动装填谋篇、章纲、正文与审校四套可微调提示词基线。</small>
              </div>
            </div>
          </section>
        </template>

        <!-- 7. 数据与备份 (通用设置 = 从备份包恢复新作品；当前作品设置 = 本书存储镜像、打包备份、整书导出与定时护稿) -->
        <template v-if="settingsSection === 'project'">
          <section
            v-if="activeScope === 'global'"
            v-show="isCardVisible('workspace-restore-global-card')"
            class="settings-section settings-page-section workspace-backup-section"
            data-testid="workspace-restore-global-card"
          >
            <header>
              <div>
                <b>从备份包恢复作品到书架</b>
                <small>恢复操作始终在书架中新建独立作品目录，绝不覆盖已有小说。任何时候均可从本地备份包还原作品。</small>
              </div>
            </header>
            <div class="vsc-inline-bar">
              <small v-if="current">
                若要打包备份《{{ current.title }}》、导出整书阅读稿或配置定时护稿，请切换到「当前作品设置」。
              </small>
              <small v-else>若要备份或导出某一部小说，请先从书架进入该小说。</small>
              <div class="vsc-inline-actions">
                <button
                  v-if="current"
                  class="control-button secondary"
                  type="button"
                  @click="switchSettingsScope('book')"
                >
                  前往《{{ current.title }}》备份与导出
                </button>
                <button class="control-button primary" data-testid="preview-workspace-restore" type="button" :disabled="busy" @click="openWorkspaceRestore">
                  <StudioIcon name="search" :size="15" />选择备份包并恢复作品
                </button>
              </div>
            </div>
          </section>

          <section v-else-if="!current" class="settings-section settings-page-section workspace-backup-section">
            <div class="vsc-bookshelf-scope-card">
              <b>当前尚未打开作品（位于书架页）</b>
              <p>单部作品的 SQLite / `.md` 镜像同步、完整打包备份、导出 TXT/Markdown 整书阅读稿与定时护稿需在打开该小说后操作；若要从已有备份包恢复新作品，请切到「通用设置」。</p>
              <button class="control-button primary" type="button" @click="switchSettingsScope('global')">
                切到「通用设置」从备份恢复作品
              </button>
            </div>
          </section>

          <template v-else>
            <!-- Legacy format upgrade card shown ONLY if an actual old v1/v2 project requires format migration -->
            <section
              v-if="migrationPreview?.required"
              class="settings-section settings-page-section"
              data-testid="settings-page-project"
            >
              <header class="vsc-inline-bar">
                <div>
                  <b>检测到旧版作品清单格式（v{{ migrationPreview.currentVersion }} → v{{ migrationPreview.targetVersion }}）</b>
                  <small>升级前会自动建立备份，正文与大纲内容完整保留。</small>
                </div>
                <button
                  v-if="migrationPreview.canMigrate"
                  class="control-button primary"
                  type="button"
                  :disabled="busy"
                  @click="migrateProject"
                >
                  备份并安全升级
                </button>
              </header>
            </section>

            <!-- Clean V3 Storage & Readable Mirror Sync Card -->
            <section
              v-show="isCardVisible('sqlite-shadow-section')"
              class="settings-section settings-page-section"
              data-testid="sqlite-shadow-section"
            >
              <header class="vsc-inline-bar">
                <div>
                  <b>当前作品存储与可读 `.md` 镜像状态</b>
                  <small>
                    SQLite 正式数据库权威保存（共 {{ sqliteStorageStatus?.chapterCount ?? chapters.length }} 章） · 同时自动同步资源管理器中的分卷可读 `.md` 文件。
                  </small>
                </div>
                <div class="vsc-inline-actions">
                  <button
                    class="control-button secondary"
                    data-testid="rebuild-readable-mirrors"
                    type="button"
                    :disabled="busy"
                    @click="rebuildReadableMirrors"
                  >
                    重建可读 .md 镜像
                  </button>
                  <button
                    v-if="(sqliteStorageStatus?.pendingMirrors || 0) + (sqliteStorageStatus?.conflictMirrors || 0) + (sqliteStorageStatus?.failedMirrors || 0) > 0"
                    class="control-button primary"
                    type="button"
                    :disabled="busy"
                    @click="retrySqliteMirrors"
                  >
                    立即同步待处理镜像
                  </button>
                </div>
              </header>
            </section>

            <!-- Complete Backup, Restore & Clean Manuscript Export -->
            <section
              v-show="isCardVisible('workspace-backup-section')"
              class="settings-section settings-page-section workspace-backup-section"
              data-testid="workspace-backup-section"
            >
              <header>
                <div>
                  <b>完整备份、恢复与整书导出</b>
                  <small>完整备份包含数据库一致快照、全部设定与大纲（不含任何 API 密钥）；恢复备份始终新建作品不覆盖原书。</small>
                </div>
              </header>

              <div class="vsc-setting-rows">
                <div class="vsc-setting-row">
                  <div class="vsc-setting-copy">
                    <b>作品完整备份包</b>
                    <small v-if="workspaceBackupResult">最近备份：{{ workspaceBackupResult.backupPath }}（{{ workspaceBackupResult.chapterCount }} 章）</small>
                    <small v-else>一键打包整部作品的所有章节、大纲、纪事与设定档案。</small>
                  </div>
                  <div class="vsc-inline-actions">
                    <button class="control-button secondary" data-testid="preview-workspace-restore" type="button" :disabled="busy" @click="openWorkspaceRestore">
                      从备份恢复新作品
                    </button>
                    <button
                      class="control-button primary"
                      data-testid="create-workspace-backup"
                      type="button"
                      :disabled="busy || !sqliteStorageStatus?.databaseExists"
                      @click="createWorkspaceBackup"
                    >
                      <StudioIcon name="save" :size="15" />建立完整备份
                    </button>
                  </div>
                </div>

                <div class="vsc-setting-row" data-testid="manuscript-export-card">
                  <div class="vsc-setting-copy">
                    <b>导出干净整书阅读稿（TXT / Markdown）</b>
                    <small>按章序汇总书名、卷章标题与正文，供投稿、阅读或外部排版工具使用。</small>
                  </div>
                  <button
                    class="control-button secondary"
                    data-testid="export-manuscript"
                    type="button"
                    :disabled="busy || !chapters.length"
                    @click="exportManuscript"
                  >
                    导出阅读稿
                  </button>
                </div>
              </div>
            </section>

            <!-- Scheduled Automatic Backup -->
            <section
              v-show="isCardVisible('auto-backup-card')"
              class="settings-section settings-page-section"
              data-testid="auto-backup-card"
            >
              <header class="vsc-inline-bar">
                <div>
                  <b>定时自动护稿备份</b>
                  <small>仅在作品内容有新变化时自动生成备份副本，并按保留上限自动清理旧自动备份。</small>
                </div>
                <label class="vsc-switch-inline">
                  <input
                    v-assist-field="{
                      id: 'AppShell.autoBackupDraft.enabled',
                      read: () => autoBackupDraft.enabled,
                      write: value => {
                        autoBackupDraft.enabled = Boolean(value)
                        autoBackupDraftDirty = true
                      },
                      identity: () => autoBackupDraft
                    }"
                    v-model="autoBackupDraft.enabled"
                    type="checkbox"
                    :disabled="autoBackupLoading || !sqliteStorageStatus?.databaseExists"
                    data-testid="auto-backup-enabled"
                    @change="autoBackupDraftDirty = true"
                  />
                  <span>{{ autoBackupDraft.enabled ? '已启用定时备份' : '未启用' }}</span>
                </label>
              </header>

              <div class="vsc-setting-rows">
                <div class="vsc-setting-row">
                  <div class="vsc-setting-copy">
                    <b>自动备份保存目录</b>
                    <small><code>{{ autoBackupDraft.targetParentPath || '尚未选择文件夹' }}</code></small>
                  </div>
                  <button
                    class="control-button secondary"
                    type="button"
                    :disabled="busy || autoBackupLoading"
                    data-testid="choose-auto-backup-directory"
                    @click="chooseAutoBackupDirectory"
                  >
                    选择文件夹
                  </button>
                </div>

                <label class="vsc-setting-row">
                  <div class="vsc-setting-copy">
                    <b>每日首次打开作品时额外保留快照</b>
                    <small>每天第一次打开本书时自动存一份起始备份。</small>
                  </div>
                  <input
                    v-assist-field="{
                      id: 'AppShell.autoBackupDraft.backupOnFirstOpen',
                      read: () => autoBackupDraft.backupOnFirstOpen,
                      write: value => {
                        autoBackupDraft.backupOnFirstOpen = Boolean(value)
                        autoBackupDraftDirty = true
                      },
                      identity: () => autoBackupDraft
                    }"
                    v-model="autoBackupDraft.backupOnFirstOpen"
                    type="checkbox"
                    :disabled="autoBackupLoading"
                    data-testid="auto-backup-first-open"
                    @change="autoBackupDraftDirty = true"
                  />
                </label>

                <label class="vsc-setting-row">
                  <div class="vsc-setting-copy">
                    <b>变化检查周期</b>
                    <small>到达周期且书稿发生过改动时才写入新备份。</small>
                  </div>
                  <select
                    v-assist-field="{
                      id: 'AppShell.autoBackupDraft.intervalMinutes',
                      read: () => autoBackupDraft.intervalMinutes,
                      write: value => {
                        autoBackupDraft.intervalMinutes = Number(value)
                        autoBackupDraftDirty = true
                      },
                      identity: () => autoBackupDraft
                    }"
                    v-model.number="autoBackupDraft.intervalMinutes"
                    :disabled="autoBackupLoading"
                    data-testid="auto-backup-interval"
                    @change="autoBackupDraftDirty = true"
                  >
                    <option :value="30">每 30 分钟（推荐）</option>
                    <option :value="60">每 1 小时</option>
                    <option :value="120">每 2 小时</option>
                    <option :value="360">每 6 小时</option>
                    <option :value="1440">每 24 小时</option>
                  </select>
                </label>

                <label class="vsc-setting-row">
                  <div class="vsc-setting-copy">
                    <b>最多保留自动备份份数</b>
                    <small>建议保留 10 份；不会删除你的手动备份包。</small>
                  </div>
                  <input
                    v-assist-field="{
                      id: 'AppShell.autoBackupDraft.retentionCount',
                      read: () => autoBackupDraft.retentionCount,
                      write: value => {
                        autoBackupDraft.retentionCount = Number(value)
                        autoBackupDraftDirty = true
                      },
                      identity: () => autoBackupDraft
                    }"
                    v-model.number="autoBackupDraft.retentionCount"
                    type="number"
                    min="1"
                    max="50"
                    :disabled="autoBackupLoading"
                    data-testid="auto-backup-retention"
                    @input="autoBackupDraftDirty = true"
                  />
                </label>
              </div>

              <footer class="vsc-section-footer">
                <small>
                  {{
                    autoBackupStatus.lastError
                      ? `上次异常：${autoBackupStatus.lastError}`
                      : autoBackupStatus.lastSuccessAt
                        ? `最近自动备份：${autoBackupTime(autoBackupStatus.lastSuccessAt)}`
                        : '尚未执行过自动备份'
                  }}
                </small>
                <div class="vsc-inline-actions">
                  <button
                    class="control-button secondary"
                    type="button"
                    :disabled="busy || autoBackupLoading || autoBackupRunning || !autoBackupStatus.enabled"
                    data-testid="run-auto-backup"
                    @click="runAutomaticBackup(true)"
                  >
                    {{ autoBackupRunning ? '正在备份…' : '立即备份一次' }}
                  </button>
                  <button
                    class="control-button primary"
                    type="button"
                    :disabled="busy || autoBackupLoading || autoBackupRunning || !sqliteStorageStatus?.databaseExists"
                    data-testid="save-auto-backup"
                    @click="saveAutoBackupPreferences"
                  >
                    保存定时备份设置
                  </button>
                </div>
              </footer>
            </section>
          </template>
        </template>

        <!-- 8. 高级与 MCP (MCP Server + Open-Skydive Voice + Online Research + About) -->
        <McpVoiceSettingsPanel v-if="isAdvancedSection" v-show="isCardVisible('settings-page-mcp-voice')" />

        <section
          v-if="settingsSection === 'advanced'"
          v-show="isCardVisible('settings-page-research')"
          class="settings-section settings-page-section"
          data-testid="settings-page-research"
        >
            <header>
              <div>
                <b>联网采风搜索接口（火山方舟 / 公开网页检索）</b>
                <small>供「素材 › 联网采风.md」检索公开网页参考资料使用。</small>
              </div>
            </header>
            <div class="settings-form field-grid">
              <label class="wide-field">
                <span>接口地址</span>
                <input v-model="researchSettings.baseUrl" placeholder="https://ark.cn-beijing.volces.com/api/v3" />
              </label>
              <label>
                <span>联网模型</span>
                <select
                  v-assist-field="{
                    id: 'AppShell.researchSettings.model',
                    read: () => researchSettings.model,
                    write: value => {
                      researchSettings.model = String(value)
                    },
                    identity: () => researchSettings
                  }"
                  v-model="researchSettings.model"
                  data-testid="research-model"
                  @focus="loadResearchModels"
                  @pointerdown="loadResearchModels"
                >
                  <option v-for="option in researchModelOptions" :key="option.value" :value="option.value">
                    {{ option.label }}
                  </option>
                </select>
                <small class="research-model-status" role="status" data-testid="research-model-status">
                  <template v-if="researchModelsLoading">正在读取模型列表…</template>
                  <template v-else-if="researchModelsError">{{ researchModelsError }}</template>
                  <template v-else-if="researchModelsLoaded">已获取 {{ researchModels.length }} 个可选模型。</template>
                  <template v-else>展开下拉框时自动读取可选模型。</template>
                </small>
              </label>
              <label>
                <span>接口密钥 (API Key)</span>
                <input
                  v-model="researchSettings.apiKey"
                  type="password"
                  :placeholder="researchSettings.apiKeyConfigured ? '已安全加密存储，留空表示不修改' : '请输入联网接口密钥'"
                />
              </label>
            </div>
            <footer class="vsc-section-footer">
              <small>密钥仅加密保存在本机，不会写入小说项目文件。</small>
              <div class="vsc-inline-actions">
                <button
                  class="control-button secondary"
                  type="button"
                  data-testid="research-model-refresh"
                  :disabled="researchModelsLoading || busy"
                  @click="loadResearchModels"
                >
                  {{ researchModelsLoading ? '读取中…' : '刷新模型列表' }}
                </button>
                <button class="control-button primary" type="button" :disabled="busy" @click="saveResearchSettings">
                  <StudioIcon name="save" :size="15" />保存联网采风设置
                </button>
              </div>
            </footer>
        </section>

        <section
          v-if="settingsSection === 'advanced'"
          v-show="isCardVisible('settings-page-about')"
          class="settings-section settings-page-section about-lanjian"
          data-testid="settings-page-about"
        >
            <header class="vsc-inline-bar">
              <div>
                <b>关于岚笺（Lanjian Writing Workbench）</b>
                <p>版本 {{ appVersion || '读取中…' }} · 本地优先的长篇小说智能创作工作台</p>
              </div>
              <span class="vsc-crumb-badge global">Local-First</span>
            </header>
            <div class="vsc-about-grid">
              <div>
                <b>作者拥有最终决定权</b>
                <small>所有 AI 生成候选、审校建议与语音操作均受控可审，未经确认绝不覆盖正式书稿。</small>
              </div>
              <div>
                <b>本地优先 · 双轨可读</b>
                <small>SQLite 权威保障历史版本与关系，同时实时同步标准分卷 Markdown 文件，随时可用任意编辑器阅读备份。</small>
              </div>
            </div>
        </section>
        </template>
      </div>
    </div>
  </div>
</template>

<style scoped>
.vsc-settings-workbench {
  flex: 1 1 auto;
  min-height: 0;
  height: 100%;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  font: 400 var(--form-text, 0.8125rem) / 1.5 var(--sans);
  color: var(--ink);
  background: var(--surface);
}
.vsc-settings-header {
  flex: 0 0 auto;
  display: grid;
  gap: 0.375rem;
  padding: 0.875rem 1.25rem 0;
  border-bottom: 1px solid var(--line);
  background: var(--surface);
}
.vsc-settings-search-bar {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-height: var(--form-control-height, 2.125rem);
  padding: 0 0.625rem;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-panel);
  background: var(--surface-raised);
  color: var(--muted);
  transition: border-color 120ms ease, box-shadow 120ms ease;
}
.vsc-settings-search-bar:focus-within {
  border-color: var(--jade);
  box-shadow: 0 0 0 1px color-mix(in srgb, var(--jade) 35%, transparent);
}
.vsc-settings-search-bar input {
  flex: 1;
  min-width: 0;
  min-height: var(--form-control-height, 2rem);
  border: 0 !important;
  outline: none !important;
  background: transparent !important;
  color: var(--ink);
  font: 400 var(--form-text, 0.8125rem) / 1.4 var(--sans);
}
.vsc-search-count {
  padding: 0.1rem 0.45rem;
  border-radius: 999px;
  background: var(--jade-wash);
  color: var(--jade);
  font: 600 var(--form-help, 0.75rem) / 1.3 var(--sans);
  white-space: nowrap;
}
.vsc-settings-clear-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  min-height: 1.5rem;
  padding: 0 0.5rem;
  border: 1px solid var(--line);
  border-radius: var(--radius-panel);
  background: var(--surface);
  color: var(--muted);
  font: 500 var(--form-help, 0.75rem) / 1.2 var(--sans);
  cursor: pointer;
}
.vsc-settings-clear-btn:hover {
  border-color: var(--jade);
  color: var(--ink);
}

/* VS Code Underline Scope Tab Bar: 通用设置 vs 当前作品设置 */
.vsc-settings-scope-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}
.vsc-scope-tablist {
  display: inline-flex;
  align-items: stretch;
  gap: 0.25rem;
}
.vsc-scope-tab {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  min-height: 2.125rem;
  padding: 0.35rem 0.75rem 0.45rem;
  border: 0;
  border-bottom: 2px solid transparent;
  border-radius: var(--radius-panel) var(--radius-panel) 0 0;
  background: transparent;
  color: var(--muted);
  font: 500 var(--form-text, 0.8125rem) / 1.3 var(--sans);
  cursor: pointer;
  transition: color 120ms ease, background-color 120ms ease, border-color 120ms ease;
}
.vsc-scope-tab:hover {
  color: var(--ink);
  background: var(--surface-raised);
}
.vsc-scope-tab.active {
  color: var(--ink);
  font-weight: 600;
  border-bottom-color: var(--jade);
}
.vsc-scope-tab-sub {
  padding: 0.0625rem 0.4rem;
  border-radius: 999px;
  border: 1px solid var(--line);
  background: var(--surface-raised);
  color: var(--muted);
  font: 400 var(--form-help, 0.75rem) / 1.3 var(--sans);
}
.vsc-scope-tab.active .vsc-scope-tab-sub {
  border-color: color-mix(in srgb, var(--jade) 38%, var(--line));
  background: var(--jade-wash);
  color: var(--jade);
}
.vsc-scope-count,
.vsc-toc-hit-count {
  font-style: normal;
  min-width: 1.25rem;
  padding: 0.05rem 0.375rem;
  border-radius: 999px;
  background: var(--jade-wash);
  color: var(--jade);
  font: 600 var(--form-help, 0.75rem) / 1.3 var(--sans);
  text-align: center;
}
.vsc-scope-explain {
  color: var(--muted);
  font: 400 var(--form-help, 0.75rem) / 1.4 var(--sans);
}

.vsc-settings-body {
  flex: 1 1 auto;
  min-height: 0;
  display: grid;
  grid-template-columns: 12.75rem minmax(0, 1fr);
  align-items: stretch;
  min-width: 0;
  overflow: hidden;
}
.vsc-settings-toc {
  min-height: 0;
  overflow-y: auto;
  padding: 0.75rem 0.625rem 1.25rem 1rem;
  border-right: 1px solid var(--vsc-sash-border, var(--line));
  background: var(--vsc-bg-sidebar, var(--surface-muted));
}
.vsc-toc-empty {
  margin: 0.5rem;
  color: var(--muted);
  font: 400 var(--form-help, 0.75rem) / 1.5 var(--sans);
}
.vsc-toc-tree {
  display: grid !important;
  gap: 0.625rem !important;
  margin: 0 !important;
  padding: 0 !important;
  border: 0 !important;
  background: transparent !important;
}
.vsc-toc-group {
  display: grid;
  gap: 0.125rem;
}
.vsc-toc-cat-btn {
  display: flex !important;
  align-items: center;
  gap: 0.45rem;
  width: 100%;
  min-height: 1.75rem;
  padding: 0.25rem 0.5rem !important;
  border: 0 !important;
  border-radius: var(--radius-panel) !important;
  background: transparent !important;
  color: var(--ink) !important;
  font: 600 var(--form-help, 0.75rem) / 1.3 var(--sans) !important;
  text-align: left;
  cursor: pointer;
}
.vsc-toc-cat-btn:hover {
  background: var(--surface-raised) !important;
}
.vsc-toc-cat-btn.selected {
  color: var(--jade) !important;
}
.vsc-toc-leaves {
  display: grid;
  gap: 0.125rem;
  padding-left: 0.75rem;
}
.vsc-toc-leaf-btn {
  display: flex !important;
  align-items: center;
  justify-content: space-between;
  gap: 0.375rem;
  width: 100%;
  min-height: 1.7rem;
  padding: 0.2rem 0.5rem !important;
  border: 0 !important;
  border-left: 2px solid transparent !important;
  border-radius: 0 var(--radius-panel) var(--radius-panel) 0 !important;
  background: transparent !important;
  box-shadow: none !important;
  color: var(--muted) !important;
  font: 400 var(--form-help, 0.75rem) / 1.3 var(--sans) !important;
  text-align: left;
  cursor: pointer;
}
.vsc-toc-leaf-btn:hover {
  color: var(--ink) !important;
  background: var(--surface-raised) !important;
}
.vsc-toc-leaf-btn.active {
  color: var(--ink) !important;
  font-weight: 600 !important;
  border-left-color: var(--jade) !important;
  background: var(--jade-wash) !important;
}

.vsc-settings-pane {
  min-width: 0;
  min-height: 0;
  overflow-y: auto;
  display: grid;
  align-content: start;
  gap: 0.75rem;
  padding: 0.875rem 1.375rem 1.75rem;
  background: var(--vsc-bg-editor, var(--surface));
}
.vsc-active-filter-banner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.625rem;
  padding: 0.45rem 0.75rem;
  border: 1px solid color-mix(in srgb, var(--jade) 35%, var(--line));
  border-radius: var(--radius-panel);
  background: var(--jade-wash);
  font: 400 var(--form-help, 0.75rem) / 1.4 var(--sans);
}
.vsc-empty-search-card {
  display: grid;
  justify-items: start;
  gap: 0.5rem;
}
.vsc-empty-search-card p {
  margin: 0;
  color: var(--muted);
  font: 400 var(--form-help, 0.75rem) / 1.55 var(--sans);
}
.vsc-pane-heading {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.625rem;
  padding-bottom: 0.5rem;
  border-bottom: 1px solid var(--line);
}
.vsc-pane-breadcrumb {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
}
.vsc-crumb-cat,
.vsc-crumb-sep {
  color: var(--muted);
  font: 500 var(--form-help, 0.75rem) / 1.3 var(--sans);
}
.vsc-pane-breadcrumb h2 {
  margin: 0;
  font: 600 var(--settings-title-size, 1rem) / 1.35 var(--sans);
  color: var(--ink);
}
.vsc-crumb-badge {
  padding: 0.125rem 0.5rem;
  border-radius: 999px;
  border: 1px solid var(--line);
  background: var(--surface-raised);
  color: var(--muted);
  font: 500 var(--form-help, 0.75rem) / 1.3 var(--sans);
}
.vsc-crumb-badge.global {
  border-color: color-mix(in srgb, var(--jade) 35%, var(--line));
  color: var(--jade);
}
.vsc-settings-subtabs,
.vsc-subpill-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 0.375rem;
}
.vsc-settings-subtab,
.vsc-subpill-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  min-height: 1.75rem;
  padding: 0.2rem 0.625rem;
  border: 1px solid var(--line);
  border-radius: var(--radius-panel);
  background: var(--surface);
  color: var(--muted);
  font: 500 var(--form-help, 0.75rem) / 1.3 var(--sans);
  cursor: pointer;
}
.vsc-settings-subtab.active,
.vsc-subpill-btn.active {
  color: var(--ink);
  font-weight: 600;
  border-color: var(--jade);
  background: var(--jade-wash);
}

.vsc-inline-bar,
.vsc-section-footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}
.vsc-inline-bar > div {
  display: grid;
  gap: 0.15rem;
  min-width: 0;
}
.vsc-section-footer {
  margin-top: 0.625rem;
  padding-top: 0.625rem;
  border-top: 1px solid var(--line);
}
.vsc-inline-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}
.vsc-bookshelf-scope-card {
  display: grid;
  justify-items: start;
  gap: 0.5rem;
  padding: 0.5rem 0.25rem;
}
.vsc-bookshelf-scope-card p {
  margin: 0;
  color: var(--muted);
  font: 400 var(--form-help, 0.75rem) / 1.55 var(--sans);
}

.vsc-preset-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.625rem;
  margin-bottom: 0.75rem;
}
.vsc-preset-card {
  display: grid;
  align-content: start;
  gap: 0.375rem;
  padding: 0.75rem;
  border: 1px solid var(--line);
  border-radius: var(--radius-panel);
  background: var(--surface);
  color: var(--ink);
  text-align: left;
  cursor: pointer;
}
.vsc-preset-card:hover {
  border-color: var(--jade);
}
.vsc-preset-card.selected {
  border-color: var(--jade);
  background: var(--jade-wash);
  box-shadow: inset 0 0 0 1px var(--jade);
}
.vsc-preset-card-top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.35rem;
}
.vsc-preset-card-top b {
  font: 600 var(--form-text, 0.8125rem) / 1.35 var(--sans);
}
.vsc-preset-tag {
  padding: 0.1rem 0.45rem;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--jade) 35%, var(--line));
  color: var(--jade);
  font: 500 var(--form-help, 0.75rem) / 1.3 var(--sans);
}
.vsc-preset-card p {
  margin: 0;
  color: var(--muted);
  font: 400 var(--form-help, 0.75rem) / 1.5 var(--sans);
}

.vsc-setting-rows {
  display: grid;
  gap: 0.5rem;
}
.vsc-setting-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.5rem 0.625rem;
  border: 1px solid var(--line);
  border-radius: var(--radius-panel);
  background: var(--surface);
}
.vsc-setting-copy {
  display: grid;
  gap: 0.125rem;
  flex: 1 1 16rem;
  min-width: 0;
}
.vsc-setting-copy b {
  font: 600 var(--form-text, 0.8125rem) / 1.35 var(--sans);
}
.vsc-setting-copy small {
  color: var(--muted);
  font: 400 var(--form-help, 0.75rem) / 1.45 var(--sans);
  overflow-wrap: anywhere;
}
.vsc-setting-row > select,
.vsc-setting-row > input[type='number'] {
  width: auto;
  min-width: 9.5rem;
  max-width: 15rem;
  min-height: var(--form-control-height, 2rem);
  padding: 0 0.5rem;
}
.vsc-switch-inline {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  font: 500 var(--form-help, 0.75rem) / 1.4 var(--sans);
}

.vsc-setting-group {
  display: grid;
  gap: 0.45rem;
  margin-top: 0.5rem;
}
.vsc-group-label {
  font: 600 var(--form-help, 0.75rem) / 1.35 var(--sans);
  color: var(--muted);
}
.vsc-radio-cards {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.5rem;
}
.vsc-radio-cards.two-cols {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
.vsc-radio-cards label {
  display: flex;
  align-items: flex-start;
  gap: 0.5rem;
  padding: 0.625rem 0.75rem;
  border: 1px solid var(--line);
  border-radius: var(--radius-panel);
  background: var(--surface);
  cursor: pointer;
}
.vsc-radio-cards label.selected {
  border-color: var(--jade);
  background: var(--jade-wash);
}
.vsc-radio-cards label span {
  display: grid;
  gap: 0.15rem;
}

.vsc-advanced-fold {
  margin-top: 0.625rem;
  padding-top: 0.5rem;
  border-top: 1px solid var(--line);
}
.vsc-advanced-fold summary {
  cursor: pointer;
  font: 600 var(--form-help, 0.75rem) / 1.5 var(--sans);
  color: var(--jade);
}
.vsc-fold-stack {
  display: grid;
  gap: 0.625rem;
  margin-top: 0.5rem;
}
.vsc-compact-list {
  margin: 0.25rem 0 0;
  padding-left: 1.125rem;
  font: 400 var(--form-help, 0.75rem) / 1.5 var(--sans);
  color: var(--muted);
}
.vsc-code-preview {
  margin: 0.25rem 0 0;
  padding: 0.625rem;
  max-height: 11rem;
  overflow: auto;
  border: 1px solid var(--line);
  border-radius: var(--radius-panel);
  background: var(--surface);
  font: 400 var(--form-help, 0.75rem) / 1.5 var(--mono, monospace);
  white-space: pre-wrap;
}
.vsc-prompt-textarea-field {
  display: grid;
  gap: 0.375rem;
  margin-top: 0.625rem;
}
.vsc-prompt-textarea-field textarea {
  width: 100%;
  padding: 0.625rem;
  font: 400 var(--form-text, 0.8125rem) / 1.55 var(--sans);
}
.vsc-prompt-genre-bar {
  display: grid;
  gap: 0.5rem;
  margin: 0.5rem 0 0.625rem;
  padding: 0.625rem 0.75rem;
  border: 1px solid var(--line);
  border-radius: var(--radius-panel);
  background: var(--surface-raised);
}
.vsc-prompt-genre-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 0.625rem;
}
.vsc-prompt-channel-pills {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
}
.vsc-prompt-select-field {
  display: grid;
  gap: 0.2rem;
  flex: 1 1 11rem;
  min-width: 10rem;
}
.vsc-prompt-select-field > span {
  color: var(--muted);
  font: 500 var(--form-help, 0.75rem) / 1.3 var(--sans);
}
.vsc-prompt-select-field > select {
  width: 100%;
  min-height: var(--form-control-height, 2rem);
  padding: 0 0.5rem;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-panel);
  background: var(--surface);
  color: var(--ink);
  font: 400 var(--form-text, 0.8125rem) / 1.4 var(--sans);
}
.vsc-prompt-strategy-note {
  margin: 0;
  padding-top: 0.35rem;
  border-top: 1px dashed var(--line);
  color: var(--muted);
  font: 400 var(--form-help, 0.75rem) / 1.55 var(--sans);
  white-space: pre-line;
}
.vsc-prompt-strategy-note > b {
  color: var(--ink);
}
.vsc-inline-alert {
  margin: 0.5rem 0;
  padding: 0.5rem 0.75rem;
  border: 1px solid var(--line);
  border-left: 3px solid var(--jade);
  border-radius: var(--radius-panel);
  background: var(--surface-raised);
  font: 400 var(--form-help, 0.75rem) / 1.5 var(--sans);
}
.vsc-about-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.625rem;
  margin-top: 0.5rem;
}
.vsc-about-grid > div {
  display: grid;
  gap: 0.2rem;
  padding: 0.625rem 0.75rem;
  border: 1px solid var(--line);
  border-radius: var(--radius-panel);
  background: var(--surface);
}
.vsc-about-grid small {
  color: var(--muted);
  font: 400 var(--form-help, 0.75rem) / 1.5 var(--sans);
}

@media (max-width: 52rem) {
  .vsc-settings-body {
    grid-template-columns: minmax(0, 1fr);
    overflow-y: auto;
  }
  .vsc-settings-toc {
    overflow: visible;
    padding: 0.625rem 1rem;
    border-right: 0;
    border-bottom: 1px solid var(--line);
  }
  .vsc-settings-pane {
    overflow: visible;
  }
  .vsc-preset-grid,
  .vsc-radio-cards,
  .vsc-radio-cards.two-cols,
  .vsc-about-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
