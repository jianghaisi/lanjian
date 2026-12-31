import assert from 'node:assert/strict'
import test,{type TestContext} from 'node:test'
import {effectScope,nextTick,reactive,shallowRef} from 'vue'
import {useConversationScroll} from '../../../src/renderer/features/assistant/composables/use-conversation-scroll'

class Surface extends EventTarget {
 clientHeight=200;scrollHeight=1000;private top=0
 get scrollTop(){return this.top}
 set scrollTop(top:number){this.top=Math.max(0,Math.min(top,this.scrollHeight-this.clientHeight))}
 scroll(top:number){this.scrollTop=top;this.dispatchEvent(new Event('scroll'))}
}
async function setup(t:TestContext){
 const previous=globalThis.ResizeObserver
 let callback:()=>void=()=>{},disconnects=0
 globalThis.ResizeObserver=class {constructor(fn:()=>void){callback=fn} observe(){} unobserve(){} disconnect(){disconnects++}} as unknown as typeof ResizeObserver
 const scope=effectScope(),surface=shallowRef<HTMLElement>(),content=shallowRef<HTMLElement>(),element=new Surface()
 const state=reactive({visible:true,scope:'book-a' as string|null,revision:0})
 const view=scope.run(()=>useConversationScroll(surface,content,()=>({...state})))!
 surface.value=element as unknown as HTMLElement;content.value={} as HTMLElement;await nextTick();callback()
 t.after(()=>{scope.stop();globalThis.ResizeObserver=previous})
 const update=async()=>{state.revision++;await nextTick();await nextTick();callback()}
 return {state,element,view,scope,update,resize:()=>callback(),disconnected:()=>disconnects}
}
test('new responses follow only when already reading the latest',async t=>{
 const f=await setup(t);assert.equal(f.element.scrollTop,800)
 f.element.scrollHeight=1400;await f.update();assert.equal(f.element.scrollTop,1200)
 f.element.scroll(150);f.element.scrollHeight=1800;await f.update()
 assert.equal(f.element.scrollTop,150);assert.equal(f.view.unread.value,true)
 f.view.latest();assert.equal(f.element.scrollTop,1600);assert.equal(f.view.unread.value,false)
})
test('hidden zero layout and incoming messages preserve visible reading position',async t=>{
 const f=await setup(t);f.element.scroll(250);f.state.visible=false;await nextTick()
 f.element.clientHeight=0;f.element.scroll(0);f.element.scrollHeight=1800;await f.update()
 f.element.clientHeight=200;f.state.visible=true;await nextTick();await nextTick()
 assert.equal(f.element.scrollTop,250);assert.equal(f.view.unread.value,true)
})
test('resizing follows the end or retains the chosen paragraph as appropriate',async t=>{
 const f=await setup(t);f.element.clientHeight=400;f.resize();assert.equal(f.element.scrollTop,600)
 f.element.scroll(150);f.element.clientHeight=280;f.element.scrollHeight=1800;f.resize();assert.equal(f.element.scrollTop,150)
})
test('book changes discard old position and pending updates cannot restore it',async t=>{
 const f=await setup(t);f.element.scroll(300);f.state.revision++;f.state.scope='book-b';f.element.scrollHeight=250;await nextTick();await nextTick();f.resize()
 assert.equal(f.element.scrollTop,50);assert.equal(f.view.following.value,true);assert.equal(f.view.unread.value,false)
})
test('manual scrolling back to the end clears new-response notice',async t=>{
 const f=await setup(t);f.element.scroll(120);await f.update();assert.equal(f.view.unread.value,true)
 f.element.scroll(800);assert.equal(f.view.following.value,true);assert.equal(f.view.unread.value,false)
})
test('teardown cancels queued updates and disconnects layout observation',async t=>{
 const f=await setup(t);f.element.scroll(150);f.state.revision++;f.scope.stop();const n=f.disconnected()
 f.element.scrollHeight=3000;await nextTick();await nextTick();f.resize()
 assert.equal(f.element.scrollTop,150);assert.ok(n>=2)
})
