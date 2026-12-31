import test from 'node:test'
import assert from 'node:assert/strict'
import {setImmediate} from 'node:timers/promises'
import {createLibraryWorkspaceLoadingActions} from '../../../src/renderer/features/library/composables/create-workspace-loading-actions.js'

function fixture({matching=false,deferBootstrap=false}={}) {
 let release,fail,releaseBootstrap,active=true
 const status=new Promise((yes,no)=>{release=yes;fail=no})
 const bootstrapGate=new Promise(yes=>{releaseBootstrap=yes})
 const calls=[],book={id:'isolated-book'},chapters={value:[]}
 const ports={
  current:{value:book},selectedId:{value:null},workspaceLoadError:{value:''},chapters,
  workspaceRequests:{begin:()=>({workItemId:book.id}),isCurrent:()=>active},setWorkspaceOpeningPhase:()=>{},
  desktop:{projects:{sqliteStorageStatus:()=>{calls.push('storage');return status}},workspace:{bootstrap:async()=>{calls.push('bootstrap');if(deferBootstrap)await bootstrapGate;return matching?{workItem:{id:book.id},chapters:[{id:'chapter-1'}]}:{workItem:{id:'obsolete'}}}}}
 }
 return {calls,release,fail,releaseBootstrap,chapters,actions:createLibraryWorkspaceLoadingActions(ports),obsolete:()=>{active=false}}
}
test('the initial workspace snapshot starts without waiting for the separate storage-status read',async()=>{
 const f=fixture(),load=f.actions.loadWorkspace();await setImmediate()
 const whilePending=[...f.calls];f.release({storageMode:'files'})
 assert.equal(await load,false)
 assert.deepEqual(whilePending,['storage','bootstrap'])
 assert.deepEqual(f.calls,['storage','bootstrap'])
})
test('a replaced opening request never applies the bootstrap snapshot',async()=>{
 const f=fixture({matching:true,deferBootstrap:true}),load=f.actions.loadWorkspace();await setImmediate()
 f.obsolete();f.releaseBootstrap();f.release({})
 assert.equal(await load,false);assert.deepEqual(f.chapters.value,[])
})
test('an unavailable status still allows the compound reader to report its authoritative state',async()=>{
 const f=fixture(),load=f.actions.loadWorkspace();f.fail(Error('isolated status failure'))
 assert.equal(await load,false);assert.deepEqual(f.calls,['storage','bootstrap'])
})
