<script setup lang="ts">
import { computed, ref } from 'vue'
import AnnotatedDocumentEditor from '../../document-review/AnnotatedDocumentEditor.vue'
import UiDialog from '../../../ui/UiDialog.vue'
import UiAlert from '../../../ui/feedback/UiAlert.vue'
import WorkbenchIcon from '../../../ui/WorkbenchIcon.vue'
import { useWorkspace } from '../../../app/workspace-context'
import type { UnifiedMdDocKey } from '../../../app/composables/use-unified-markdown-documents'

const props = defineProps<{
  docKey: 'world' | UnifiedMdDocKey
}>()

const workspace = useWorkspace()
const {
  current,
  foundation,
  foundationSaveState,
  foundationSectionRunning,
  foundationGenerationPreview,
  saveFoundation,
  assistantPresented,
  editorFocusMode,
  toggleGuidance,
  unifiedMdDrafts,
  unifiedMdSaveStates,
  unifiedMdSaveErrors,
  updateUnifiedMarkdown,
  persistUnifiedMarkdown,
  researchQuery,
  researchResult,
  researchProgress,
  runResearch,
  cancelResearch,
  addResearchToMaterials,
  rehydrateUnifiedMarkdown
} = workspace

const webSearchDialogOpen = ref(false)

const DOC_META: Record<
  'world' | UnifiedMdDocKey,
  {
    label: string
    fieldId: string
    placeholder: string
  }
> = {
  world: {
    label: '世界观',
    fieldId: 'AppShell.foundation.worldView',
    placeholder: '直接写下本书时代背景、地理空间、社会秩序、力量铁律与核心矛盾……'
  },
  characters: {
    label: '人物设定',
    fieldId: 'UnifiedMd.characters',
    placeholder: '按 Markdown 二级标题书写人物设定，例如：\n\n## 陆知微\n天枢阁观星人，性格克制冷静，开篇身处……\n\n## 沈骁\n北境镇关将领，与主角因……产生交集。'
  },
  realms: {
    label: '境界与力量',
    fieldId: 'UnifiedMd.realms',
    placeholder: '# 力量体系总述\n描述本书力量来源、修炼/晋升代价与能力上限……\n\n# 境界等级\n## 1. 第一境名称\n能力边界、突破条件与典型表现……'
  },
  system: {
    label: '金手指与系统模板',
    fieldId: 'UnifiedMd.system',
    placeholder: '# 金手指与特殊优势\n描述主角独有优势、限制与代价……\n\n# 系统界面固定模板\n```text\n【系统提示：{事件}】\n当前状态：{数值}\n```'
  },
  foreshadows: {
    label: '伏笔与人物关系',
    fieldId: 'UnifiedMd.foreshadows',
    placeholder: '# 伏笔追踪\n## 青铜断剑残纹（待回收）\n- [第 01 章 · 埋设] 寒潭底拾得断剑，内侧刻有北境古星图残纹\n- [预计回收] 第三卷天枢秘境开启时揭晓身世\n\n# 人物与势力关系\n- **陆知微** → 师承 / 暗中调查 → **观星阁阁主**\n- **镇北军** → 表面依附、实则提防 → **朝堂枢密院**'
  },
  ideas: {
    label: '灵感便签',
    fieldId: 'UnifiedMd.ideas',
    placeholder: '随手记录灵感片段（每个 `## 标题` 自动归档为一条便签）：\n\n## 雨夜青铜罗盘逆转\n开篇风雪夜罗盘逆转半寸，引出地下古星图……'
  },
  'manual-sources': {
    label: '自备资料',
    fieldId: 'UnifiedMd.manualSources',
    placeholder: '整理参考资料与考据笔记（每个 `## 标题` 自动同步为一条参考资料）：\n\n## 唐代边镇军制考据\n烽燧制度与折冲府编制要点……'
  },
  'web-research': {
    label: '联网采风',
    fieldId: 'UnifiedMd.webSources',
    placeholder: '可直接手写采风资料，或点右上角「联网检索」抓取网页资料并自动带来源链接写入此处……'
  }
}

const meta = computed(() => DOC_META[props.docKey])

const contentValue = computed({
  get() {
    if (props.docKey === 'world') {
      return String(foundation.value?.worldView ?? '')
    }
    return String(unifiedMdDrafts[props.docKey] ?? '')
  },
  set(next: string) {
    if (props.docKey === 'world') {
      foundation.value.worldView = next
      return
    }
    updateUnifiedMarkdown(props.docKey, next)
  }
})

const previewStream = computed(() => {
  if (
    props.docKey === 'world' &&
    foundationSectionRunning.value === 'worldView' &&
    foundationGenerationPreview.value?.transport === 'stream'
  ) {
    return foundationGenerationPreview.value.content
  }
  return null
})

const currentSaveState = computed<'saved' | 'dirty' | 'saving' | 'error'>(() => {
  if (props.docKey === 'world') {
    const s = foundationSaveState.value
    if (s === 'saving') return 'saving'
    if (s === 'error') return 'error'
    if (s === 'pending') return 'dirty'
    return 'saved'
  }
  return unifiedMdSaveStates[props.docKey] || 'saved'
})

const currentSaveError = computed(() => {
  if (props.docKey === 'world') return ''
  return unifiedMdSaveErrors[props.docKey] || ''
})

const savedStatusText = computed(() => {
  const s = currentSaveState.value
  if (s === 'saving') return '正在保存…'
  if (s === 'dirty') return '有改动，自动保存中'
  if (s === 'error') return currentSaveError.value || '保存失败'
  return '已自动保存'
})

const assistantFieldBinding = computed(() => ({
  id: meta.value.fieldId,
  read: () => contentValue.value,
  write: (val: unknown) => {
    contentValue.value = String(val ?? '')
    void handleImmediateSave()
  }
}))

async function handleImmediateSave() {
  if (props.docKey === 'world') {
    await saveFoundation()
    return
  }
  await persistUnifiedMarkdown(props.docKey)
}

async function adoptWebResearchIntoMd() {
  await addResearchToMaterials()
  rehydrateUnifiedMarkdown(['web-research'])
  webSearchDialogOpen.value = false
}

defineExpose({
  openWebSearchDialog: () => {
    webSearchDialogOpen.value = true
  }
})
</script>

<template>
  <div class="unified-md-doc-host" :data-testid="`unified-md-editor-${docKey}`">
    <AnnotatedDocumentEditor
      :work-item-id="current.id"
      kind="total"
      :document-label="meta.label"
      :title-prefix="meta.label"
      :document-title="current.title"
      v-model="contentValue"
      :preview-content="previewStream"
      :document-key="`${current?.path}:unified-md:${docKey}`"
      :hide-history="true"
      :aria-label="`${meta.label} Markdown 内容`"
      :placeholder="meta.placeholder"
      :save-state="currentSaveState"
      :save-error-message="currentSaveError"
      :saved-label="savedStatusText"
      :assistant-open="assistantPresented"
      :assistant-field="assistantFieldBinding"
      @save="handleImmediateSave"
      @focus-mode="editorFocusMode = $event"
      @assistant-toggle="assistantPresented = !assistantPresented"
      @guidance="toggleGuidance"
    />

    <!-- Optional Clean Web Research Modal for 素材/联网采风.md -->
    <UiDialog
      v-if="docKey === 'web-research'"
      :open="webSearchDialogOpen"
      eyebrow="素材 · 联网采风"
      title="检索资料并追加至 联网采风.md"
      description="检索完成后可核对摘要与来源链接，一键写入当前 Markdown 文档。"
      test-id="web-research-quick-dialog"
      @close="webSearchDialogOpen = false"
    >
      <div class="vsc-web-research-dialog-body">
        <form class="vsc-web-research-form" @submit.prevent="runResearch">
          <input
            v-model="researchQuery"
            type="search"
            class="vsc-web-research-input"
            placeholder="输入要考据的时代制度、器物、地理或设定关键词…"
            aria-label="联网采风关键词"
          />
          <button
            v-if="researchProgress?.status === 'running'"
            type="button"
            class="vsc-inline-btn"
            @click="cancelResearch"
          >
            停止检索
          </button>
          <button
            v-else
            type="submit"
            class="vsc-inline-btn primary"
            :disabled="!String(researchQuery || '').trim()"
          >
            <WorkbenchIcon name="globe" :size="13" />
            <span>开始检索</span>
          </button>
        </form>

        <UiAlert
          v-if="researchProgress?.status === 'running'"
          tone="info"
          density="compact"
          :description="researchProgress.detail || '正在检索网页资料…'"
        />

        <div v-if="researchResult" class="vsc-web-research-preview">
          <pre>{{ researchResult.content }}</pre>
          <ul v-if="researchResult.sources?.length" class="vsc-web-research-links">
            <li v-for="src in researchResult.sources" :key="src.url">
              <span>{{ src.title }}</span>
              <small>{{ src.url }}</small>
            </li>
          </ul>
        </div>
      </div>

      <template #actions>
        <button type="button" class="vsc-inline-btn" @click="webSearchDialogOpen = false">关闭</button>
        <button
          v-if="researchResult?.sources?.length"
          type="button"
          class="vsc-inline-btn primary"
          @click="adoptWebResearchIntoMd"
        >
          追加到 联网采风.md
        </button>
      </template>
    </UiDialog>
  </div>
</template>

<style scoped>
.unified-md-doc-host {
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
}

.vsc-web-research-dialog-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.vsc-web-research-form {
  display: flex;
  gap: 8px;
}

.vsc-web-research-input {
  flex: 1 1 auto;
  height: 34px;
  padding: 0 10px;
  border: 1px solid var(--vsc-border-strong, var(--line-strong));
  border-radius: 6px;
  background: var(--vsc-bg-input, var(--surface));
  color: var(--vsc-fg, var(--ink));
  font: 13px var(--vsc-font-sans, var(--sans));
}

.vsc-web-research-preview {
  max-height: 44vh;
  overflow: auto;
  padding: 12px;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: 6px;
  background: var(--vsc-bg-sidebar, var(--surface-muted));
}

.vsc-web-research-preview pre {
  margin: 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  font: 13px/1.7 var(--vsc-font-sans, var(--sans));
}

.vsc-web-research-links {
  margin: 10px 0 0;
  padding-top: 8px;
  border-top: 1px solid var(--vsc-border, var(--line));
  list-style: none;
  padding-inline-start: 0;
  display: grid;
  gap: 4px;
  font-size: 12px;
}

.vsc-web-research-links li {
  display: flex;
  flex-direction: column;
}

.vsc-web-research-links small {
  color: var(--vsc-fg-muted, var(--muted));
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
