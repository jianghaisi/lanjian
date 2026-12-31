<script setup lang="ts">
import DialogTransition from './DialogTransition.vue'
import WorkbenchIcon from './WorkbenchIcon.vue'
import UiButton from './UiButton.vue'

/**
 * 应用级扁平模态框外壳（VS Code × Meta Astryx 桌面标准）：
 * 1px 细边框、8px 圆角、柔和阴影、无障碍焦点管理与底部统一动作栏。
 */
defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    open: boolean
    title: string
    eyebrow?: string
    description?: string
    testId?: string
    /** 关闭按钮的无障碍名称；为空则不显示关闭按钮。 */
    closeLabel?: string
    closeDisabled?: boolean
    readingKey?: string
    /** 正文较多、需要固定最小高度时使用（如运行中的任务）。 */
    tall?: boolean
  }>(),
  {
    eyebrow: '',
    description: '',
    testId: undefined,
    closeLabel: '关闭',
    closeDisabled: false,
    readingKey: undefined,
    tall: false
  }
)

const emit = defineEmits<{ close: [] }>()
const titleId = `ui-dialog-title-${Math.random().toString(36).slice(2, 10)}`
function requestClose() {
  if (!props.closeDisabled) emit('close')
}
</script>

<template>
  <Teleport to="body">
    <DialogTransition :reading-key="readingKey" @escape="requestClose">
      <div v-if="open" class="ui-dialog-backdrop" @click.self="requestClose">
        <section
          class="ui-dialog"
          :class="{ tall }"
          :data-testid="testId"
          role="dialog"
          aria-modal="true"
          :aria-labelledby="titleId"
          v-bind="$attrs"
        >
          <header class="ui-dialog-header">
            <div>
              <small v-if="eyebrow">{{ eyebrow }}</small>
              <h2 :id="titleId">{{ title }}</h2>
              <p v-if="description">{{ description }}</p>
            </div>
            <UiButton
              v-if="closeLabel"
              variant="ghost"
              icon-only
              size="sm"
              type="button"
              :disabled="closeDisabled"
              :aria-label="closeLabel"
              @click="requestClose"
            >
              <WorkbenchIcon name="close" :size="15" />
            </UiButton>
          </header>
          <div class="ui-dialog-body" data-dialog-reading><slot /></div>
          <footer v-if="$slots.actions" class="ui-dialog-footer"><slot name="actions" /></footer>
        </section>
      </div>
    </DialogTransition>
  </Teleport>
</template>

<style scoped>
.ui-dialog-backdrop {
  position: fixed;
  inset: 0;
  z-index: 1100;
  display: grid;
  place-items: center;
  padding: 20px;
  background: color-mix(in srgb, var(--ink, #0d1117) 38%, transparent);
  backdrop-filter: blur(4px);
}

.ui-dialog {
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  width: min(540px, calc(100vw - 36px));
  max-height: min(78dvh, 700px);
  border: 1px solid var(--vsc-border-strong, var(--line-strong));
  border-radius: var(--vsc-radius-md, 8px);
  background: var(--vsc-bg-editor, var(--surface-raised));
  color: var(--vsc-fg, var(--ink));
  box-shadow: 0 20px 52px color-mix(in srgb, var(--ink, #000000) 28%, transparent);
}

.ui-dialog.tall {
  min-height: min(300px, calc(100dvh - 40px));
}

.ui-dialog-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  flex: none;
  padding: 16px 20px 12px;
  border-bottom: 1px solid var(--vsc-border, var(--line));
}

.ui-dialog-header > div {
  min-width: 0;
}

.ui-dialog-header small {
  display: block;
  margin-bottom: 2px;
  color: var(--vsc-fg-muted, var(--muted));
  font: 600 10.5px/1.35 var(--sans);
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.ui-dialog-header h2 {
  margin: 0;
  color: var(--vsc-fg, var(--ink));
  font: 600 15.5px/1.35 var(--sans);
}

.ui-dialog-header p {
  margin: 6px 0 0;
  color: var(--vsc-fg-secondary, var(--ink-2));
  font: 400 12.5px/1.55 var(--sans);
}

.ui-dialog-body {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: 16px 20px;
  color: var(--vsc-fg-secondary, var(--ink-2));
  font: 400 13px/1.65 var(--sans);
}

.ui-dialog-body :deep(> p:first-child) {
  margin-top: 0;
}

.ui-dialog-footer {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 8px;
  flex: none;
  padding: 12px 20px 14px;
  border-top: 1px solid var(--vsc-border, var(--line));
  background: var(--vsc-bg-sidebar, var(--surface));
  border-radius: 0 0 var(--vsc-radius-md, 8px) var(--vsc-radius-md, 8px);
}

@media (max-width: 540px) {
  .ui-dialog-header {
    padding: 14px 16px 10px;
  }
  .ui-dialog-body {
    padding: 14px 16px;
  }
  .ui-dialog-footer {
    padding: 10px 16px 12px;
  }
}
</style>
