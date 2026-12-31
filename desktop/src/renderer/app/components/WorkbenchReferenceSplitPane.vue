<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import WorkbenchIcon from '../../ui/WorkbenchIcon.vue'
import {
  serializeCharactersMd,
  serializeIdeasMd,
  serializeRealmsMd,
  serializeSourcesMd,
  serializeSystemMd
} from '../services/markdown-structured-adapters'
import { useWorkspace } from '../workspace-context'

const workspace = useWorkspace()
const {
  desktop,
  current,
  splitTab,
  activeTab,
  closeSplitEditor,
  promoteSplitToPrimary,
  swapSplitWithPrimary,
  totalOutline,
  selectedVolume,
  volumeOutline,
  selectedId,
  chapterContent,
  chapterOutline,
  plannedChapter,
  plannedChapterContent,
  planningDraft,
  outlineFullCatalog,
  bookProfile,
  foundation,
  powerSystem,
  realms,
  cheatSystem,
  systemTemplate,
  ideas,
  manualSources,
  webSources,
  unifiedMdDrafts
} = workspace

const fetchedBody = ref('')
const fetchedLoading = ref(false)
let fetchSeq = 0

const isSameAsPrimary = computed(() => Boolean(splitTab.value && activeTab.value && splitTab.value.uri === activeTab.value.uri))

const splitPlannedEvents = computed(() => {
  const tab = splitTab.value
  if (!tab || tab.kind !== 'chapter-outline-md') return []
  const chapterId = tab.payload?.chapterId
  if (!chapterId) return []
  const catalogItem = (outlineFullCatalog.value ?? []).find((item: any) => item.id === chapterId)
  const chapterNo = catalogItem?.position ?? chapterId
  const details = planningDraft.value?.chapterDetails ?? []
  for (const vol of details) {
    for (const ch of vol.chapters ?? []) {
      if (ch.chapter === chapterNo || ch.chapter === chapterId) {
        return ch.plannedEvents ?? []
      }
    }
  }
  return []
})

watch(
  () => [
    current.value?.path,
    splitTab.value?.uri,
    splitTab.value?.kind,
    splitTab.value?.payload?.chapterId,
    splitTab.value?.payload?.volume,
    splitTab.value?.payload?.plannedOnly
  ],
  async () => {
    const tab = splitTab.value
    fetchedBody.value = ''
    if (!tab || !current.value) return
    const ticket = ++fetchSeq

    if (tab.kind === 'volume-outline-md' && tab.payload?.volume && tab.payload.volume !== selectedVolume.value) {
      fetchedLoading.value = true
      try {
        const res = await desktop.outlines?.getVolume?.(tab.payload.volume)
        if (ticket === fetchSeq) fetchedBody.value = String(res?.content ?? res ?? '')
      } catch {
        if (ticket === fetchSeq) fetchedBody.value = ''
      } finally {
        if (ticket === fetchSeq) fetchedLoading.value = false
      }
      return
    }

    if (tab.kind === 'chapter-outline-md' && tab.payload?.chapterId) {
      if (tab.payload.plannedOnly && plannedChapter.value?.chapterId !== tab.payload.chapterId) {
        fetchedLoading.value = true
        try {
          const doc = await desktop.outlines?.getPlannedChapter?.(tab.payload.chapterId)
          if (ticket === fetchSeq) fetchedBody.value = String(doc?.content ?? '')
        } catch {
          if (ticket === fetchSeq) fetchedBody.value = ''
        } finally {
          if (ticket === fetchSeq) fetchedLoading.value = false
        }
        return
      }
      if (!tab.payload.plannedOnly && selectedId.value !== tab.payload.chapterId) {
        fetchedLoading.value = true
        try {
          const doc = await desktop.outlines?.getChapter?.(tab.payload.chapterId)
          if (ticket === fetchSeq) fetchedBody.value = String(doc?.content ?? doc ?? '')
        } catch {
          if (ticket === fetchSeq) fetchedBody.value = ''
        } finally {
          if (ticket === fetchSeq) fetchedLoading.value = false
        }
        return
      }
    }

    if (tab.kind === 'manuscript-prose-md' && tab.payload?.chapterId && selectedId.value !== tab.payload.chapterId) {
      fetchedLoading.value = true
      try {
        const doc = await desktop.chapters?.get?.(tab.payload.chapterId)
        if (ticket === fetchSeq) fetchedBody.value = String(doc?.content ?? '')
      } catch {
        if (ticket === fetchSeq) fetchedBody.value = ''
      } finally {
        if (ticket === fetchSeq) fetchedLoading.value = false
      }
    }
  },
  { immediate: true }
)

const renderedMarkdown = computed(() => {
  const tab = splitTab.value
  if (!tab) return ''
  if (tab.kind === 'total-outline-md') {
    return String(totalOutline.value || '').trim() || '（总纲.md 暂无内容）'
  }
  if (tab.kind === 'volume-outline-md') {
    if (tab.payload?.volume === selectedVolume.value) {
      return String(volumeOutline.value || '').trim() || '（本卷卷纲暂无内容）'
    }
    return fetchedBody.value.trim() || '（点击“主栏可写打开”编辑本卷卷纲）'
  }
  if (tab.kind === 'chapter-outline-md') {
    if (tab.payload?.plannedOnly && plannedChapter.value?.chapterId === tab.payload?.chapterId) {
      return String(plannedChapterContent.value || '').trim() || '（独立章纲暂无内容）'
    }
    if (!tab.payload?.plannedOnly && selectedId.value === tab.payload?.chapterId) {
      return String(chapterOutline.value || '').trim() || '（本章章纲暂无内容）'
    }
    return fetchedBody.value.trim() || '（暂无已保存章纲文本）'
  }
  if (tab.kind === 'manuscript-prose-md') {
    if (selectedId.value === tab.payload?.chapterId) {
      return String(chapterContent.value || '').trim() || '（本章正文尚未动笔）'
    }
    return fetchedBody.value.trim() || '（本章正文暂无内容）'
  }
  if (tab.kind === 'setting-md') {
    const leaf = tab.payload?.leafId
    if (leaf === 'profile') {
      const bp = bookProfile.value ?? {}
      return [
        `# 作品定义`,
        `- 题材：${bp.genre || '未设'} ${bp.subgenre ? `/ ${bp.subgenre}` : ''}`,
        `- 篇幅规划：${bp.plannedVolumes || 1} 卷 × 每卷 ${bp.chaptersPerVolume || 30} 章（单章目标 ${bp.targetWordsPerChapter || 3000} 字）`,
        ``,
        `## 核心设想`,
        bp.coreIdea || '（尚未填写）'
      ].join('\n')
    }
    if (leaf === 'world') return String(foundation.value?.worldView || '（世界观暂无内容）')
    if (leaf === 'characters-foundation') {
      return (
        String(unifiedMdDrafts?.characters || serializeCharactersMd(foundation.value?.characters)).trim() ||
        '（人物设定.md 暂无内容）'
      )
    }
    if (leaf === 'realms') {
      return (
        String(
          unifiedMdDrafts?.realms ||
            serializeRealmsMd({ overview: powerSystem.value?.overview, realms: realms.value })
        ).trim() || '（境界与力量.md 暂无内容）'
      )
    }
    if (leaf === 'foreshadow-relations') {
      return String(unifiedMdDrafts?.foreshadows || '').trim() || '（伏笔与关系.md 暂无内容）'
    }
    return (
      String(
        unifiedMdDrafts?.system ||
          serializeSystemMd({ overview: cheatSystem.value?.overview, systemTemplate: systemTemplate.value })
      ).trim() || '（金手指与系统模板.md 暂无内容）'
    )
  }
  if (tab.kind === 'material-md') {
    const leaf = tab.payload?.leafId
    if (leaf === 'ideas') {
      return String(unifiedMdDrafts?.ideas || serializeIdeasMd(ideas.value)).trim() || '（灵感便签.md 暂无内容）'
    }
    if (leaf === 'web-research') {
      return (
        String(unifiedMdDrafts?.['web-research'] || serializeSourcesMd(webSources.value)).trim() ||
        '（联网采风.md 暂无内容）'
      )
    }
    return (
      String(unifiedMdDrafts?.['manual-sources'] || serializeSourcesMd(manualSources.value)).trim() ||
      '（自备资料.md 暂无内容）'
    )
  }
  return `（该工作台视图支持在主栏完整交互）`
})
</script>

<template>
  <aside v-if="splitTab" class="vsc-editor-group vsc-split-reference-group" data-testid="vsc-split-right-pane">
    <header class="vsc-tabstrip">
      <div class="vsc-tabs-scroll">
        <div class="vsc-tab active">
          <WorkbenchIcon :name="splitTab.icon" :size="13" />
          <span class="vsc-tab-label">{{ splitTab.label }}</span>
          <button
            type="button"
            class="vsc-tab-close"
            aria-label="关闭右侧分栏"
            title="关闭右侧对照分栏"
            @click="closeSplitEditor"
          >
            <WorkbenchIcon name="close" :size="12" />
          </button>
        </div>
      </div>
      <div class="vsc-tabstrip-actions">
        <span class="vsc-breadcrumb-readonly-hint">只读对照</span>
        <button
          v-if="!isSameAsPrimary"
          type="button"
          class="vsc-inline-btn"
          title="交换左右两栏文档，使右侧文档切换到主栏进行可写编辑"
          data-testid="swap-split-panes"
          @click="swapSplitWithPrimary"
        >
          交换左右栏
        </button>
        <button
          v-if="!isSameAsPrimary"
          type="button"
          class="vsc-inline-btn"
          title="在主编辑栏可写打开此文档"
          @click="promoteSplitToPrimary"
        >
          主栏编辑
        </button>
      </div>
    </header>

    <div class="vsc-editor-canvas vsc-split-reference-body">
      <p v-if="fetchedLoading" class="vsc-split-status" role="status">正在读取 .md 对照内容…</p>

      <section v-if="splitTab.kind === 'chapter-outline-md' && splitPlannedEvents.length" class="vsc-chronicle-plan-card">
        <header>
          <WorkbenchIcon name="chronicle" :size="14" />
          <b>本章同步产出的纪事计划（四要素）</b>
        </header>
        <div class="vsc-chronicle-plan-list">
          <article v-for="(ev, idx) in splitPlannedEvents" :key="idx" class="vsc-chronicle-plan-item">
            <div class="vsc-chronicle-plan-meta">
              <span>时间：{{ ev.time || '本章阶段' }}</span>
              <span>地点：{{ ev.location || '待定' }}</span>
              <span>人物：{{ Array.isArray(ev.characters) ? ev.characters.join('、') : ev.characters || '主角' }}</span>
            </div>
            <p>{{ ev.event }}</p>
            <small v-if="ev.result">结果：{{ ev.result }}</small>
          </article>
        </div>
      </section>

      <pre class="vsc-split-markdown-pre">{{ renderedMarkdown }}</pre>
    </div>
  </aside>
</template>

<style scoped>
.vsc-split-reference-body {
  padding: 16px 20px;
  gap: 14px;
}

.vsc-split-status {
  margin: 0;
  color: var(--vsc-fg-muted);
  font-size: 12px;
}

.vsc-split-markdown-pre {
  margin: 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  font: 400 13.5px/1.8 var(--sans);
  color: var(--vsc-fg);
}

.vsc-chronicle-plan-card {
  padding: 12px 14px;
  border: 1px solid var(--vsc-border);
  border-radius: var(--vsc-radius-md);
  background: var(--vsc-bg-sidebar);
}

.vsc-chronicle-plan-card > header {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 8px;
  font-size: 12.5px;
  color: var(--vsc-accent);
}

.vsc-chronicle-plan-list {
  display: grid;
  gap: 8px;
}

.vsc-chronicle-plan-item {
  padding: 8px 10px;
  border: 1px solid var(--vsc-border);
  border-radius: var(--vsc-radius-sm);
  background: var(--vsc-bg-editor);
  font-size: 12px;
}

.vsc-chronicle-plan-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  color: var(--vsc-fg-muted);
  font-size: 11px;
  margin-bottom: 4px;
}

.vsc-chronicle-plan-item p {
  margin: 0;
  color: var(--vsc-fg);
  line-height: 1.55;
}

.vsc-chronicle-plan-item small {
  display: block;
  margin-top: 4px;
  color: var(--vsc-fg-secondary);
}
</style>
