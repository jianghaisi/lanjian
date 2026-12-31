import assert from 'node:assert/strict'
import { test } from 'node:test'
const { createCharactersEntitiesActions } = await import(new URL('../../../src/renderer/features/characters/composables/create-entities-actions.js',import.meta.url).href) as {
  createCharactersEntitiesActions(ports: object): { saveStoryEntity(): Promise<unknown> }
}
test('a rejected entity save retains the exact unsaved draft and does not reload over it',async()=>{
  const draft = {id:'a',canonicalName:'林澈',entityType:'character',status:'approved',profileJson:'{"description":"未保存的中文修改"}'}
  const state = {value:draft}
  const notices: string[] = []
  const actions = createCharactersEntitiesActions({
    storyEntityDraft:state, guard:async()=>undefined,
    current:{value:{path:'G:/project/作品/示例'}}, notice:(message:string)=>{notices.push(message)},
    recoveryStorage:{getItem:()=>null,setItem:()=>{},removeItem:()=>{}},
    storyEntities:{value:[]}, storyEntityRelations:{value:[]}, storyEntitiesLoaded:{value:true}
  })
  assert.equal(await actions.saveStoryEntity(),undefined)
  assert.equal(state.value,draft)
  assert.equal(state.value.profileJson,'{"description":"未保存的中文修改"}')
  assert.deepEqual(notices,[])
})
