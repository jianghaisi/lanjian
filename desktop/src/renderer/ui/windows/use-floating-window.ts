import { computed, nextTick, onBeforeUnmount, ref, watch, type Ref } from 'vue'
import { changeWindow, defaultWindow, fitWindow, parseWindowLayouts, windowBounds, windowLayoutKey, type ResizeEdge, type WindowKind, type WindowRect } from './window-geometry'
type Options={surface:Ref<HTMLElement|null>;enabled:Ref<boolean>;key:Ref<string>;kind:WindowKind;fullWidth?:boolean}
export function useFloatingWindow(options:Options){
  const size=ref({width:1280,height:760}),manual=ref<WindowRect|null>(null),maximized=ref(false),dragging=ref(false),error=ref(''),front=ref(false)
  // 低于这个尺寸的布局无法承载设置、目录等真实内容；读到它就直接回到默认尺寸。
  const windowMinimums:Record<WindowKind,{width:number;height:number}>={main:{width:720,height:460},navigation:{width:220,height:240},assistant:{width:310,height:360}}
  const host=computed(()=>options.surface.value?.closest<HTMLElement>('.studio')||null)
  const bounds=computed(()=>windowBounds(size.value,options.kind,options.fullWidth))
  const rect=computed(()=>maximized.value?bounds.value:fitWindow(manual.value||defaultWindow(size.value,options.kind,options.fullWidth),bounds.value,options.kind))
  const style=computed(()=>!options.enabled.value?{}:{'--window-x':rect.value.x+'px','--window-y':rect.value.y+'px','--window-width':rect.value.width+'px','--window-height':rect.value.height+'px'})
  let observer:ResizeObserver|undefined,animation:Animation|undefined,generation=0,nativeActive=true
  let gesture:{id:number;capture:HTMLElement;start:WindowRect;previous:WindowRect|null;x:number;y:number;edge:ResizeEdge|'move'}|undefined
  function load(){try{manual.value=usable(parseWindowLayouts(localStorage.getItem(windowLayoutKey))[options.key.value]||null);error.value=''}catch{manual.value=null;error.value='窗口布局暂未保存';}maximized.value=false}
  function minimumSize(){const base=windowMinimums[options.kind],b=bounds.value;return {width:Math.min(base.width,b.width),height:Math.min(base.height,b.height)}}
  function usable(rect:WindowRect|null){if(!rect)return null;const min=minimumSize();return rect.width>=min.width&&rect.height>=min.height?rect:null}
  function persist(){
    try{const data=parseWindowLayouts(localStorage.getItem(windowLayoutKey));const stored=usable(manual.value);if(stored)data[options.key.value]=stored;else delete data[options.key.value];localStorage.setItem(windowLayoutKey,JSON.stringify(data));error.value=''}
    catch{error.value='窗口布局暂未保存，当前仍可调整'}
  }
  function cancelAnimation(){generation++;animation?.cancel();animation=undefined}
  function finish(commit=true){
    const current=gesture;if(!current)return
    gesture=undefined;dragging.value=false
    if(!commit)manual.value=current.previous
    if(current.capture.hasPointerCapture(current.id))current.capture.releasePointerCapture(current.id)
    window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',up);window.removeEventListener('pointercancel',cancel);window.removeEventListener('blur',cancel);window.removeEventListener('keydown',escape)
    if(commit)persist()
  }
  function move(event:PointerEvent){if(!gesture||event.pointerId!==gesture.id)return;event.preventDefault();manual.value=changeWindow(gesture.start,event.clientX-gesture.x,event.clientY-gesture.y,gesture.edge,bounds.value,options.kind)}
  function up(event:PointerEvent){if(event.pointerId===gesture?.id)finish()}
  function cancel(){finish(false)}
  function escape(event:KeyboardEvent){if(event.key==='Escape'&&gesture){event.preventDefault();event.stopPropagation();finish(false)}}
  function begin(event:PointerEvent,edge:ResizeEdge|'move'){
    if(!options.enabled.value||event.button!==0||maximized.value)return
    finish(false);cancelAnimation();event.preventDefault()
    const capture=event.currentTarget as HTMLElement
    capture.focus({preventScroll:true});capture.setPointerCapture(event.pointerId)
    gesture={id:event.pointerId,capture,start:{...rect.value},previous:manual.value?{...manual.value}:null,x:event.clientX,y:event.clientY,edge}
    dragging.value=true;raise()
    window.addEventListener('pointermove',move,{passive:false});window.addEventListener('pointerup',up);window.addEventListener('pointercancel',cancel);window.addEventListener('blur',cancel);window.addEventListener('keydown',escape)
  }
  function keyboard(event:KeyboardEvent,edge:ResizeEdge|'move'){
    if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)||maximized.value)return
    event.preventDefault();cancelAnimation()
    const step=event.shiftKey?24:8,dx=event.key==='ArrowLeft'?-step:event.key==='ArrowRight'?step:0,dy=event.key==='ArrowUp'?-step:event.key==='ArrowDown'?step:0
    manual.value=changeWindow(rect.value,dx,dy,edge,bounds.value,options.kind);persist()
  }
  function raise(event?:Event){if(event?.type==='pointerdown'||event?.type==='focusin')cancelAnimation();front.value=true;host.value?.dispatchEvent(new CustomEvent('floating-window-focus',{detail:options.kind}))}
  function focus(event:Event){front.value=(event as CustomEvent).detail===options.kind}
  function reset(){finish(false);cancelAnimation();manual.value=null;maximized.value=false;persist()}
  function maximize(){finish(false);cancelAnimation();maximized.value=!maximized.value}
  watch([host,options.enabled],([next,enabled],_,cleanup)=>{
    observer?.disconnect();finish(false);cancelAnimation()
    if(!next||!enabled)return
    const measure=()=>{size.value={width:next.clientWidth,height:next.clientHeight}}
    measure();observer=new ResizeObserver(measure);observer.observe(next)
    const reduced=matchMedia('(prefers-reduced-motion: reduce)')
    const preference=()=>{if(reduced.matches)cancelAnimation()}
    const hidden=()=>{if(document.hidden){finish(false);cancelAnimation()}}
    const blur=()=>{finish(false);cancelAnimation()}
    const stopActivity=window.novelDesktop?.app.onWindowActivity?.(active=>{nativeActive=active;if(!active)blur()})
    reduced.addEventListener('change',preference);document.addEventListener('visibilitychange',hidden);window.addEventListener('blur',blur)
    next.addEventListener('floating-window-focus',focus)
    cleanup(()=>{stopActivity?.();next.removeEventListener('floating-window-focus',focus);reduced.removeEventListener('change',preference);document.removeEventListener('visibilitychange',hidden);window.removeEventListener('blur',blur)})
  },{flush:'post',immediate:true})
  watch([options.key,options.enabled],async([,enabled])=>{
    // Snapshot before cancelling: a live computed-style object changes when WAAPI is removed.
    const current=options.surface.value&&animation?.playState==='running'?getComputedStyle(options.surface.value):null
    const from=current?{opacity:current.opacity,transform:current.transform}:{opacity:.82,transform:'translate3d(14px,6px,0)'}
    finish(false);cancelAnimation();load()
    if(!enabled)return
    const ticket=generation;await nextTick()
    if(ticket!==generation||!options.surface.value||!nativeActive||document.hidden||!document.hasFocus()||matchMedia('(prefers-reduced-motion: reduce)').matches)return
    animation=options.surface.value.animate([from,{opacity:1,transform:'translate3d(0,0,0)'}],{duration:300,easing:'cubic-bezier(.2,.8,.2,1)'})
    animation.id='paper-window-switch'
  },{flush:'post',immediate:true})
  onBeforeUnmount(()=>{finish(false);observer?.disconnect();cancelAnimation()})
  return {style,rect,maximized,dragging,error,front,begin,keyboard,reset,maximize,raise}
}
