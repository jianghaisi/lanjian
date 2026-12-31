<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import {
  ArrowRight,
  Bookmark,
  BookOpen,
  FolderOpen,
  Grid2X2,
  List,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Settings,
  Trash2,
  X
} from '@lucide/vue'
import type { ProjectSummary } from '../../../../contracts/index'
import UiAlert from '../../../ui/feedback/UiAlert.vue'
import { selectContinueProject } from '../composables/continue-project'
import { readBookLastEdit } from '../../../app/services/book-last-edit-memory'
import type { LibrarySceneSurface, LibrarySurface } from '../composables/library-appearance'

type SortMode = 'recent' | 'title' | 'words'
type DisplayMode = 'grid' | 'list'

const props = defineProps<{
  search?: string
  projects: ProjectSummary[]
  loadError?: string
  continueProjectId?: string | null
  loading: boolean
  loaded: boolean
  presented?: boolean
  recentlyTrashedProject: { title: string } | null
  background?: LibrarySurface
  stage?: LibrarySurface
  scene?: LibrarySceneSurface
}>()

const emit = defineEmits<{
  open: [project: ProjectSummary]
  'open-chapter': [project: ProjectSummary, chapterId: number]
  create: []
  'import-project': []
  forget: [project: ProjectSummary]
  trash: [project: ProjectSummary]
  rename: [project: ProjectSummary, title: string]
  'open-trash': []
  settings: []
  'dismiss-trash': []
  retry: []
}>()

const localQuery = ref(props.search ?? '')
const sortMode = ref<SortMode>('recent')
const displayMode = ref<DisplayMode>('grid')
const renameTarget = ref<ProjectSummary | null>(null)
const renameTitle = ref('')

const busy = computed(() => props.presented === false || props.loading || !props.loaded)
const settled = computed(() => Boolean(props.loaded) && !props.loading)

const continueProject = computed(() => selectContinueProject(props.projects, props.continueProjectId))

const recentOthers = computed(() =>
  props.projects
    .filter((project) => project.path !== continueProject.value?.path)
    .slice(0, 2)
)

const recentCardCount = computed(() => (continueProject.value ? 1 + recentOthers.value.length : 0))

const filteredProjects = computed(() => {
  const q = localQuery.value.trim().toLocaleLowerCase('zh-CN')
  const list = q
    ? props.projects.filter((project) => `${project.title} ${project.genre || ''}`.toLocaleLowerCase('zh-CN').includes(q))
    : props.projects
  if (sortMode.value === 'title') {
    return [...list].sort((a, b) => a.title.localeCompare(b.title, 'zh-CN'))
  }
  if (sortMode.value === 'words') {
    return [...list].sort((a, b) => (b.manuscript.wordCount ?? -1) - (a.manuscript.wordCount ?? -1))
  }
  return list
})

function coverTone(title: string): number {
  return [...title].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % 4
}

function formatWords(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value) || value < 0) return '打开后统计'
  return `${value.toLocaleString('zh-CN')} 字`
}

function formatLatestChapter(project: ProjectSummary): string {
  const remembered = readBookLastEdit(project.path)
  if (remembered?.active && remembered.active !== 'desk' && remembered.activeTabLabel) {
    return `上次编辑 · ${remembered.activeTabLabel}`
  }
  if (remembered?.chapterPosition && remembered?.chapterTitle) {
    return `第 ${remembered.chapterPosition} 章 · ${remembered.chapterTitle}`
  }
  const last = project.manuscript.lastEditedChapter
  if (last) return `第 ${last.position} 章 · ${last.title}`
  if (project.manuscript.chapterCount) return `已有 ${project.manuscript.chapterCount} 章正文`
  return '故事从这里开始'
}

function formatWorkState(project: ProjectSummary): string {
  if (!project.manuscript.chapterCount) return '等待动笔'
  return project.manuscript.status === 'ready' ? '写作中' : '需要核对'
}

function formatCardAction(project: ProjectSummary): string {
  const remembered = readBookLastEdit(project.path)
  if (remembered?.active && remembered.active !== 'desk' && remembered.activeTabLabel) {
    return `继续 ${remembered.activeTabLabel.replace(/\.md$/, '')}`
  }
  if (remembered?.chapterPosition) {
    return `继续第 ${remembered.chapterPosition} 章`
  }
  const last = project.manuscript.lastEditedChapter
  return last ? `继续第 ${last.position} 章` : '进入作品'
}

function formatUpdated(project: ProjectSummary): string {
  const raw = project.manuscript.lastEditedChapter?.updatedAt || project.updated_at
  const date = new Date(raw ?? '')
  if (!raw || Number.isNaN(date.getTime())) return '本地作品'
  return date.toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  })
}

function beginRename(project: ProjectSummary) {
  renameTarget.value = project
  renameTitle.value = project.title
  void nextTick(() => {
    document.querySelector<HTMLInputElement>('[data-testid="rename-project-title"]')?.select()
  })
}

function submitRename() {
  const project = renameTarget.value
  const next = renameTitle.value.trim()
  if (!project || !next || next === project.title) {
    renameTarget.value = null
    return
  }
  emit('rename', project, next)
  renameTarget.value = null
}
</script>

<template>
  <main
    class="vsc-minimal-library project-library"
    data-testid="project-library"
    aria-label="我的作品"
    :aria-busy="busy"
  >
    <div class="vsc-library-container">
      <!-- Top Collection Header -->
      <header class="vsc-library-header">
        <div class="vsc-library-title-group">
          <span class="vsc-library-eyebrow">LANJIAN WORKSPACE</span>
          <div class="vsc-library-title-row">
            <h1>作品书架</h1>
            <span class="vsc-library-count" aria-live="polite">{{ projects.length }} 部本地作品</span>
          </div>
        </div>

        <div class="vsc-library-header-tools">
          <button
            type="button"
            class="vsc-lib-btn"
            title="外观、壁纸与模型设置"
            aria-label="作品库设置"
            @click="emit('settings')"
          >
            <Settings :size="14" aria-hidden="true" />
            <span>外观与模型设置</span>
          </button>
        </div>
      </header>

      <!-- Trashed Project Notice -->
      <UiAlert
        v-if="recentlyTrashedProject"
        tone="info"
        density="compact"
        :description="`《${recentlyTrashedProject.title}》已移入系统回收站，可随时恢复。`"
        closable
        @close="emit('dismiss-trash')"
      >
        <template #actions>
          <button type="button" class="vsc-lib-btn compact" @click="emit('open-trash')">打开回收站</button>
        </template>
      </UiAlert>

      <!-- Load Error Notice -->
      <UiAlert
        v-if="!loaded && loadError"
        tone="danger"
        title="读取本地作品目录失败"
        :description="loadError"
      >
        <template #actions>
          <button type="button" class="vsc-lib-btn compact" :disabled="loading" @click="emit('retry')">
            <RotateCcw :size="14" aria-hidden="true" />
            <span>{{ loading ? '正在重试…' : '重试读取' }}</span>
          </button>
        </template>
      </UiAlert>

      <!-- Band 1: Recent Inspiration & 3 Quick Actions (Borrowed from former right-hand collection showcase) -->
      <section class="vsc-showcase-band" aria-labelledby="vsc-recent-heading">
        <div class="vsc-section-heading">
          <span class="vsc-section-rule" aria-hidden="true" />
          <h2 id="vsc-recent-heading">接着上次的灵感</h2>
        </div>

        <div class="vsc-showcase-overview">
          <!-- Left: Primary Continue Story + Up to 2 Recent Story Cards -->
          <div
            v-if="continueProject"
            class="vsc-recent-books"
            :data-recent-count="recentCardCount"
            role="region"
            aria-label="最近作品"
          >
            <button
              type="button"
              class="vsc-recent-card is-primary"
              data-testid="library-continue-writing"
              :title="continueProject.title"
              :aria-label="'进入作品：' + continueProject.title"
              @click="emit('open', continueProject)"
            >
              <div class="vsc-recent-card-top">
                <span class="vsc-recent-eyebrow">最近的故事 · {{ continueProject.genre || '未分类' }}</span>
                <Bookmark :size="16" class="vsc-recent-bookmark" aria-hidden="true" />
              </div>
              <strong class="vsc-recent-title" :title="continueProject.title">{{ continueProject.title }}</strong>
              <span class="vsc-recent-chapter">{{ formatLatestChapter(continueProject) }}</span>
              <div class="vsc-recent-footer">
                <span class="vsc-recent-stats">
                  {{ formatWords(continueProject.manuscript.wordCount) }} / {{ continueProject.manuscript.chapterCount }} 章
                </span>
                <span class="vsc-recent-enter">
                  <span>进入工作台</span>
                  <ArrowRight :size="14" aria-hidden="true" />
                </span>
              </div>
            </button>

            <button
              v-for="project in recentOthers"
              :key="project.path"
              type="button"
              class="vsc-recent-card is-secondary"
              :title="project.title"
              :aria-label="'进入作品：' + project.title"
              @click="emit('open', project)"
            >
              <div class="vsc-recent-card-top">
                <span class="vsc-recent-eyebrow">你的故事 · {{ project.genre || '未分类' }}</span>
              </div>
              <strong class="vsc-recent-other-title" :title="project.title">{{ project.title }}</strong>
              <span class="vsc-recent-chapter">{{ formatLatestChapter(project) }}</span>
              <div class="vsc-recent-footer">
                <span class="vsc-recent-stats">
                  {{ formatWords(project.manuscript.wordCount) }} · {{ project.manuscript.chapterCount }} 章
                </span>
                <ArrowRight :size="14" class="vsc-recent-other-arrow" aria-hidden="true" />
              </div>
            </button>
          </div>

          <!-- Welcome Hero when shelf is empty -->
          <div v-else-if="settled" class="vsc-welcome-hero">
            <div class="vsc-welcome-icon" aria-hidden="true">
              <BookOpen :size="22" :stroke-width="1.6" />
            </div>
            <div class="vsc-welcome-copy">
              <h3>这里，将长出新的世界。</h3>
              <p>新建一部作品直达 AI 创作对话开启长篇构思，或者导入本地已有的故事书稿。</p>
            </div>
          </div>
          <div v-else class="vsc-welcome-hero is-pending" aria-hidden="true" />

          <!-- Right: 3 Stacked Action Cards -->
          <nav class="vsc-quick-actions" aria-label="作品管理">
            <button
              type="button"
              class="vsc-action-card is-create"
              data-testid="create-work-item"
              @click="emit('create')"
            >
              <span class="vsc-action-badge" aria-hidden="true">
                <Plus :size="17" />
              </span>
              <span class="vsc-action-copy">
                <strong>新建作品</strong>
                <small>写下一个新的故事</small>
              </span>
              <ArrowRight :size="15" class="vsc-action-arrow" aria-hidden="true" />
            </button>

            <button
              type="button"
              class="vsc-action-card is-import"
              data-testid="library-import-project"
              @click="emit('import-project')"
            >
              <span class="vsc-action-badge" aria-hidden="true">
                <FolderOpen :size="17" />
              </span>
              <span class="vsc-action-copy">
                <strong>导入作品</strong>
                <small>接着已有的故事写</small>
              </span>
              <ArrowRight :size="15" class="vsc-action-arrow" aria-hidden="true" />
            </button>

            <button
              type="button"
              class="vsc-action-card is-trash"
              data-testid="library-open-trash"
              @click="emit('open-trash')"
            >
              <span class="vsc-action-badge" aria-hidden="true">
                <Trash2 :size="17" />
              </span>
              <span class="vsc-action-copy">
                <strong>回收站</strong>
                <small>查看移出的作品</small>
              </span>
              <ArrowRight :size="15" class="vsc-action-arrow" aria-hidden="true" />
            </button>
          </nav>
        </div>
      </section>

      <!-- Band 2: All Works Gallery (Book Cards Grid + Compact List Switch) -->
      <section class="vsc-gallery-band" aria-labelledby="vsc-all-works-heading">
        <header class="vsc-gallery-toolbar">
          <div class="vsc-section-heading">
            <span class="vsc-section-rule" aria-hidden="true" />
            <h2 id="vsc-all-works-heading">全部作品</h2>
            <span class="vsc-gallery-count-badge" aria-live="polite" :aria-label="`${filteredProjects.length} 部作品`">
              {{ String(filteredProjects.length).padStart(2, '0') }}
            </span>
          </div>

          <div v-if="projects.length > 0" class="vsc-gallery-controls">
            <label class="vsc-library-search">
              <Search :size="14" aria-hidden="true" />
              <input
                v-model="localQuery"
                type="search"
                data-testid="library-search-input"
                placeholder="按书名或题材过滤作品…"
                aria-label="按书名或题材过滤作品"
                autocomplete="off"
              />
              <button
                v-if="localQuery"
                type="button"
                class="vsc-search-clear"
                aria-label="清空过滤词"
                @click="localQuery = ''"
              >
                <X :size="13" />
              </button>
            </label>

            <div class="vsc-library-sort" role="group" aria-label="作品排序">
              <button
                v-for="mode in (['recent', 'title', 'words'] as const)"
                :key="mode"
                type="button"
                class="vsc-sort-chip"
                :class="{ active: sortMode === mode }"
                :aria-pressed="sortMode === mode"
                @click="sortMode = mode"
              >
                {{ { recent: '最近编辑', title: '书名', words: '字数' }[mode] }}
              </button>
            </div>

            <div class="vsc-display-switch" role="group" aria-label="作品显示方式">
              <button
                type="button"
                class="vsc-display-btn"
                :class="{ active: displayMode === 'grid' }"
                :aria-pressed="displayMode === 'grid'"
                aria-label="网格显示"
                title="网格书卡视图"
                @click="displayMode = 'grid'"
              >
                <Grid2X2 :size="14" />
              </button>
              <button
                type="button"
                class="vsc-display-btn"
                :class="{ active: displayMode === 'list' }"
                :aria-pressed="displayMode === 'list'"
                aria-label="列表显示"
                title="紧凑列表视图"
                @click="displayMode = 'list'"
              >
                <List :size="14" />
              </button>
            </div>
          </div>
        </header>

        <p v-if="!loaded && !loadError" class="vsc-library-loading" role="status">正在读取本地作品目录…</p>

        <ul
          v-else-if="filteredProjects.length"
          class="vsc-works-collection"
          :class="`is-${displayMode}`"
        >
          <li
            v-for="(project, index) in filteredProjects"
            :key="project.path"
            class="vsc-work-card work-card"
            :data-project-path="project.path"
            :data-project-title="project.title"
          >
            <button
              type="button"
              class="vsc-book-row-open work-item-open"
              :data-library-open-path="project.path"
              :data-library-open-title="project.title"
              :title="project.title"
              :aria-label="'进入作品：' + project.title"
              @click="emit('open', project)"
            >
              <!-- Zero-Asset Vector/CSS Tactile Book Spine Cover -->
              <span class="vsc-book-cover" :data-tone="coverTone(project.title)" aria-hidden="true">
                <small class="vsc-cover-stamp">LJ·{{ String(index + 1).padStart(2, '0') }}</small>
                <span class="vsc-cover-title" :class="{ 'is-long': project.title.length > 12 }">
                  {{ project.title }}
                </span>
              </span>

              <!-- Structured Work Card Copy -->
              <span class="vsc-work-copy">
                <span class="vsc-work-top-meta">
                  <span class="vsc-work-index">LJ / {{ String(index + 1).padStart(2, '0') }}</span>
                  <span class="vsc-work-tags">
                    <i class="vsc-work-tag">{{ project.genre || '未分类' }}</i>
                    <i class="vsc-work-tag is-state">{{ formatWorkState(project) }}</i>
                  </span>
                </span>

                <strong class="vsc-work-title" :title="project.title">{{ project.title }}</strong>

                <span class="vsc-work-metrics">
                  <span><b>{{ project.manuscript.chapterCount }}</b> 章</span>
                  <span>{{ formatWords(project.manuscript.wordCount) }}</span>
                </span>

                <span class="vsc-work-chapter" :title="formatLatestChapter(project)">
                  最新：{{ formatLatestChapter(project) }}
                </span>

                <span class="vsc-work-cta">
                  <span>{{ formatCardAction(project) }}</span>
                  <ArrowRight :size="13" aria-hidden="true" />
                </span>
              </span>
            </button>

            <footer class="vsc-work-footer">
              <time
                class="vsc-work-time"
                :datetime="project.manuscript.lastEditedChapter?.updatedAt || project.updated_at"
              >
                {{ formatUpdated(project) }}
              </time>

              <div class="vsc-work-actions" role="group" :aria-label="`管理《${project.title}》`">
                <button
                  type="button"
                  class="vsc-row-icon-btn"
                  :aria-label="`重命名《${project.title}》`"
                  title="重命名作品"
                  @click.stop="beginRename(project)"
                >
                  <Pencil :size="13" />
                </button>
                <button
                  type="button"
                  class="vsc-row-icon-btn"
                  :aria-label="`从列表移除《${project.title}》`"
                  title="从书架移除（保留磁盘文件）"
                  @click.stop="emit('forget', project)"
                >
                  <X :size="13" />
                </button>
                <button
                  type="button"
                  class="vsc-row-icon-btn danger"
                  data-testid="trash-work-item"
                  :aria-label="`将《${project.title}》移入回收站`"
                  title="移入系统回收站"
                  @click.stop="emit('trash', project)"
                >
                  <Trash2 :size="13" />
                </button>
              </div>
            </footer>
          </li>
        </ul>

        <!-- Empty State -->
        <div v-else-if="settled" class="vsc-library-empty" role="status">
          <BookOpen :size="28" :stroke-width="1.5" aria-hidden="true" />
          <h3>{{ localQuery.trim() ? '没有匹配的作品' : '尚无本地作品' }}</h3>
          <p>
            {{
              localQuery.trim()
                ? '请尝试其他书名或题材关键词。'
                : '新建一部作品后将直接进入 AI 创作对话标签页开始构思与写作，或导入现有本地作品文件夹。'
            }}
          </p>
          <div v-if="!localQuery.trim()" class="vsc-empty-actions">
            <button type="button" class="vsc-lib-btn primary" @click="emit('create')">
              <Plus :size="15" aria-hidden="true" />
              <span>新建第一部作品</span>
            </button>
            <button type="button" class="vsc-lib-btn" @click="emit('import-project')">
              <FolderOpen :size="15" aria-hidden="true" />
              <span>导入已有作品</span>
            </button>
          </div>
        </div>
      </section>
    </div>

    <!-- Lightweight Flat Rename Modal -->
    <Teleport to="body">
      <div v-if="renameTarget" class="vsc-rename-scrim" @click.self="renameTarget = null">
        <form
          class="vsc-rename-dialog"
          role="dialog"
          aria-modal="true"
          aria-labelledby="rename-project-heading"
          @submit.prevent="submitRename"
        >
          <h2 id="rename-project-heading">重命名作品</h2>
          <p>仅更新作品显示书名，本地文件夹路径保持不变。</p>
          <label>
            <span>作品名称</span>
            <input
              v-model="renameTitle"
              data-testid="rename-project-title"
              maxlength="120"
              required
              autocomplete="off"
            />
          </label>
          <footer>
            <button type="button" class="vsc-lib-btn" @click="renameTarget = null">取消</button>
            <button
              type="submit"
              class="vsc-lib-btn primary"
              :disabled="!renameTitle.trim() || renameTitle.trim() === renameTarget.title"
            >
              保存
            </button>
          </footer>
        </form>
      </div>
    </Teleport>
  </main>
</template>

<style scoped>
.vsc-minimal-library {
  grid-column: 1 / -1;
  grid-row: 1 / -1;
  display: flex;
  justify-content: center;
  width: 100%;
  height: 100%;
  min-height: 0;
  overflow-y: auto;
  padding: 24px clamp(18px, 3vw, 36px) 36px;
  box-sizing: border-box;
  background: var(--vsc-bg-workbench, var(--canvas));
  color: var(--vsc-fg, var(--ink));
  font-family: var(--vsc-font-sans, var(--sans));
}

:global(:root[data-backdrop="image"]) .vsc-minimal-library {
  background: transparent;
}

.vsc-library-container {
  container: library-showcase / inline-size;
  display: flex;
  flex-direction: column;
  gap: 20px;
  width: min(1140px, 100%);
  min-height: 0;
}

/* Header */
.vsc-library-header {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--vsc-border, var(--line));
}

.vsc-library-title-group {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.vsc-library-eyebrow {
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: 0.1em;
  color: var(--vsc-fg-muted, var(--muted));
}

.vsc-library-title-row {
  display: flex;
  align-items: baseline;
  gap: 10px;
}

.vsc-library-title-row h1 {
  margin: 0;
  font-size: 20px;
  font-weight: 650;
  letter-spacing: -0.01em;
  color: var(--vsc-fg, var(--ink));
}

.vsc-library-count {
  font-size: 12px;
  color: var(--vsc-fg-muted, var(--muted));
}

.vsc-lib-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 12px;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: var(--vsc-radius-sm, 6px);
  background: var(--vsc-bg-editor, var(--surface));
  color: var(--vsc-fg, var(--ink));
  font: 500 12.5px/1 var(--vsc-font-sans, var(--sans));
  cursor: pointer;
  transition: background-color 120ms ease, border-color 120ms ease;
}

.vsc-lib-btn.compact {
  height: 28px;
  padding: 0 10px;
  font-size: 12px;
}

.vsc-lib-btn:hover:not(:disabled) {
  background: var(--vsc-bg-hover, var(--surface-muted));
  border-color: var(--vsc-border-strong, var(--line-strong));
}

.vsc-lib-btn.primary {
  background: var(--vsc-accent, var(--jade));
  border-color: var(--vsc-accent, var(--jade));
  color: var(--vsc-accent-fg, #fff);
}

.vsc-lib-btn.primary:hover:not(:disabled) {
  filter: brightness(1.06);
}

.vsc-lib-btn:disabled {
  opacity: 0.55;
  cursor: default;
}

/* Section Headings */
.vsc-section-heading {
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
}

.vsc-section-rule {
  width: 3px;
  height: 16px;
  border-radius: 2px;
  background: var(--vsc-accent, var(--jade));
  flex: none;
}

.vsc-section-heading h2 {
  margin: 0;
  font-size: 15px;
  font-weight: 650;
  color: var(--vsc-fg, var(--ink));
  white-space: nowrap;
}

/* Band 1: Recent Showcase & 3 Quick Action Cards */
.vsc-showcase-band {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.vsc-showcase-overview {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 244px;
  gap: 14px;
  align-items: stretch;
}

.vsc-recent-books {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;
  min-width: 0;
}

.vsc-recent-books[data-recent-count="2"] {
  grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr);
}

.vsc-recent-books[data-recent-count="3"] {
  grid-template-columns: minmax(0, 1.45fr) repeat(2, minmax(0, 1fr));
}

.vsc-recent-card {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: stretch;
  justify-content: flex-start;
  gap: 8px;
  min-width: 0;
  min-height: 164px;
  padding: 16px 18px 14px;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: 8px;
  background: var(--vsc-bg-editor, var(--surface));
  color: var(--vsc-fg, var(--ink));
  text-align: left;
  cursor: pointer;
  transition: border-color 140ms ease, background-color 140ms ease, transform 140ms ease;
}

.vsc-recent-card.is-primary {
  border-color: color-mix(in srgb, var(--vsc-accent, var(--jade)) 45%, var(--vsc-border, var(--line)));
  background: linear-gradient(
    145deg,
    color-mix(in srgb, var(--vsc-accent, var(--jade)) 8%, var(--vsc-bg-editor, var(--surface))),
    var(--vsc-bg-editor, var(--surface)) 68%
  );
  box-shadow: inset 0 2px 0 var(--vsc-accent, var(--jade));
}

.vsc-recent-card:hover {
  border-color: var(--vsc-accent, var(--jade));
  background: color-mix(in srgb, var(--vsc-accent, var(--jade)) 7%, var(--vsc-bg-editor, var(--surface)));
  transform: translateY(-1px);
}

.vsc-recent-card-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.vsc-recent-eyebrow {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 11.5px;
  font-weight: 500;
  color: var(--vsc-fg-muted, var(--muted));
}

.vsc-recent-bookmark {
  flex: none;
  color: var(--vsc-accent, var(--jade));
  opacity: 0.85;
}

.vsc-recent-title {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  overflow-wrap: anywhere;
  font-size: 18px;
  font-weight: 700;
  line-height: 1.32;
  color: var(--vsc-fg, var(--ink));
}

.vsc-recent-other-title {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  overflow-wrap: anywhere;
  font-size: 15.5px;
  font-weight: 650;
  line-height: 1.35;
  color: var(--vsc-fg, var(--ink));
}

.vsc-recent-chapter {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12px;
  color: var(--vsc-fg-secondary, var(--muted));
}

.vsc-recent-footer {
  margin-top: auto;
  padding-top: 10px;
  border-top: 1px solid color-mix(in srgb, var(--vsc-border, var(--line)) 70%, transparent);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.vsc-recent-stats {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 11.5px;
  font-variant-numeric: tabular-nums;
  color: var(--vsc-fg-muted, var(--muted));
}

.vsc-recent-enter {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--vsc-accent, var(--jade));
}

.vsc-recent-other-arrow {
  flex: none;
  color: var(--vsc-fg-muted, var(--muted));
  transition: transform 140ms ease, color 140ms ease;
}

.vsc-recent-card:hover .vsc-recent-other-arrow {
  color: var(--vsc-accent, var(--jade));
  transform: translateX(2px);
}

/* Welcome Hero when shelf has 0 books */
.vsc-welcome-hero {
  display: flex;
  align-items: center;
  gap: 16px;
  min-height: 164px;
  padding: 20px 24px;
  border: 1px dashed var(--vsc-border-strong, var(--line-strong));
  border-radius: 8px;
  background: var(--vsc-bg-editor, var(--surface));
}

.vsc-welcome-hero.is-pending {
  border-style: solid;
  border-color: var(--vsc-border, var(--line));
  opacity: 0.5;
}

.vsc-welcome-icon {
  flex: none;
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border-radius: 10px;
  background: color-mix(in srgb, var(--vsc-accent, var(--jade)) 12%, var(--vsc-bg-sidebar, var(--surface-muted)));
  color: var(--vsc-accent, var(--jade));
}

.vsc-welcome-copy {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
}

.vsc-welcome-copy h3 {
  margin: 0;
  font-size: 16px;
  font-weight: 650;
  color: var(--vsc-fg, var(--ink));
}

.vsc-welcome-copy p {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.55;
  color: var(--vsc-fg-muted, var(--muted));
}

/* Right 3 Stacked Quick Actions */
.vsc-quick-actions {
  display: grid;
  grid-template-rows: repeat(3, minmax(0, 1fr));
  gap: 8px;
  min-width: 0;
}

.vsc-action-card {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-width: 0;
  padding: 9px 12px;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: 8px;
  background: var(--vsc-bg-editor, var(--surface));
  color: var(--vsc-fg, var(--ink));
  text-align: left;
  cursor: pointer;
  transition: border-color 130ms ease, background-color 130ms ease;
}

.vsc-action-card.is-create {
  border-color: color-mix(in srgb, var(--vsc-accent, var(--jade)) 40%, var(--vsc-border, var(--line)));
  background: color-mix(in srgb, var(--vsc-accent, var(--jade)) 7%, var(--vsc-bg-editor, var(--surface)));
}

.vsc-action-card:hover {
  border-color: var(--vsc-accent, var(--jade));
  background: color-mix(in srgb, var(--vsc-accent, var(--jade)) 12%, var(--vsc-bg-editor, var(--surface)));
}

.vsc-action-badge {
  flex: none;
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: 7px;
  background: var(--vsc-bg-sidebar, var(--surface-muted));
  color: var(--vsc-fg-secondary, var(--ink));
}

.vsc-action-card.is-create .vsc-action-badge {
  background: var(--vsc-accent, var(--jade));
  color: var(--vsc-accent-fg, #fff);
}

.vsc-action-card.is-import .vsc-action-badge {
  background: color-mix(in srgb, var(--vsc-accent, var(--jade)) 14%, var(--vsc-bg-sidebar, var(--surface-muted)));
  color: var(--vsc-accent, var(--jade));
}

.vsc-action-copy {
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.vsc-action-copy strong {
  font-size: 13.5px;
  font-weight: 650;
  line-height: 1.25;
  color: var(--vsc-fg, var(--ink));
}

.vsc-action-copy small {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 11px;
  line-height: 1.3;
  color: var(--vsc-fg-muted, var(--muted));
}

.vsc-action-arrow {
  flex: none;
  color: var(--vsc-fg-muted, var(--muted));
  transition: transform 130ms ease, color 130ms ease;
}

.vsc-action-card:hover .vsc-action-arrow {
  color: var(--vsc-accent, var(--jade));
  transform: translateX(2px);
}

/* Band 2: All Works Gallery */
.vsc-gallery-band {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding-top: 16px;
  border-top: 1px solid var(--vsc-border, var(--line));
  min-height: 0;
}

.vsc-gallery-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px 16px;
}

.vsc-gallery-count-badge {
  padding: 1px 7px;
  border-radius: 10px;
  border: 1px solid var(--vsc-border, var(--line));
  background: var(--vsc-bg-sidebar, var(--surface-muted));
  font-size: 11px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: var(--vsc-fg-muted, var(--muted));
}

.vsc-gallery-controls {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.vsc-library-search {
  display: flex;
  align-items: center;
  gap: 7px;
  width: clamp(200px, 24cqi, 290px);
  height: 30px;
  padding: 0 10px;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: var(--vsc-radius-sm, 6px);
  background: var(--vsc-bg-editor, var(--surface));
  color: var(--vsc-fg-muted, var(--muted));
}

.vsc-library-search:focus-within {
  border-color: var(--vsc-accent, var(--jade));
  color: var(--vsc-fg, var(--ink));
}

.vsc-library-search input {
  flex: 1;
  min-width: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--vsc-fg, var(--ink));
  font: 12.5px var(--vsc-font-sans, var(--sans));
}

.vsc-search-clear {
  display: grid;
  place-items: center;
  padding: 2px;
  border: 0;
  background: transparent;
  color: var(--vsc-fg-muted, var(--muted));
  cursor: pointer;
}

.vsc-library-sort {
  display: inline-flex;
  align-items: center;
  padding: 2px;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: var(--vsc-radius-sm, 6px);
  background: var(--vsc-bg-sidebar, var(--surface-muted));
}

.vsc-sort-chip {
  height: 24px;
  padding: 0 9px;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: var(--vsc-fg-muted, var(--muted));
  font: 500 11.5px var(--vsc-font-sans, var(--sans));
  cursor: pointer;
}

.vsc-sort-chip.active {
  background: var(--vsc-bg-editor, var(--surface));
  color: var(--vsc-fg, var(--ink));
  box-shadow: 0 1px 2px color-mix(in srgb, var(--ink) 8%, transparent);
}

.vsc-display-switch {
  display: inline-flex;
  align-items: center;
  padding: 2px;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: var(--vsc-radius-sm, 6px);
  background: var(--vsc-bg-sidebar, var(--surface-muted));
}

.vsc-display-btn {
  display: grid;
  place-items: center;
  width: 26px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: var(--vsc-fg-muted, var(--muted));
  cursor: pointer;
}

.vsc-display-btn.active {
  background: var(--vsc-accent, var(--jade));
  color: var(--vsc-accent-fg, #fff);
}

/* Works Collection: Grid Book Cards (default) */
.vsc-works-collection {
  margin: 0;
  padding: 0;
  list-style: none;
}

.vsc-works-collection.is-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(296px, 1fr));
  gap: 12px;
}

.vsc-work-card {
  position: relative;
  display: flex;
  flex-direction: column;
  min-width: 0;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: 8px;
  background: var(--vsc-bg-editor, var(--surface));
  overflow: hidden;
  transition: border-color 130ms ease, background-color 130ms ease, transform 130ms ease;
  content-visibility: auto;
  contain-intrinsic-size: auto 156px;
}

.vsc-work-card:hover,
.vsc-work-card:focus-within {
  border-color: var(--vsc-accent, var(--jade));
}

.vsc-works-collection.is-grid .vsc-work-card:hover {
  transform: translateY(-1px);
}

.vsc-book-row-open {
  flex: 1 1 auto;
  display: flex;
  align-items: stretch;
  gap: 13px;
  min-width: 0;
  padding: 13px 14px 11px;
  border: 0;
  background: transparent;
  color: inherit;
  text-align: left;
  cursor: pointer;
}

/* Zero-PNG CSS Book Cover Spine */
.vsc-book-cover {
  position: relative;
  flex: none;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  width: 66px;
  min-height: 94px;
  padding: 8px 7px 9px 10px;
  box-sizing: border-box;
  border-radius: 3px 6px 6px 3px;
  border: 1px solid color-mix(in srgb, var(--vsc-accent, var(--jade)) 34%, var(--vsc-border-strong, var(--line-strong)));
  background: linear-gradient(
    155deg,
    color-mix(in srgb, var(--vsc-accent, var(--jade)) 22%, var(--vsc-bg-sidebar, var(--surface-muted))),
    color-mix(in srgb, var(--vsc-accent, var(--jade)) 10%, var(--vsc-bg-editor, var(--surface)))
  );
  box-shadow: inset 5px 0 0 color-mix(in srgb, var(--vsc-accent, var(--jade)) 32%, transparent);
  overflow: hidden;
}

.vsc-book-cover[data-tone="1"] {
  background: linear-gradient(
    155deg,
    color-mix(in srgb, var(--vsc-accent, var(--jade)) 14%, var(--vsc-bg-sidebar, var(--surface-muted))),
    var(--vsc-bg-sidebar, var(--surface-muted))
  );
}

.vsc-book-cover[data-tone="2"] {
  background: linear-gradient(
    155deg,
    color-mix(in srgb, var(--vsc-accent, var(--jade)) 28%, var(--vsc-bg-editor, var(--surface))),
    color-mix(in srgb, var(--vsc-accent, var(--jade)) 8%, var(--vsc-bg-sidebar, var(--surface-muted)))
  );
}

.vsc-book-cover[data-tone="3"] {
  background: linear-gradient(
    155deg,
    color-mix(in srgb, var(--vsc-fg, var(--ink)) 10%, var(--vsc-bg-sidebar, var(--surface-muted))),
    color-mix(in srgb, var(--vsc-accent, var(--jade)) 14%, var(--vsc-bg-editor, var(--surface)))
  );
}

.vsc-cover-stamp {
  font-size: 9px;
  font-weight: 650;
  letter-spacing: 0.06em;
  color: var(--vsc-fg-muted, var(--muted));
}

.vsc-cover-title {
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
  overflow-wrap: anywhere;
  font-size: 11.5px;
  font-weight: 700;
  line-height: 1.32;
  color: var(--vsc-fg, var(--ink));
}

.vsc-cover-title.is-long {
  font-size: 10.5px;
}

.vsc-work-copy {
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.vsc-work-top-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

.vsc-work-index {
  font-size: 10px;
  font-weight: 650;
  letter-spacing: 0.08em;
  color: var(--vsc-fg-muted, var(--muted));
}

.vsc-work-tags {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
}

.vsc-work-tag {
  padding: 1px 6px;
  border-radius: 4px;
  background: color-mix(in srgb, var(--vsc-accent, var(--jade)) 12%, var(--vsc-bg-sidebar, var(--surface-muted)));
  color: var(--vsc-fg-secondary, var(--ink));
  font: normal 500 10.5px/1.45 var(--vsc-font-sans, var(--sans));
  white-space: nowrap;
}

.vsc-work-tag.is-state {
  background: var(--vsc-bg-sidebar, var(--surface-muted));
  color: var(--vsc-fg-muted, var(--muted));
}

.vsc-work-title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 15px;
  font-weight: 650;
  line-height: 1.35;
  color: var(--vsc-fg, var(--ink));
}

.vsc-work-metrics {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 11.5px;
  font-variant-numeric: tabular-nums;
  color: var(--vsc-fg-secondary, var(--muted));
}

.vsc-work-metrics > span + span {
  padding-inline-start: 8px;
  border-inline-start: 1px solid var(--vsc-border, var(--line));
}

.vsc-work-metrics b {
  font-weight: 650;
  color: var(--vsc-fg, var(--ink));
}

.vsc-work-chapter {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 11.5px;
  color: var(--vsc-fg-muted, var(--muted));
}

.vsc-work-cta {
  margin-top: auto;
  padding-top: 2px;
  display: inline-flex;
  align-items: center;
  align-self: flex-end;
  gap: 4px;
  font-size: 11.5px;
  font-weight: 600;
  color: var(--vsc-accent, var(--jade));
}

.vsc-work-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  height: 30px;
  padding: 0 10px 0 14px;
  border-top: 1px solid color-mix(in srgb, var(--vsc-border, var(--line)) 75%, transparent);
  background: color-mix(in srgb, var(--vsc-bg-sidebar, var(--surface-muted)) 45%, transparent);
}

.vsc-work-time {
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  color: var(--vsc-fg-muted, var(--muted));
  white-space: nowrap;
}

.vsc-work-actions {
  display: flex;
  align-items: center;
  gap: 2px;
}

.vsc-row-icon-btn {
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: var(--vsc-fg-muted, var(--muted));
  cursor: pointer;
}

.vsc-row-icon-btn:hover {
  background: var(--vsc-bg-hover, var(--surface-muted));
  color: var(--vsc-fg, var(--ink));
}

.vsc-row-icon-btn.danger:hover {
  background: color-mix(in srgb, var(--danger, #c93b3b) 14%, transparent);
  color: var(--danger, #c93b3b);
}

/* Works Collection: Compact List Mode */
.vsc-works-collection.is-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.vsc-works-collection.is-list .vsc-work-card {
  flex-direction: row;
  align-items: center;
  contain-intrinsic-size: auto 64px;
}

.vsc-works-collection.is-list .vsc-book-row-open {
  align-items: center;
  padding: 9px 14px;
}

.vsc-works-collection.is-list .vsc-book-cover {
  width: 38px;
  min-height: 48px;
  padding: 4px 4px 4px 6px;
}

.vsc-works-collection.is-list .vsc-cover-stamp {
  display: none;
}

.vsc-works-collection.is-list .vsc-cover-title {
  -webkit-line-clamp: 2;
  font-size: 9.5px;
}

.vsc-works-collection.is-list .vsc-work-copy {
  display: grid;
  grid-template-columns: auto minmax(0, 1.5fr) minmax(120px, 0.75fr) minmax(0, 1.15fr) auto;
  grid-template-rows: auto auto;
  align-items: center;
  column-gap: 14px;
  row-gap: 2px;
}

.vsc-works-collection.is-list .vsc-work-top-meta {
  display: contents;
}

.vsc-works-collection.is-list .vsc-work-index {
  grid-column: 1;
  grid-row: 1 / 3;
  padding: 2px 6px;
  border-radius: 4px;
  background: color-mix(in srgb, var(--vsc-accent, var(--jade)) 12%, var(--vsc-bg-sidebar, var(--surface-muted)));
  color: var(--vsc-accent, var(--jade));
}

.vsc-works-collection.is-list .vsc-work-title {
  grid-column: 2;
  grid-row: 1;
  font-size: 14px;
}

.vsc-works-collection.is-list .vsc-work-tags {
  grid-column: 2;
  grid-row: 2;
}

.vsc-works-collection.is-list .vsc-work-metrics {
  grid-column: 3;
  grid-row: 1 / 3;
  white-space: nowrap;
}

.vsc-works-collection.is-list .vsc-work-chapter {
  grid-column: 4;
  grid-row: 1 / 3;
}

.vsc-works-collection.is-list .vsc-work-cta {
  grid-column: 5;
  grid-row: 1 / 3;
  margin-top: 0;
  padding: 4px 10px;
  border-radius: 6px;
  background: color-mix(in srgb, var(--vsc-accent, var(--jade)) 11%, var(--vsc-bg-sidebar, var(--surface-muted)));
  white-space: nowrap;
}

.vsc-works-collection.is-list .vsc-work-footer {
  flex: none;
  height: auto;
  padding: 0 12px 0 8px;
  border-top: 0;
  border-inline-start: 1px solid var(--vsc-border, var(--line));
  background: transparent;
  gap: 10px;
}

/* Loading & Empty States */
.vsc-library-loading {
  margin: 0;
  padding: 28px 16px;
  text-align: center;
  font-size: 13px;
  color: var(--vsc-fg-muted, var(--muted));
}

.vsc-library-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 40px 20px;
  border: 1px dashed var(--vsc-border, var(--line));
  border-radius: 8px;
  background: var(--vsc-bg-editor, var(--surface));
  text-align: center;
  color: var(--vsc-fg-muted, var(--muted));
}

.vsc-library-empty h3 {
  margin: 4px 0 0;
  font-size: 15px;
  font-weight: 600;
  color: var(--vsc-fg, var(--ink));
}

.vsc-library-empty p {
  margin: 0;
  max-width: 440px;
  font-size: 12.5px;
  line-height: 1.6;
}

.vsc-empty-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 8px;
}

/* Responsive Container Breakpoints (Zero Uneven Orphan Wrapping) */
@container library-showcase (max-width: 920px) {
  /* 3 recent cards: Primary spans top row full-width, 2 secondary sit 1×2 side-by-side below */
  .vsc-recent-books[data-recent-count="3"] {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .vsc-recent-books[data-recent-count="3"] > .vsc-recent-card.is-primary {
    grid-column: 1 / -1;
    min-height: 136px;
  }
  .vsc-recent-books[data-recent-count="3"] > .vsc-recent-card.is-secondary {
    min-height: 126px;
  }

  .vsc-works-collection.is-list .vsc-work-copy {
    grid-template-columns: auto minmax(0, 1.5fr) minmax(110px, 0.8fr) auto;
  }
  .vsc-works-collection.is-list .vsc-work-chapter {
    display: none;
  }
}

@container library-showcase (max-width: 740px) {
  .vsc-showcase-overview {
    grid-template-columns: minmax(0, 1fr);
  }
  /* 3 Quick Actions become 1×3 equal horizontal cards */
  .vsc-quick-actions {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    grid-template-rows: auto;
  }
  .vsc-action-copy small,
  .vsc-action-arrow {
    display: none;
  }
  .vsc-action-card {
    justify-content: center;
    padding: 8px 10px;
  }
  .vsc-action-badge {
    width: 26px;
    height: 26px;
  }
  .vsc-action-copy {
    flex: 0 1 auto;
  }
}

@container library-showcase (max-width: 560px) {
  .vsc-recent-books[data-recent-count="2"],
  .vsc-recent-books[data-recent-count="3"] {
    grid-template-columns: minmax(0, 1fr);
  }
  .vsc-quick-actions {
    grid-template-columns: minmax(0, 1fr);
  }
  .vsc-works-collection.is-list .vsc-work-card {
    flex-direction: column;
    align-items: stretch;
  }
  .vsc-works-collection.is-list .vsc-work-copy {
    grid-template-columns: minmax(0, 1fr) auto;
  }
  .vsc-works-collection.is-list .vsc-work-index {
    display: none;
  }
  .vsc-works-collection.is-list .vsc-work-metrics {
    grid-column: 1;
    grid-row: 3;
  }
  .vsc-works-collection.is-list .vsc-work-footer {
    border-inline-start: 0;
    border-top: 1px solid var(--vsc-border, var(--line));
    padding: 4px 12px;
  }
}

/* Rename Dialog */
.vsc-rename-scrim {
  position: fixed;
  inset: 0;
  z-index: 1120;
  display: grid;
  place-items: center;
  padding: 16px;
  background: rgba(9, 13, 20, 0.46);
  backdrop-filter: blur(2px);
}

.vsc-rename-dialog {
  display: flex;
  flex-direction: column;
  gap: 12px;
  width: min(400px, 100%);
  padding: 20px;
  border: 1px solid var(--vsc-border-strong, var(--line-strong));
  border-radius: 8px;
  background: var(--vsc-bg-editor, var(--surface));
  color: var(--vsc-fg, var(--ink));
  box-shadow: 0 14px 36px rgba(0, 0, 0, 0.24);
}

.vsc-rename-dialog h2 {
  margin: 0;
  font-size: 16px;
  font-weight: 650;
}

.vsc-rename-dialog p {
  margin: 0;
  font-size: 12.5px;
  color: var(--vsc-fg-muted, var(--muted));
}

.vsc-rename-dialog label {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 12.5px;
  font-weight: 500;
}

.vsc-rename-dialog input {
  height: 34px;
  padding: 0 10px;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: var(--vsc-radius-sm, 6px);
  background: var(--vsc-bg-workbench, var(--canvas));
  color: var(--vsc-fg, var(--ink));
  font: 13px var(--vsc-font-sans, var(--sans));
}

.vsc-rename-dialog input:focus {
  outline: 0;
  border-color: var(--vsc-accent, var(--jade));
}

.vsc-rename-dialog footer {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 4px;
}

@media (prefers-reduced-motion: reduce) {
  .vsc-recent-card,
  .vsc-work-card,
  .vsc-recent-other-arrow,
  .vsc-action-arrow {
    transition: none !important;
    transform: none !important;
  }
}
</style>
