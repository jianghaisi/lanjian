<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
const props=defineProps<{volume:number;title:string;explicitSave?:boolean}>()
const emit=defineEmits<{rename:[value:string];cancel:[]}>()
const draft=ref(props.title)
const root=ref<HTMLElement|null>(null)
let submitted=props.title
let closing=false
let pointerInside=false
function save(){if(draft.value.trim()){submitted=draft.value;emit('rename',draft.value)}}
function commitKey(event:KeyboardEvent){if(event.isComposing)return;event.preventDefault();save()}
/** Ending the rename from anywhere: a changed name is saved on the spot, an
 * untouched one just closes, so the author never has to press a second button. */
function finish(){
  if(closing)return
  closing=true
  if(draft.value.trim()&&draft.value!==props.title)save()
  emit('cancel')
}
function onPointerDown(event:PointerEvent){
  if(!props.explicitSave)return
  pointerInside=event.target instanceof Node&&Boolean(root.value?.contains(event.target))
  if(!pointerInside)finish()
}
function onFocusOut(event:FocusEvent){
  if(!props.explicitSave||closing)return
  const next=event.relatedTarget
  if(next instanceof Node&&root.value?.contains(next))return
  if(next===null&&pointerInside)return
  finish()
}
onMounted(()=>{if(props.explicitSave)window.addEventListener('pointerdown',onPointerDown,true)})
onBeforeUnmount(()=>window.removeEventListener('pointerdown',onPointerDown,true))
watch(()=>props.title,value=>{if(draft.value===submitted||draft.value===value)draft.value=value})
</script>
<template><span ref="root" class="outline-volume-name" @focusout="onFocusOut"><input v-assist-field="{id:'OutlineVolumeName.title',read:()=>draft,write:(value:unknown)=>{draft=String(value)},identity:()=>volume,label:()=>`第 ${volume} 卷卷名`}" v-model="draft" maxlength="120" :aria-label="`第 ${volume} 卷卷名`" :title="explicitSave ? '回车或点击别处即保存；Esc 取消' : '修改后按回车或点击别处保存'" @click.stop @keydown.stop @keydown.esc.stop="draft=title;emit('cancel')" @keydown.enter="commitKey" @change="!explicitSave && save()"><button v-if="!explicitSave && draft!==title" type="button" @click.stop="save">保存卷名</button></span></template>
