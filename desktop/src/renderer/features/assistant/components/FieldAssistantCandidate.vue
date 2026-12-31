<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { buildStructuredDiff } from '../../../../contracts/assistant/writing-diff'
import { assistantCharacterCount } from '../services/assistant-presentation'
import type { FieldCandidate } from '../../../../contracts/assistant/field-assistant-contracts'
const props=defineProps<{candidate:FieldCandidate;current:boolean;busy:boolean;canUndo:boolean;hasUndo?:boolean;confirmationPending?:boolean;message:string}>()
defineEmits<{apply:[];undo:[];retry:[]}>()
const root=ref<HTMLElement>(), selected=ref(-1)
// 长设定按行对齐，避免整篇退化成一块涂色。
const blocks=computed(()=>buildStructuredDiff(String(props.candidate.before),String(props.candidate.after)))
const changes=computed(()=>blocks.value.filter(block=>block.kind==='change'))
const changeNumbers=computed(()=>new Map(changes.value.map((block,index)=>[block.id,index+1])))
const unfolded=ref(new Set<string>())
watch(()=>props.candidate.id,()=>{selected.value=-1;unfolded.value=new Set()})
function lineCount(value:string){return value.split('\n').length}
// 未变化的长段落默认折叠；作者点一下就能展开。
function isFolded(block:{id:string;kind:string;before:string}){
  return block.kind==='equal'&&lineCount(block.before)>4&&!unfolded.value.has(block.id)
}
function unfold(id:string){unfolded.value=new Set([...unfolded.value,id])}
function jump(){selected.value=(selected.value+1)%changes.value.length;root.value?.querySelector(`[data-change="${changes.value[selected.value]?.id}"]`)?.scrollIntoView({block:'center',behavior:'smooth'})}
</script>

<template>
  <section ref="root" class="field-assistant-candidate" data-testid="field-assistant-candidate">
    <header><b>{{ candidate.target.label }}</b><span>{{ candidate.model }} · 修改候选</span></header>
    <div class="assistant-diff-nav"><span>标色处为修改 · {{ changes.length }} 处</span><button v-if="changes.length" type="button" @click="jump">下一处变化 {{ selected>=0?`${selected+1}/${changes.length}`:'' }}</button></div>
    <div class="field-candidate-comparison">
      <section>
        <h4>修改前 <span>{{ assistantCharacterCount(String(candidate.before)) }} 字</span></h4>
        <pre><template v-if="candidate.before === ''">（空白）</template><template v-for="block in blocks" :key="block.id"><button v-if="isFolded(block)" type="button" class="assistant-diff-fold" data-testid="assistant-diff-fold" @click="unfold(block.id)">… 未改动 {{ lineCount(block.before) }} 行，点开 …</button><span v-else-if="block.kind==='change'" class="assistant-diff-removed" :data-change="block.id"><em class="assistant-diff-index">{{ changeNumbers.get(block.id) }}</em>{{ block.before }}</span><span v-else>{{ block.before }}</span></template></pre>
      </section>
      <section>
        <h4>建议修改为 <span>{{ assistantCharacterCount(String(candidate.after)) }} 字</span></h4>
        <pre data-testid="field-candidate-after"><template v-for="block in blocks" :key="block.id"><button v-if="isFolded(block)" type="button" class="assistant-diff-fold" data-testid="assistant-diff-fold" @click="unfold(block.id)">… 未改动 {{ lineCount(block.before) }} 行，点开 …</button><span v-else-if="block.kind==='change'" class="assistant-diff-added" :data-change="block.id"><em class="assistant-diff-index">{{ changeNumbers.get(block.id) }}</em>{{ block.after }}</span><span v-else>{{ block.after }}</span></template></pre>
      </section>
    </div>
    <p v-if="message" role="status">{{ message }}</p>
    <footer><button v-if="confirmationPending" type="button" class="control-button primary" :disabled="busy" data-field-receipt-retry data-testid="retry-field-receipt" @click="$emit('retry')">重试确认</button><button v-if="candidate.status === 'candidate' && !confirmationPending" type="button" class="control-button primary" :disabled="busy || !current" data-testid="apply-field-candidate" @click="$emit('apply')">应用到此字段</button><button v-if="hasUndo || canUndo" type="button" class="control-button secondary" :disabled="busy || confirmationPending || !canUndo" data-testid="undo-field-candidate" @click="$emit('undo')">撤销本次回填</button></footer>
  </section>
</template>

<style scoped>
.assistant-diff-fold{display:inline;border:0;background:transparent;padding:0;margin:2px 0;color:var(--muted);font:inherit;font-size:12px;cursor:pointer;text-align:start}
.assistant-diff-fold:hover{color:var(--jade)}
.assistant-diff-index{display:inline-block;margin-inline-end:4px;padding:0 4px;border:1px solid currentColor;border-radius:3px;font:500 10px/1.5 var(--sans);font-style:normal;vertical-align:1px}
</style>
