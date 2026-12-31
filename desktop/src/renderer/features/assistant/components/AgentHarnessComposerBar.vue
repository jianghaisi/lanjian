<script setup lang="ts">
import { computed } from 'vue'
import WorkbenchIcon from '../../../ui/WorkbenchIcon.vue'
import {
  AGENT_HARNESS_MODES,
  type AgentHarnessMode,
  type AgentHarnessSlashSkill
} from '../../../../contracts/assistant/agent-harness-protocol'
import type {
  HarnessMentionDocument,
  HarnessModelChoice
} from '../services/agent-harness-composer'

const props = defineProps<{
  section: 'context' | 'controls'
  mode: AgentHarnessMode
  activeDoc?: { relativePath: string; label: string } | null
  includeActiveDoc: boolean
  selectedCharacters: number
  attachedDocs: HarnessMentionDocument[]
  mentionOpen: boolean
  mentionItems: HarnessMentionDocument[]
  mentionHighlight: number
  skillOpen: boolean
  skillItems: AgentHarnessSlashSkill[]
  skillHighlight: number
  modelChoices: HarnessModelChoice[]
  selectedModelKey: string
}>()

const emit = defineEmits<{
  'update:mode': [mode: AgentHarnessMode]
  'update:includeActiveDoc': [include: boolean]
  'update:selectedModelKey': [key: string]
  toggleMentionPicker: []
  toggleSkillPicker: []
  selectMention: [doc: HarnessMentionDocument]
  removeAttached: [relativePath: string]
  openDoc: [relativePath: string]
  selectSkill: [skill: AgentHarnessSlashSkill]
  closePopovers: []
}>()

const activeFileShortLabel = computed(() => {
  if (!props.activeDoc?.relativePath) return ''
  return props.activeDoc.relativePath.split('/').at(-1) || props.activeDoc.label
})

const isActiveDocAlreadyAttached = computed(() =>
  Boolean(
    props.activeDoc?.relativePath &&
      props.attachedDocs.some(doc => doc.relativePath === props.activeDoc?.relativePath)
  )
)
</script>

<template>
  <!-- Top Context Strip + Floating @Mention & /Skill Popovers -->
  <div v-if="section === 'context'" class="harness-context-zone" data-testid="harness-context-strip">
    <!-- Floating @ .md File Mention Picker -->
    <div
      v-if="mentionOpen"
      class="harness-floating-menu"
      role="listbox"
      aria-label="引用作品 Markdown 文档"
      data-testid="harness-mention-popover"
    >
      <header class="harness-menu-header">
        <span>引用作品 .md 文档（↑↓ 选择 · Enter 附加）</span>
        <button type="button" class="harness-menu-close" aria-label="关闭文件选择" @click="emit('closePopovers')">
          <WorkbenchIcon name="close" :size="11" />
        </button>
      </header>
      <div v-if="!mentionItems.length" class="harness-menu-empty">没有匹配的 `.md` 文档</div>
      <button
        v-for="(item, idx) in mentionItems"
        :key="item.key"
        type="button"
        role="option"
        class="harness-menu-option"
        :class="{ active: idx === mentionHighlight }"
        :aria-selected="idx === mentionHighlight"
        :data-testid="`harness-mention-item-${item.key}`"
        @mousedown.prevent="emit('selectMention', item)"
      >
        <WorkbenchIcon name="file-md" :size="13" />
        <span class="harness-menu-main">{{ item.relativePath }}</span>
        <small class="harness-menu-badge">{{ item.badge }}</small>
      </button>
    </div>

    <!-- Floating / Slash Skill Menu -->
    <div
      v-if="skillOpen"
      class="harness-floating-menu"
      role="listbox"
      aria-label="快捷写作技能指令"
      data-testid="harness-skill-popover"
    >
      <header class="harness-menu-header">
        <span>快捷创作技能（↑↓ 选择 · Enter 填入）</span>
        <button type="button" class="harness-menu-close" aria-label="关闭技能列表" @click="emit('closePopovers')">
          <WorkbenchIcon name="close" :size="11" />
        </button>
      </header>
      <div v-if="!skillItems.length" class="harness-menu-empty">没有匹配的 `/` 技能</div>
      <button
        v-for="(skill, idx) in skillItems"
        :key="skill.id"
        type="button"
        role="option"
        class="harness-menu-option"
        :class="{ active: idx === skillHighlight }"
        :aria-selected="idx === skillHighlight"
        :data-testid="`harness-skill-item-${skill.id}`"
        @mousedown.prevent="emit('selectSkill', skill)"
      >
        <code class="harness-skill-cmd">{{ skill.command }}</code>
        <span class="harness-menu-main">{{ skill.description }}</span>
        <small class="harness-menu-badge">{{ skill.recommendedMode.toUpperCase() }}</small>
      </button>
    </div>

    <!-- Compact Context Chips Row -->
    <div class="harness-chips-row">
      <button
        type="button"
        class="harness-trigger-chip"
        data-testid="harness-open-mention-picker"
        title="附加作品内的任意 .md 文档作为上下文（也可直接在输入框键入 @）"
        @click="emit('toggleMentionPicker')"
      >
        <span>@ 引用</span>
      </button>

      <button
        type="button"
        class="harness-trigger-chip"
        data-testid="harness-open-skill-picker"
        title="选择快捷写作技能（也可在输入框开头键入 /）"
        @click="emit('toggleSkillPicker')"
      >
        <span>/ 技能</span>
      </button>

      <button
        v-if="activeDoc?.relativePath && !isActiveDocAlreadyAttached"
        type="button"
        class="harness-doc-chip"
        :class="{ active: includeActiveDoc, muted: !includeActiveDoc }"
        data-testid="harness-active-doc-chip"
        :title="
          includeActiveDoc
            ? `已自动关联当前活动文档：${activeDoc.relativePath}（点击可取消本次携带）`
            : `已暂停携带当前文档：${activeDoc.relativePath}（点击重新关联）`
        "
        @click="emit('update:includeActiveDoc', !includeActiveDoc)"
      >
        <WorkbenchIcon name="file-md" :size="11" />
        <span class="harness-chip-label">{{ activeFileShortLabel }}</span>
      </button>

      <span
        v-if="selectedCharacters > 0"
        class="harness-doc-chip selection"
        data-testid="harness-selection-chip"
        :title="`已自动关联编辑器当前选中文本（共 ${selectedCharacters} 字）`"
      >
        <WorkbenchIcon name="edit" :size="11" />
        <span class="harness-chip-label">选区 {{ selectedCharacters }} 字</span>
      </span>

      <span
        v-for="doc in attachedDocs"
        :key="doc.relativePath"
        class="harness-doc-chip attached"
        data-testid="harness-attached-doc-chip"
      >
        <button
          type="button"
          class="harness-attached-open"
          :title="`点击打开 ${doc.relativePath}`"
          @click="emit('openDoc', doc.relativePath)"
        >
          <WorkbenchIcon name="file-md" :size="11" />
          <span class="harness-chip-label">{{ doc.label }}</span>
        </button>
        <button
          type="button"
          class="harness-attached-remove"
          :aria-label="`移除引用 ${doc.label}`"
          title="移除此文档引用"
          @click="emit('removeAttached', doc.relativePath)"
        >
          <WorkbenchIcon name="close" :size="10" />
        </button>
      </span>
    </div>
  </div>

  <!-- Bottom Inline Harness Mode & Model Switcher -->
  <div v-else class="harness-controls-inline">
    <div
      class="harness-mode-segmented"
      role="radiogroup"
      aria-label="AI 协作模式"
      data-testid="harness-mode-selector"
    >
      <button
        v-for="m in AGENT_HARNESS_MODES"
        :key="m.id"
        type="button"
        role="radio"
        class="harness-mode-btn"
        :class="{ active: mode === m.id }"
        :aria-checked="mode === m.id"
        :title="`${m.label}：${m.description}`"
        :data-testid="`harness-mode-${m.id}`"
        @click="emit('update:mode', m.id)"
      >
        {{ m.shortLabel }}
      </button>
    </div>

    <label v-if="modelChoices.length > 0" class="harness-model-picker" title="快速切换本轮对话使用的模型">
      <select
        class="harness-model-select"
        aria-label="对话模型选择"
        data-testid="harness-model-select"
        :value="selectedModelKey"
        @change="emit('update:selectedModelKey', ($event.target as HTMLSelectElement).value)"
      >
        <option v-for="choice in modelChoices" :key="choice.key" :value="choice.key">
          {{ choice.label }}
        </option>
      </select>
    </label>
  </div>
</template>

<style scoped>
.harness-context-zone {
  position: relative;
  padding: 6px 8px 2px;
  border-bottom: 1px solid color-mix(in srgb, var(--vsc-border, var(--line)) 65%, transparent);
}

.harness-chips-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
}

.harness-trigger-chip {
  display: inline-flex;
  align-items: center;
  height: 20px;
  padding: 0 6px;
  border: 1px dashed var(--vsc-border-strong, var(--line-strong));
  border-radius: 4px;
  background: transparent;
  color: var(--vsc-fg-secondary, var(--muted));
  font: 500 11px/1 var(--sans);
  cursor: pointer;
  transition: border-color 100ms ease, color 100ms ease, background-color 100ms ease;
}

.harness-trigger-chip:hover {
  border-style: solid;
  border-color: var(--vsc-accent, var(--jade));
  background: var(--vsc-accent-soft, var(--surface-muted));
  color: var(--vsc-fg, var(--ink));
}

.harness-doc-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 20px;
  max-width: 170px;
  padding: 0 6px;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: 4px;
  background: var(--vsc-bg-sidebar, var(--surface-muted));
  color: var(--vsc-fg, var(--ink));
  font: 500 11px/1 var(--sans);
}

button.harness-doc-chip {
  cursor: pointer;
}

.harness-doc-chip.active {
  border-color: color-mix(in srgb, var(--vsc-accent, var(--jade)) 58%, var(--vsc-border, var(--line)));
  background: color-mix(in srgb, var(--vsc-accent, var(--jade)) 12%, var(--vsc-bg-editor, var(--surface)));
}

.harness-doc-chip.muted {
  opacity: 0.56;
  text-decoration: line-through;
}

.harness-doc-chip.selection {
  border-color: color-mix(in srgb, var(--vsc-accent, var(--jade)) 68%, transparent);
  color: var(--vsc-accent, var(--jade));
}

.harness-doc-chip.attached {
  padding-right: 2px;
  border-color: color-mix(in srgb, var(--vsc-accent, var(--jade)) 52%, var(--vsc-border, var(--line)));
}

.harness-attached-open {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
}

.harness-attached-remove {
  display: grid;
  place-items: center;
  width: 16px;
  height: 16px;
  padding: 0;
  border: 0;
  border-radius: 3px;
  background: transparent;
  color: var(--vsc-fg-muted, var(--muted));
  cursor: pointer;
}

.harness-attached-remove:hover {
  background: var(--vsc-hover, var(--surface));
  color: var(--vsc-fg, var(--ink));
}

.harness-chip-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.harness-floating-menu {
  position: absolute;
  left: 4px;
  right: 4px;
  bottom: calc(100% + 6px);
  z-index: 90;
  max-height: 240px;
  overflow-y: auto;
  padding: 4px;
  border: 1px solid var(--vsc-border-strong, var(--line-strong));
  border-radius: 6px;
  background: var(--vsc-bg-editor, var(--surface));
  box-shadow: var(--vsc-shadow-popover, 0 10px 28px color-mix(in srgb, var(--ink) 18%, transparent));
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.harness-menu-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 3px 6px 5px;
  border-bottom: 1px solid var(--vsc-border, var(--line));
  color: var(--vsc-fg-muted, var(--muted));
  font: 500 11px/1.3 var(--sans);
}

.harness-menu-close {
  display: grid;
  place-items: center;
  width: 18px;
  height: 18px;
  padding: 0;
  border: 0;
  border-radius: 3px;
  background: transparent;
  color: inherit;
  cursor: pointer;
}

.harness-menu-empty {
  padding: 8px;
  color: var(--vsc-fg-muted, var(--muted));
  font: 400 11.5px/1.4 var(--sans);
}

.harness-menu-option {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  min-height: 26px;
  padding: 4px 7px;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: var(--vsc-fg, var(--ink));
  font: 400 12px/1.35 var(--sans);
  text-align: left;
  cursor: pointer;
}

.harness-menu-option:hover,
.harness-menu-option.active {
  background: var(--vsc-list-active-bg, var(--vsc-accent-soft, var(--surface-muted)));
}

.harness-skill-cmd {
  flex: none;
  padding: 1px 5px;
  border-radius: 3px;
  background: color-mix(in srgb, var(--vsc-accent, var(--jade)) 15%, transparent);
  color: var(--vsc-accent, var(--jade));
  font: 600 11px/1.3 var(--mono, var(--sans));
}

.harness-menu-main {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.harness-menu-badge {
  flex: none;
  color: var(--vsc-fg-muted, var(--muted));
  font: 500 10.5px/1 var(--sans);
}

.harness-controls-inline {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
  flex: 1 1 auto;
}

.harness-mode-segmented {
  display: inline-flex;
  align-items: center;
  padding: 1px;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: 5px;
  background: var(--vsc-bg-sidebar, var(--surface-muted));
  flex: none;
}

.harness-mode-btn {
  height: 22px;
  padding: 0 7px;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: var(--vsc-fg-muted, var(--muted));
  font: 600 11px/1 var(--sans);
  cursor: pointer;
  transition: background-color 100ms ease, color 100ms ease;
}

.harness-mode-btn:hover {
  color: var(--vsc-fg, var(--ink));
}

.harness-mode-btn.active {
  background: var(--vsc-bg-editor, var(--surface));
  color: var(--vsc-accent, var(--jade));
  box-shadow: 0 1px 2px color-mix(in srgb, var(--ink) 10%, transparent);
}

.harness-model-picker {
  display: inline-flex;
  align-items: center;
  min-width: 0;
  max-width: 155px;
}

.harness-model-select {
  width: 100%;
  height: 24px;
  padding: 0 6px;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: 4px;
  background: var(--vsc-bg-sidebar, var(--surface-muted));
  color: var(--vsc-fg-secondary, var(--ink));
  font: 500 11px/1 var(--sans);
  text-overflow: ellipsis;
  cursor: pointer;
}

.harness-model-select:focus-visible {
  outline: 1px solid var(--vsc-accent, var(--jade));
  border-color: var(--vsc-accent, var(--jade));
}
</style>
