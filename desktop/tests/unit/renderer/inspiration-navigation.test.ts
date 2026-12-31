import assert from 'node:assert/strict'
import test from 'node:test'
import { useInspirationNavigation } from '../../../src/renderer/app/composables/use-inspiration-navigation'

const deferred = <T>() => { let resolve!: (value:T)=>void; const promise=new Promise<T>(done=>{resolve=done}); return {promise,resolve} }
function setup(prepare=async()=>true) { let book:string|null='a',blocked=false;const nav=useInspirationNavigation({bookKey:()=>book,blocked:()=>blocked,prepare});return {nav,setBook:(value:string|null)=>{book=value},block:()=>{blocked=true}} }

test('cancelled save guard and busy workspace keep the original page',async()=>{
  const first=setup(async()=>false);assert.equal(await first.nav.show(),false);assert.equal(first.nav.visible.value,false)
  const second=setup();second.block();assert.equal(await second.nav.show(),false);assert.equal(second.nav.pending.value,false)
})
test('stale open cannot reveal the library in a different book or after close',async()=>{
  for(const change of ['book','close']) { const wait=deferred<boolean>(),state=setup(()=>wait.promise),request=state.nav.show();if(change==='book')state.setBook('b');else state.nav.close();wait.resolve(true);assert.equal(await request,false);assert.equal(state.nav.visible.value,false);assert.equal(state.nav.pending.value,false) }
})
test('only a successful current navigation exits; rejection keeps the library',async()=>{
  const {nav}=setup();await nav.show();await nav.navigate(async()=>false,value=>value);assert.equal(nav.visible.value,true)
  await assert.rejects(nav.navigate(async()=>{throw Error('read failed')},()=>true));assert.equal(nav.visible.value,true)
  await nav.navigate(async()=>true,value=>value);assert.equal(nav.visible.value,false)
})
test('a new library selection survives an older navigation completion',async()=>{
  const {nav}=setup();await nav.show();const wait=deferred<boolean>(),request=nav.navigate(()=>wait.promise,value=>value)
  await nav.show();wait.resolve(true);await request;assert.equal(nav.visible.value,true)
})
