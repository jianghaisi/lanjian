<script setup lang="ts">
import { computed, ref } from 'vue'
import type { LiteraryFinding } from '../../../../contracts/review/types'

const props = defineProps<{
  findings: LiteraryFinding[]
  disabled?: boolean
}>()

const emit = defineEmits<{
  locate: [quote: string]
  polish: [findings: LiteraryFinding[]]
}>()

const checked = ref<number[]>([])
const categoryLabels: Record<LiteraryFinding['category'], string> = {
  'scene-motivation': '场景动机',
  'character-voice': '人物声音',
  'relationship-continuity': '关系承接',
  'causal-gap': '因果缺口',
  'scene-function': '场景功能'
}

const checkedFindings = computed(() => checked.value
  .map((index) => props.findings[index])
  .filter((finding): finding is LiteraryFinding => Boolean(finding)))

function toggle(index: number) {
  checked.value = checked.value.includes(index)
    ? checked.value.filter((item) => item !== index)
    : [...checked.value, index]
}

function polishChecked() {
  if (!checkedFindings.value.length) return
  emit('polish', checkedFindings.value)
  checked.value = []
}
</script>

<template>
  <section class="review-findings" data-testid="review-findings">
    <header>
      <div><span>审校批注</span><b>{{ findings.length }} 项</b></div>
      <small>只读：批注不会改动正文</small>
    </header>
    <article
      v-for="(finding, index) in findings"
      :key="index"
      class="review-finding"
      :class="finding.severity"
      :data-review-finding="index"
    >
      <label class="review-finding-head">
        <input
          type="checkbox"
          :checked="checked.includes(index)"
          :disabled="disabled"
          :aria-label="`勾选第 ${index + 1} 条批注`"
          @change="toggle(index)"
        >
        <span class="review-finding-badge">{{ finding.severity === 'blocking' ? '需要修正' : '表达建议' }}</span>
        <small>{{ categoryLabels[finding.category] }}</small>
      </label>
      <blockquote>{{ finding.candidateQuote }}</blockquote>
      <p class="review-finding-reason">{{ finding.reason }}</p>
      <p v-if="finding.correction" class="review-finding-correction"><b>修改方向</b><span>{{ finding.correction }}</span></p>
      <p v-if="finding.sourceQuote" class="review-finding-source"><b>依据</b>{{ finding.sourceQuote }}</p>
      <footer>
        <button type="button" :disabled="disabled" :data-testid="`locate-review-finding-${index}`" @click="emit('locate', finding.candidateQuote)">定位原文</button>
        <button type="button" :disabled="disabled" :data-testid="`polish-review-finding-${index}`" @click="emit('polish', [finding])">按此润色</button>
      </footer>
    </article>
    <footer v-if="checked.length" class="review-findings-bulk">
      <span>已勾选 {{ checked.length }} 条，逐条生成润色候选</span>
      <button type="button" :disabled="disabled" data-testid="polish-checked-review-findings" @click="polishChecked">按勾选润色</button>
    </footer>
  </section>
</template>
