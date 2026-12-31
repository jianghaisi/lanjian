<script setup>
import { computed, ref, watch } from 'vue'
import UiButton from '../../../ui/UiButton.vue'
import StudioIcon from '../../../ui/StudioIcon.vue'
const props = defineProps({ draft: { type: Object, required: true } })
const emit = defineEmits(['accept', 'discard'])
const labels = { worldView: '世界观', characters: '人物', realms: '境界表', systemTemplate: '系统界面模板' }
// 境界表逐层可勾选：默认全选，取消勾选的层不会写进编辑器。
const checked = ref(new Set())
watch(() => props.draft, (draft) => {
  checked.value = new Set(draft.section === 'realms' ? draft.realms.map((item) => item.id) : [])
}, { immediate: true })
const chosenRealms = computed(() => props.draft.realms.filter((item) => checked.value.has(item.id)))
function toggle(id) {
  const next = new Set(checked.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  checked.value = next
}
function accept() {
  emit('accept', props.draft.section === 'realms' ? chosenRealms.value : undefined)
}
</script>

<template>
  <section class="foundation-section-candidate" data-testid="foundation-section-candidate" aria-label="AI 起草候选">
    <header>
      <b>AI 起草 · {{ labels[draft.section] }}</b>
      <small>候选，尚未写入本书</small>
    </header>
    <p class="foundation-candidate-rationale">{{ draft.rationale }}</p>
    <div v-if="draft.section === 'worldView'" class="foundation-candidate-body">
      <pre data-testid="foundation-candidate-text">{{ draft.worldView }}</pre>
    </div>
    <div v-else-if="draft.section === 'characters'" class="foundation-candidate-body">
      <ol data-testid="foundation-candidate-characters"><li v-for="item in draft.characters" :key="item.id"><b>{{ item.name }}</b><p>{{ item.introduction }}</p></li></ol>
    </div>
    <div v-else-if="draft.section === 'realms'" class="foundation-candidate-body">
      <p class="foundation-candidate-switch">{{ draft.useRealms ? '会同时启用境界等级' : '不会启用境界等级' }}</p>
      <ol data-testid="foundation-candidate-realms">
        <li v-for="item in draft.realms" :key="item.id">
          <label :class="{ 'realm-dropped': !checked.has(item.id) }">
            <input type="checkbox" :checked="checked.has(item.id)" :aria-label="`采用「${item.name}」这一层`" @change="toggle(item.id)" />
            <span><b>{{ item.name }}</b><em>{{ item.description }}</em></span>
          </label>
        </li>
      </ol>
    </div>
    <div v-else class="foundation-candidate-body">
      <p class="foundation-candidate-switch">{{ draft.useSystem ? '会同时启用系统界面' : '不会启用系统界面' }}</p>
      <pre data-testid="foundation-candidate-text">{{ draft.systemTemplate }}</pre>
    </div>
    <footer>
      <UiButton variant="primary" size="sm" type="button" data-testid="accept-foundation-section" @click="accept"><StudioIcon name="check" :size="15"/>
        用这一版（填入编辑器）
      </UiButton>
      <UiButton variant="secondary" size="sm" type="button" data-testid="discard-foundation-section" @click="$emit('discard')"><StudioIcon name="close" :size="15"/>
        放弃
      </UiButton>
      <small>填入后编辑器会自动保存，不需要再点保存。</small>
    </footer>
  </section>
</template>

<style scoped>
.foundation-section-candidate {
  display: grid;
  gap: 10px;
  margin: 12px 0 16px;
  padding: 14px 16px;
  border: 1px solid var(--line);
  border-inline-start: 3px solid var(--jade);
  border-radius: 10px;
  background: var(--surface);
}
.foundation-section-candidate header {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
}
.foundation-section-candidate header b {
  font: 600 14px/1.5 var(--sans);
  color: var(--ink);
}
.foundation-section-candidate header small,
.foundation-section-candidate footer small {
  color: var(--muted);
  font-size: 12px;
}
.foundation-candidate-rationale {
  margin: 0;
  color: var(--muted);
  font: 400 13px/1.75 var(--sans);
  white-space: pre-wrap;
}
.foundation-candidate-body pre {
  margin: 0;
  max-height: 22rem;
  overflow: auto;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--paper);
  color: var(--ink);
  font: 400 14px/1.85 var(--sans);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.foundation-candidate-switch {
  margin: 0 0 8px;
  font: 500 13px/1.6 var(--sans);
  color: var(--ink);
}
.foundation-candidate-body ol {
  margin: 0;
  padding-left: 1.25rem;
  display: grid;
  gap: 8px;
}
.foundation-candidate-body li label {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  cursor: pointer;
}
.foundation-candidate-body li label.realm-dropped {
  opacity: 0.45;
}
.foundation-candidate-body li label.realm-dropped em {
  text-decoration: line-through;
}
.foundation-candidate-body li input[type="checkbox"] {
  appearance: auto;
  flex: 0 0 1rem;
  width: 1rem;
  height: 1rem;
  min-height: 0;
  margin: 3px 0 0;
  padding: 0;
  accent-color: var(--jade);
}
.foundation-candidate-body li em {
  display: block;
  font: 400 13.5px/1.8 var(--sans);
  font-style: normal;
  color: var(--muted);
  white-space: pre-wrap;
}
.foundation-candidate-body li b {
  display: block;
  font: 600 13.5px/1.6 var(--sans);
  color: var(--ink);
}
.foundation-candidate-body li span {
  display: block;
  font: 400 13.5px/1.8 var(--sans);
  color: var(--muted);
  white-space: pre-wrap;
}
.foundation-section-candidate footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
</style>
