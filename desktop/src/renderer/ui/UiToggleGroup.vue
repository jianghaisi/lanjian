<script setup lang="ts">
/**
 * 全应用唯一的分段选择组件（aria-pressed 模式，样式契约在 assets/ui-fields.css）。
 * 替代散落各页面的手写 aria-pressed 按钮组。
 *
 * 用法：
 *   <UiToggleGroup v-model="source" label="筛选插件"
 *     :items="[{ value: 'all', label: '全部已安装' }, ...]" />
 */
export type UiToggleItem = { value: string; label: string; disabled?: boolean }

defineOptions({ inheritAttrs: false })

const props = defineProps<{
  modelValue: string
  items: UiToggleItem[]
  /** 传给 role="group" 容器的无障碍名称。 */
  label: string
}>()

const emit = defineEmits<{ 'update:modelValue': [value: string] }>()
</script>

<template>
  <div class="ui-toggle-group" role="group" :aria-label="label">
    <button
      v-for="item in items"
      :key="item.value"
      type="button"
      class="ui-toggle-group__item"
      :aria-pressed="modelValue === item.value"
      :disabled="item.disabled"
      @click="emit('update:modelValue', item.value)"
    >{{ item.label }}</button>
  </div>
</template>
