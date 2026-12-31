<script setup lang="ts">
import StudioIcon from '../StudioIcon.vue'
import { windowEdges, type ResizeEdge } from './window-geometry'
defineProps<{title:string;kind:'main'|'assistant'|'navigation';maximized:boolean;directory?:boolean;directoryOpen?:boolean;error?:string}>()
const emit=defineEmits<{begin:[event:PointerEvent,edge:ResizeEdge|'move'];keyboard:[event:KeyboardEvent,edge:ResizeEdge|'move'];reset:[];maximize:[];directory:[];close:[]}>()
const names:Record<ResizeEdge,string>={n:'上边',ne:'右上角',e:'右边',se:'右下角',s:'下边',sw:'左下角',w:'左边',nw:'左上角'}
</script>
<template>
 <header class="floating-window-chrome">
  <button class="floating-window-title" type="button" :aria-label="`移动${kind==='navigation'?'左侧导航':kind==='main'?'功能':'智能助笔'}窗口：方向键移动，Shift 加快`" :data-testid="`window-${kind}-drag`" @pointerdown="emit('begin',$event,'move')" @keydown="emit('keyboard',$event,'move')" @dblclick="emit('maximize')"><span class="window-title-mark" aria-hidden="true"/><span>{{ title }}</span></button>
  <div class="floating-window-tools"><slot name="tools"/></div>
  <div class="floating-window-actions">
   <span v-if="error" class="window-layout-error" role="status" :title="error">布局未保存</span>
   <button v-if="directory" type="button" data-testid="window-directory-toggle" :aria-expanded="directoryOpen" @click="emit('directory')"><StudioIcon name="folder" :size="15"/><span>目录</span></button>
   <button type="button" :aria-label="`还原${kind==='navigation'?'左侧导航':kind==='main'?'功能':'智能助笔'}窗口布局`" :data-testid="`window-${kind}-reset`" title="还原布局" @click="emit('reset')"><StudioIcon name="undo" :size="15"/></button>
   <button type="button" :aria-label="maximized?'还原窗口大小':'最大化窗口'" :title="maximized?'还原窗口大小':'最大化窗口'" :data-testid="`window-${kind}-maximize`" @click="emit('maximize')"><svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.2" aria-hidden="true"><path v-if="maximized" d="M7 5V3h10v10h-2"/><rect :x="maximized?3:4" :y="maximized?7:4" width="10" height="10" rx="1"/></svg></button>
   <button v-if="kind==='assistant'" type="button" aria-label="关闭智能助笔窗口" @click="emit('close')"><StudioIcon name="close" :size="17"/></button>
  </div>
 </header>
 <template v-if="!maximized"><button v-for="edge in windowEdges" :key="edge" class="floating-window-resize" :class="`edge-${edge}`" type="button" :aria-label="`调整${kind==='navigation'?'左侧导航':kind==='main'?'功能':'智能助笔'}窗口${names[edge]}`" :data-testid="`window-${kind}-resize-${edge}`" @pointerdown="emit('begin',$event,edge)" @keydown="emit('keyboard',$event,edge)"/></template>
</template>
