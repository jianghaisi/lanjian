<script setup>
import { computed, onMounted, ref } from 'vue'

/**
 * 项目级自动化档控件（PRD R4）。
 * 档位写进作品配置；连写只调用主进程的同名入口，界面不自己判断门禁。
 */
const props = defineProps({
  chapterId: { type: Number, default: 0 },
  disabled: Boolean
})
const emit = defineEmits(['refresh', 'notice'])

const desktop = window.novelDesktop
const levels = [
  { value: 'manual', label: 'manual · 人工逐章确认' },
  { value: 'exception-only', label: 'exception-only · 代做+逐章复核' },
  { value: 'auto', label: 'auto · 连续生成，异常才停' }
]
const level = ref('manual')
const savedLevel = ref('manual')
const busy = ref(false)
const loading = ref(true)
const message = ref('')
const outcome = ref('')

const dirty = computed(() => level.value !== savedLevel.value)
const levelHint = computed(() => {
  if (level.value === 'manual') return '保持现有流程：命名、章纲、记账、事件、正文都要你确认。'
  if (level.value === 'exception-only') return '系统代做命名、章纲确认、记账与事件确认；每章完成后留待你复核。'
  return '系统连续推进；只有负余额、缺依据、同名冲突、疑似外部专名才停下来。'
})
const notice = (text) => {
  message.value = text
  emit('notice', text)
}

onMounted(load)

async function load() {
  loading.value = true
  try {
    const settings = await desktop.workspace.getAutomationSettings()
    level.value = settings.level
    savedLevel.value = settings.level
  } catch (error) {
    message.value = error?.message || '读取自动化档失败；可稍后重试。'
  } finally {
    loading.value = false
  }
}

async function saveLevel() {
  if (busy.value) return
  busy.value = true
  try {
    const settings = await desktop.workspace.saveAutomationSettings(level.value)
    level.value = settings.level
    savedLevel.value = settings.level
    notice(`自动化档已保存为 ${settings.level}。`)
  } catch (error) {
    level.value = savedLevel.value
    message.value = error?.message || '自动化档没有保存成功'
  } finally {
    busy.value = false
  }
}

async function runAutomation(count = 3) {
  if (busy.value || !props.chapterId) return
  busy.value = true
  outcome.value = ''
  try {
    const result = await desktop.workspace.runChapterAutomation({ chapterId: props.chapterId, chapters: count })
    savedLevel.value = result.level
    level.value = result.level
    if (result.status === 'completed' || result.status === 'awaiting-author') {
      const done = result.chapters.map((chapter) => `第 ${chapter.position} 章`).join('、')
      outcome.value = result.status === 'completed'
        ? `已自动完成 ${result.chapters.length} 章：${done}；每章都保存为新的正文版本，可在历史版本回退。`
        : `${done} 已按 exception-only 档自动推进，请复核后再继续。`
      emit('refresh')
    } else {
      outcome.value = result.interruption?.message || '自动化没有完成，正文没有改变。'
    }
  } catch (error) {
    outcome.value = error?.message || '自动化没有完成，正文没有改变。'
  } finally {
    busy.value = false
  }
}

defineExpose({ load })
</script>

<template>
  <div class="automation-controls" data-testid="automation-controls">
    <label class="automation-level">
      <span>自动化档</span>
      <select
        v-model="level"
        data-testid="automation-level"
        :disabled="loading || busy"
        :title="levelHint"
        @change="saveLevel"
      >
        <option v-for="item in levels" :key="item.value" :value="item.value">{{ item.label }}</option>
      </select>
    </label>
    <button
      class="control-button secondary compact"
      type="button"
      data-testid="automation-run"
      :disabled="disabled || busy || !chapterId || level === 'manual'"
      :title="level === 'manual' ? 'manual 档保留人工逐章确认；要连续生成请先切到 exception-only 或 auto' : '按当前档位连续推进 3 章，异常会停下来说明原因'"
      @click="runAutomation(3)"
    >
      {{ busy ? '自动化进行中…' : '自动连写 3 章' }}
    </button>
    <small v-if="dirty" class="automation-dirty">档位待保存</small>
    <small v-if="message" class="automation-message" role="status">{{ message }}</small>
    <small v-if="outcome" class="automation-outcome" role="status" data-testid="automation-outcome">{{ outcome }}</small>
  </div>
</template>

<style scoped>
.automation-controls {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-wrap: nowrap;
  white-space: nowrap;
}
.automation-level {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 11.5px;
  color: var(--vsc-fg-muted, var(--muted));
  white-space: nowrap;
}
.automation-level > span {
  white-space: nowrap;
}
.automation-level select {
  height: 26px;
  max-width: 158px;
  padding: 0 6px;
  border-radius: 5px;
  border: 1px solid var(--vsc-border, var(--line));
  background: var(--vsc-bg-editor, var(--surface));
  color: var(--vsc-fg, var(--ink));
  font: 500 11.5px/1 var(--sans);
}
.automation-dirty,
.automation-message,
.automation-outcome {
  font-size: 11.5px;
  color: var(--vsc-fg-muted, var(--muted));
  white-space: nowrap;
}
.automation-outcome {
  color: var(--vsc-fg, var(--ink));
}
</style>
