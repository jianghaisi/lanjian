<script setup lang="ts">
import { categoryLabel } from '../../../../contracts/writing-plugins/contributions'
import UiSelect from '../../../ui/UiSelect.vue'
import UiToggleGroup from '../../../ui/UiToggleGroup.vue'
defineProps<{ source: string; category: string; query: string; categories: string[]; count: number }>()
defineEmits<{ 'update:source': [value: string]; 'update:category': [value: string]; 'update:query': [value: string] }>()
const views = [{ id: 'all', label: '全部已安装' }, { id: 'official', label: '官方' }, { id: 'community', label: '社区' }, { id: 'mine', label: '我创建的' }]
</script>
<template>
  <div class="plugin-filters" aria-label="筛选插件">
    <UiToggleGroup
      :model-value="source"
      :items="views.map(view => ({ value: view.id, label: view.label }))"
      label="插件来源"
      @update:model-value="$emit('update:source', $event)"
    />
    <div class="filter-fields">
      <UiSelect
        :model-value="category"
        :options="[{ value: '', label: '全部类别' }, ...categories.map(id => ({ value: id, label: categoryLabel(id) }))]"
        aria-label="类别"
        test-id="plugin-category-filter"
        @update:model-value="$emit('update:category', $event)"
      />
      <label class="search">查找插件<input type="search" :value="query" placeholder="名称、说明或标签" @input="$emit('update:query', ($event.target as HTMLInputElement).value)" /></label>
      <span role="status">{{ count }} 项</span>
    </div>
    <p v-if="source === 'mine'">展示本机创建记录或已验证账号名下的插件。安装其他人的插件不会改变作者归属。</p>
    <p v-else-if="source === 'official' || source === 'community'">按已验证的发布来源筛选；本地安装包的自述不会获得发布者标识。</p>
  </div>
</template>
<style scoped>
.plugin-filters { display: grid; gap: 14px; border-block: 1px solid var(--line); padding: 18px 0; }
.filter-fields { display: flex; flex-wrap: wrap; align-items: end; gap: 12px; }.filter-fields label { display: grid; gap: 6px; font-size: 13px; }.search { flex: 1; min-width: 160px; }input { padding: 8px 12px; border: 1px solid var(--line); border-radius: 6px; background: var(--surface); color: var(--ink); min-width: 0; }p { margin: 0; font-size: 13px; line-height: 1.7; }input:focus-visible { outline: 2px solid var(--jade); outline-offset: 3px; }
</style>
