<script setup lang="ts">
import { computed, useAttrs } from 'vue'

/**
 * 全应用唯一的按钮组件。样式全部来自 assets/ui-controls.css 的 --btn-* 变量，
 * 组件自身不带任何字面量，也不响应父级作用域（父级不再有权限改按钮长相）。
 *
 * 用法：
 *   <UiButton variant="primary">立即保存</UiButton>
 *   <UiButton variant="secondary" size="sm">取消</UiButton>
 *   <UiButton variant="ghost" icon-only aria-label="新建章节">＋</UiButton>
 *   <UiButton variant="danger" :loading="deleting">移至回收站</UiButton>
 */
type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'link'
type ButtonSize = 'sm' | 'md' | 'lg'

defineOptions({ inheritAttrs: false })

const props = withDefaults(defineProps<{
  variant?: ButtonVariant
  size?: ButtonSize
  /** 默认 button：表单里的按钮永远不该隐式 submit。 */
  type?: 'button' | 'submit' | 'reset'
  disabled?: boolean
  loading?: boolean
  /** 纯图标按钮：宽度等于高度，必须配 aria-label。 */
  iconOnly?: boolean
}>(), {
  variant: 'secondary',
  size: 'md',
  type: 'button',
  disabled: false,
  loading: false,
  iconOnly: false
})

const attrs = useAttrs()

const classes = computed(() => [
  'ui-btn',
  `ui-btn--${props.variant}`,
  props.size === 'md' ? '' : `ui-btn--${props.size}`,
  props.iconOnly ? 'ui-btn--icon' : '',
  props.loading ? 'is-loading' : ''
])

const busy = computed(() => props.disabled || props.loading)

if (import.meta.env.DEV && props.iconOnly && !attrs['aria-label'] && !attrs['aria-labelledby']) {
  console.warn('[UiButton] icon-only 按钮必须提供 aria-label 或 aria-labelledby，否则读屏用户看不到它。')
}
</script>

<template>
  <button
    v-bind="attrs"
    :type="type"
    :class="classes"
    :disabled="busy"
    :aria-busy="loading || undefined"
  >
    <span v-if="loading" class="ui-btn__spinner" aria-hidden="true"></span>
    <slot />
  </button>
</template>
