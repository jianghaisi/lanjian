import test from 'node:test'
import assert from 'node:assert/strict'
import { effectScope, nextTick, ref } from 'vue'
import { useStudioNavigation } from '../../../src/renderer/app/composables/use-studio-navigation'

test('a slow read never swallows the next navigation and cannot clear its pending state', async () => {
 const scope=effectScope(), calls:string[]=[], resolvers:(()=>void)[]=[]
 const navigation=scope.run(()=>useStudioNavigation({
  current:ref({path:'/isolated-book'}),active:ref('book-home'),leaf:ref(undefined),
  navigate:id=>{calls.push(id);return new Promise<void>(resolve=>resolvers.push(resolve))}
 }))!
 const first=navigation.navigate('world-map'),second=navigation.navigate('foreshadows')
 assert.deepEqual(calls,['world-map','foreshadows'])
 resolvers[0]();await first;assert.equal(navigation.pending.value,true)
 resolvers[1]();await second;assert.equal(navigation.pending.value,false)
 scope.stop()
})
test('home does not invent a last task; refused navigation cannot change recent work', async () => {
 const scope=effectScope(), current=ref({path:'/isolated-book'}),active=ref('book-home'),leaf=ref<{id:string}|undefined>()
 const navigation=scope.run(()=>useStudioNavigation({current,active,leaf,navigate:async()=>{}}))!
 const readLast=()=>navigation.lastLeaf.value
 assert.equal(readLast(),undefined)
 await navigation.navigate('total-outline');assert.equal(readLast(),undefined)
 active.value='outline';leaf.value={id:'total-outline'};await nextTick()
 assert.equal(readLast()?.id,'total-outline')
 active.value='book-home';leaf.value=undefined;await nextTick()
 assert.equal(readLast()?.id,'total-outline')
 current.value={path:'/other-book'};leaf.value={id:'chapters'};await nextTick()
 assert.equal(readLast(),undefined)
 scope.stop()
})

