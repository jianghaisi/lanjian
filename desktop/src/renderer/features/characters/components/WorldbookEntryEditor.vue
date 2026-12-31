<script setup lang="ts">
import { computed, ref } from 'vue'
import { emptyWorldbookEntry, readWorldbookProfile, writeWorldbookProfile, type WorldbookEntry } from '../../../../contracts/characters/worldbook'

const props = defineProps<{ modelValue: string; chapters: Array<{ id: number; position: number; title: string }>; identity?: object | null }>()
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()
const error = ref('')
const parsed = computed(() => {
  try { return { value: readWorldbookProfile(JSON.parse(props.modelValue)), error: '' } }
  catch { return { value: null, error: '档案格式需要核对，请展开高级编辑；原内容仍然保留。' } }
})
const book = computed(() => parsed.value.value)
function update(change: Partial<WorldbookEntry>) {
  try {
    emit('update:modelValue', writeWorldbookProfile(props.modelValue, { ...(book.value ?? emptyWorldbookEntry()), ...change }))
    error.value = ''
  } catch (cause) { error.value = cause instanceof Error ? cause.message : '世界书内容无效' }
}
// 子字段各自接助笔：只改这一段，不重写整份档案 JSON。
const readDescription = () => book.value?.description ?? ''
const writeDescription = (value: unknown) => update({ description: String(value) })
const readNotes = () => book.value?.authorNotes ?? ''
const writeNotes = (value: unknown) => update({ authorNotes: String(value) })
const fieldIdentity = () => props.identity ?? null
const value = (event: Event) => (event.target as HTMLInputElement).value
function textInput(event: Event, write: (text: string) => void) {
  if (!(event as InputEvent).isComposing) write(value(event))
}
const selections = (event: Event) => Array.from((event.target as HTMLSelectElement).selectedOptions, option => option.value)
</script>

<template>
  <div class="worldbook-editor wide-field" data-testid="worldbook-editor">
    <p v-if="parsed.error || error" role="alert">{{ parsed.error || error }}</p>
    <div v-if="!book && !parsed.error">
      <p>启用表单后，原始资料仍可在高级编辑中查看。</p>
      <button class="control-button secondary" type="button" data-testid="worldbook-enable" @click="update({})">启用世界书表单</button>
    </div>
    <template v-if="book">
      <label>公开设定<textarea :value="book.description" maxlength="30000" data-testid="worldbook-description" v-assist-field="{ id: 'AppShell.storyEntityDraft.worldbook.description', read: readDescription, write: writeDescription, identity: fieldIdentity }" placeholder="人物背景、世界规则或物品特征。" @input="textInput($event, description => update({ description }))" @compositionend="update({ description: value($event) })" /></label>
      <details>
        <summary>本章取用与作者备注</summary>
        <label class="worldbook-checkbox"><input type="checkbox" :checked="book.alwaysInclude" @change="update({ alwaysInclude: ($event.target as HTMLInputElement).checked })" /> 每章都使用此条目</label>
        <label>指定章节（可多选）<select multiple @change="update({ chapterIds: selections($event).map(Number) })"><option v-for="chapter in chapters" :key="chapter.id" :value="String(chapter.id)" :selected="book.chapterIds.includes(chapter.id)">第 {{ chapter.position }} 章 · {{ chapter.title }}</option></select></label>
        <small v-if="book.chapterIds.some(id => !chapters.some(chapter => chapter.id === id))">部分指定章节已不可用，请重新核对。</small>
        <label>作者备注（不发送给模型）<textarea :value="book.authorNotes" maxlength="30000" data-testid="worldbook-notes" v-assist-field="{ id: 'AppShell.storyEntityDraft.worldbook.authorNotes', read: readNotes, write: writeNotes, identity: fieldIdentity }" @input="textInput($event, authorNotes => update({ authorNotes }))" @compositionend="update({ authorNotes: value($event) })" /></label>
      </details>
      <small>此处不覆盖章前状态与资源账本；作者备注只在界面显示，不进入生成提示。</small>
    </template>
    <details>
      <summary>高级编辑 · 原始档案</summary>
      <label>档案 JSON<textarea :value="modelValue" spellcheck="false" data-testid="worldbook-json" @input="textInput($event, text => emit('update:modelValue', text))" @compositionend="emit('update:modelValue', value($event))" /></label>
    </details>
  </div>
</template>

<style scoped>
.worldbook-editor { display: grid; gap: 14px; min-width: 0; }
.worldbook-editor label { display: grid; gap: 8px; }
.worldbook-editor textarea { min-height: 100px; width: 100%; box-sizing: border-box; }
.worldbook-editor details > :not(summary) { margin-top: 12px; }
.worldbook-editor summary { cursor: pointer; padding: 8px 0; }
.worldbook-editor .worldbook-checkbox { display: flex; align-items: center; }
.worldbook-editor .worldbook-checkbox input { width: auto; }
</style>
