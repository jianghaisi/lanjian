import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { decodeModelProfile, decodeGlobalModelCatalog } from '../../../src/contracts/models/model-profile'
import { BOOK_MODEL_TASKS } from '../../../src/contracts/models/book-model-settings'
import { LOCAL_CONNECTION_ID } from '../../../src/contracts/models/local-model-contracts'
import { ModelConnectionsStore, GLOBAL_CONNECTIONS_FILE } from '../../../src/main/modules/models/adapters/model-connections-store'
import { ModelConnectionsService } from '../../../src/main/modules/models/application/model-connections-service'
import { NewBookModelDefaults } from '../../../src/main/modules/models/application/new-book-model-defaults'
import { bookModelConfigInputs } from '../../../src/main/modules/models/adapters/book-model-configs'
import { profileModelPorts } from '../../../src/main/modules/models/application/profile-models'
import { currentModelExecution } from '../../../src/main/modules/models/application/model-execution-context'
import type { LocalTextProvider } from '../../../src/main/modules/models/domain/model-provider'
import type { ModelCatalogEntry } from '../../../src/contracts/models/model-catalog-metadata'
import type { LegacyModelProfile } from '../../../src/contracts/models/types'
import { randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { InspirationStore } from '../../../src/main/modules/inspiration/adapters/inspiration-store'
import { InspirationService } from '../../../src/main/modules/inspiration/application/inspiration-service'

const profile = () => ({ connectionId: 'global-fixture', model: 'fixture', parameterPolicy: { version: 2 as const, mode: 'auto' as const } })
async function fixture(t: TestContext,protocol:'openai-compatible'|'gemini-native'='openai-compatible') {
  const parent = await realpath(tmpdir()), root = await realpath(await mkdtemp(join(parent, 'lanjian-profile-capability-')))
  t.after(async () => { assert.equal(dirname(root), parent); assert.equal(await realpath(root), root); await rm(root, { recursive: true, force: true }) })
  let decrypts = 0, ready = true
  const calls: string[] = []
  const localProfiles:LegacyModelProfile[]=[]
  const completionProfiles:LegacyModelProfile[]=[]
  const store = new ModelConnectionsStore(root)
  const globals = new ModelConnectionsService(store, { available: () => true, encrypt: value => Buffer.from(value).toString('base64'), decrypt: value => { decrypts++; return Buffer.from(value, 'base64').toString() } }, () => 'global-fixture')
  const defaults = new NewBookModelDefaults(store, bookModelConfigInputs)
  const limits={contextTokens:32768,systemReserveTokens:1024,maxOutputTokens:8192,recommendedOutputTokens:2048}
  const local: LocalTextProvider = { ready: async () => ready, listModels: async () => ['fixture'], limits: () => limits, complete: async input => { completionProfiles.push(structuredClone(input.profile)); return { content: 'synthetic metadata result' } }, toolStep: async(model,profile)=>{calls.push(model);localProfiles.push(structuredClone(profile));return {content:'fixture result',toolCalls:[]}} }
  const cached = { revision: 1 }
  let entries:ModelCatalogEntry[]|undefined=[{id:'catalog-choice'},{id:'fixture'}]
  const ports = profileModelPorts(globals, defaults, local, (_id, revision) => revision === cached.revision ? entries : undefined)
  await globals.create({ expectedRevision: 0, name: '隔离测试', baseUrl: 'http://127.0.0.1:1/v1', protocol, apiKey: 'fixture-only-never-author-key' })
  return { root, globals, defaults, ports, calls,localProfiles,completionProfiles,limits,setCatalog:(value:ModelCatalogEntry[]|undefined)=>{entries=value}, decrypts: () => decrypts, setReady: (value: boolean) => { ready = value } }
}

test('standalone profiles preserve authoritative legacy/policy validation and reject hidden fields', () => {
  assert.deepEqual(decodeModelProfile(profile()), profile())
  assert.deepEqual(decodeModelProfile({ connectionId: LOCAL_CONNECTION_ID, model: 'fixture', temperature: 0.6, topP: 0.9, maxTokens: 1024 }), { connectionId: LOCAL_CONNECTION_ID, model: 'fixture', temperature: 0.6, topP: 0.9, maxTokens: 1024 })
  for (const value of [{ ...profile(), apiKey: 'hidden' }, { ...profile(), connectionId: 'private-book-reference' }, { ...profile(), parameterPolicy: { version: 2, mode: 'auto', arbitrary: true } }, { ...profile(), connectionId: '' }]) assert.throws(() => decodeModelProfile(value))
})

test('remote fingerprint follows actual tools metadata and remains stable for an equivalent catalog',async t=>{
  const f=await fixture(t,'gemini-native'),selected={...profile(),model:'gemini-2.5-flash'}
  const entry={id:selected.model,outputTokenLimit:4096,inputTokenLimit:32768,supportedGenerationMethods:['generateContent']}
  f.setCatalog([entry])
  const first=await f.ports.capture(selected)
  f.setCatalog([{id:'unrelated'}, {...entry,displayName:'同一模型新显示名'}])
  const equivalent=await f.ports.capture(selected)
  assert.equal(first.identity,equivalent.identity)
  entry.outputTokenLimit=8192
  f.setCatalog([entry])
  const increased=await f.ports.capture(selected)
  assert.notEqual(first.identity,increased.identity)
  f.setCatalog(undefined)
  const missing=await f.ports.capture(selected)
  assert.notEqual(missing.identity,increased.identity)
  assert.notEqual(missing.identity,first.identity)
  const budgets:number[]=[]
  t.mock.method(globalThis,'fetch',async(_url:unknown,init:RequestInit)=>{
    budgets.push(JSON.parse(String(init.body)).generationConfig.maxOutputTokens)
    return Response.json({candidates:[{content:{parts:[{text:'synthetic'}]},finishReason:'STOP'}]})
  })
  for(const captured of [first,increased])await captured.run(()=>captured.model.step([{role:'user',content:'synthetic'}],[],new AbortController().signal))
  // 自动档不发输出上限：抓到的两代 generation 都不在请求里出现上限字段。
  assert.deepEqual(budgets,[undefined,undefined],'automatic captures leave the output limit to the provider default')
  // 抓取仍要固定在请求上：作者显式填写时，抓到的值必须照发，而不是退回当前设置。
  const pinned=await f.ports.capture({...selected,parameterPolicy:{version:1 as const,mode:'custom' as const,overrides:{maxTokens:2048}}})
  f.setCatalog([{id:selected.model,outputTokenLimit:8192,inputTokenLimit:32768,supportedGenerationMethods:['generateContent']}])
  await pinned.run(()=>pinned.model.step([{role:'user',content:'synthetic'}],[],new AbortController().signal))
  assert.equal(budgets[2],2048,'a captured explicit budget is still emitted verbatim')
})

test('local fingerprint follows request budgets and captured limits do not drift before dispatch',async t=>{
  const f=await fixture(t),selected={...profile(),connectionId:LOCAL_CONNECTION_ID}
  const first=await f.ports.capture(selected),equivalent=await f.ports.capture(selected)
  assert.equal(first.identity,equivalent.identity)
  f.limits.recommendedOutputTokens=4096
  const changed=await f.ports.capture(selected)
  assert.notEqual(first.identity,changed.identity)
  for(const capability of [first,changed])await capability.model.step([{role:'user',content:'synthetic'}],[],new AbortController().signal)
  assert.deepEqual(f.localProfiles.map(p=>p.maxTokens),[2048,4096])
  f.limits.systemReserveTokens=2048
  assert.notEqual(changed.identity,(await f.ports.capture(selected)).identity,'reserve basis is also part of the capability')
})

test('changed catalog generation prevents inspiration cache reuse and paused-job resume',async t=>{
  const f=await fixture(t,'gemini-native'),selected={...profile(),model:'gemini-2.5-flash'}
  let calls=0
  const library=new InspirationService(new InspirationStore(f.root,'fixture-author'),{capture:async p=>({fingerprint:(await f.ports.capture(p)).identity,complete:async()=>{calls++;return '{"cards":[]}'}})})
  const finish=async(id:string)=>{for(let n=0;n<100;n++){const value=await library.getJob(id);if(value.status!=='running')return value;await delay(5)}throw Error('synthetic job did not settle')}
  try {
    f.setCatalog([{id:selected.model,outputTokenLimit:4096}])
    const sources=await library.importCommit((await library.importPreview([{name:'完整片段.txt',dataBase64:Buffer.from('仅描述自然风景。').toString('base64')},{name:'两个片段.txt',dataBase64:Buffer.from('第一章 日\n仅描述白天风景。\n第二章 夜\n仅描述夜间风景。').toString('base64')}])).token)
    const input=(index:number)=>({sourceId:sources[index].id,sourceVersion:sources[index].version,operationId:randomUUID(),profile:selected,maxCalls:1})
    const completed=await finish((await library.extract(input(0))).id)
    assert.equal(completed.status,'succeeded')
    assert.equal((await library.extract(input(0))).id,completed.id,'equivalent parameters reuse completed work')
    const paused=await finish((await library.extract(input(1))).id)
    assert.equal(paused.status,'paused-limit');assert.equal(calls,2)
    f.setCatalog([{id:selected.model,outputTokenLimit:8192}])
    await assert.rejects(library.resume({jobId:paused.id,expectedRevision:paused.revision}),{code:'CONFLICT'})
    assert.equal(calls,2,'resume rejects before inference')
    const fresh=await finish((await library.extract(input(0))).id)
    assert.notEqual(fresh.id,completed.id);assert.notEqual(fresh.fingerprint,completed.fingerprint);assert.equal(calls,3)
  } finally {await library.shutdown()}
})

test('catalog combines current global cache and defaults without writes, decryptions or book access', async t => {
  const f = await fixture(t), selected = { ...profile(), connectionId: 'shared-ref', model: 'manual-choice' }
  const current = await f.defaults.get()
  await f.defaults.save({ expectedRevision: current.revision, expectedCatalogRevision: current.catalogRevision, template: { version: 5, references: [{ kind: 'global', id: 'shared-ref', globalConnectionId: 'global-fixture' }], routingMode: 'shared', shared: selected, tasks: Object.fromEntries(BOOK_MODEL_TASKS.map(task => [task, selected])) } })
  const before = await readFile(join(f.root, GLOBAL_CONNECTIONS_FILE)), decrypts = f.decrypts()
  const catalog = decodeGlobalModelCatalog(await f.ports.catalog())
  assert.deepEqual(catalog.models['global-fixture'], ['catalog-choice', 'fixture', 'manual-choice'])
  assert.equal(f.decrypts(), decrypts)
  assert.deepEqual(await readFile(join(f.root, GLOBAL_CONNECTIONS_FILE)), before)
  assert.doesNotMatch(JSON.stringify(catalog), /fixture-only-never-author-key|encryptedApiKey/)
  assert.throws(() => decodeGlobalModelCatalog({ ...catalog, apiKey: 'hidden' }))
  assert.throws(() => decodeGlobalModelCatalog({ ...catalog, models: { unknown: ['foreign'] } }))
  assert.throws(() => decodeGlobalModelCatalog({ ...catalog, models: { 'global-fixture': [''] } }))
  const view = await f.globals.list()
  await f.globals.update({ expectedRevision: view.revision, id: 'global-fixture', connectionRevision: view.connections[0].revision, name: '重命名' })
  assert.deepEqual((await f.ports.catalog()).models['global-fixture'], ['manual-choice'], 'stale cache revision is not reused')
})

test('captured remote model rejects credential revision drift before dispatch', async t => {
  const f = await fixture(t), capability = await f.ports.capture(profile())
  const completion = await capability.completion()
  assert.match(capability.identity, /^[a-f\d]{64}$/)
  const view = await f.globals.list()
  await f.globals.update({ expectedRevision: view.revision, id: 'global-fixture', connectionRevision: view.connections[0].revision, enabled: false })
  await assert.rejects(capability.model.step([{ role: 'user', content: 'synthetic' }], [], new AbortController().signal), { code: 'CONFLICT' })
  await assert.rejects(completion.complete('synthetic metadata'), { code: 'CONFLICT' })
  await assert.rejects(f.ports.capture(profile()), { code: 'FEATURE_UNAVAILABLE' })
})

test('member tasks have distinct identities and completion retains captured local limits without eager inference', async t => {
  const f = await fixture(t), selected = { ...profile(), connectionId: LOCAL_CONNECTION_ID }
  const outline = await f.ports.capture(selected, 'outline')
  const review = await f.ports.capture(selected, 'review')
  assert.notEqual(outline.identity, review.identity)
  const completion = await review.completion()
  assert.deepEqual(f.calls, [])
  assert.equal(f.completionProfiles.length, 0)
  f.limits.maxOutputTokens = 64
  f.limits.recommendedOutputTokens = 32
  await completion.complete('synthetic metadata')
  const second = await review.completion()
  await second.complete('synthetic metadata')
  assert.equal(f.completionProfiles.length, 2)
  assert.ok(f.completionProfiles[0].maxTokens > 64, 'completion uses the original captured budget')
  assert.deepEqual(f.completionProfiles[0], f.completionProfiles[1])
  assert.notEqual(review.identity, (await f.ports.capture(selected, 'review')).identity)
})

test('local capture requires readiness, freezes caller input and keeps execution scope private', async t => {
  const f = await fixture(t), selected = { ...profile(), connectionId: LOCAL_CONNECTION_ID }
  f.setReady(false)
  await assert.rejects(f.ports.capture(selected), { code: 'FEATURE_UNAVAILABLE' })
  f.setReady(true)
  const capability = await f.ports.capture(selected)
  selected.model = 'changed-after-capture'
  assert.equal(currentModelExecution(), undefined)
  await capability.run(async () => {
    assert.equal(currentModelExecution()?.profile.model, 'fixture')
    assert.equal((await capability.model.step([{ role: 'user', content: 'synthetic' }], [], new AbortController().signal)).content, 'fixture result')
  })
  assert.deepEqual(f.calls, ['fixture'])
  assert.equal(currentModelExecution(), undefined)
})
