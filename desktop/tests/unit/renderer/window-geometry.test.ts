import assert from 'node:assert/strict'
import test from 'node:test'
import {changeWindow,defaultWindow,fitWindow,parseWindowLayouts,windowBounds,windowEdges,type WindowRect} from '../../../src/renderer/ui/windows/window-geometry'
const size={width:1672,height:881},bounds=windowBounds(size,'main')
const inside=(r:WindowRect,b:WindowRect)=>{assert.ok(r.x>=b.x&&r.y>=b.y);assert.ok(r.x+r.width<=b.x+b.width+.001&&r.y+r.height<=b.y+b.height+.001);assert.ok(r.width>0&&r.height>0)}
test('each supported viewport clamps both windows inside the workspace and above navigation',()=>{
 for(const size of [{width:1672,height:881},{width:1366,height:708},{width:1536,height:816},{width:910,height:464},{width:640,height:360}])for(const kind of ['main','assistant','navigation'] as const){
  const b=windowBounds(size,kind);inside(defaultWindow(size,kind),b)
  inside(fitWindow({x:-500,y:10000,width:10000,height:10000},b,kind),b)
 }
})
test('all eight handles preserve the fixed opposite edges and minimum size',()=>{
 const start={x:360,y:90,width:760,height:460}
 for(const edge of windowEdges){
  const changed=changeWindow(start,36,24,edge,bounds,'main');inside(changed,bounds)
  if(!edge.includes('w'))assert.equal(changed.x,start.x)
  if(!edge.includes('n'))assert.equal(changed.y,start.y)
  if(edge.includes('w'))assert.equal(changed.x+changed.width,start.x+start.width)
  if(edge.includes('n'))assert.equal(changed.y+changed.height,start.y+start.height)
  const extreme=changeWindow(start,100000,-100000,edge,bounds,'main');inside(extreme,bounds);assert.ok(extreme.width>=540&&extreme.height>=300)
 }
})
test('move preserves size while limiting all four boundaries',()=>{
 const start={x:360,y:90,width:760,height:460}
 for(const delta of [-100000,100000]){
  const r=changeWindow(start,delta,delta,'move',bounds,'main');inside(r,bounds);assert.equal(r.width,start.width);assert.equal(r.height,start.height)
 }
})
test('layouts reject broken values and keep independent window identities',()=>{
 const r={x:350,y:28,width:700,height:500}
 assert.deepEqual(parseWindowLayouts('oops'),{})
 assert.deepEqual(parseWindowLayouts(JSON.stringify({'main:world':r,'assistant:global':{...r,width:340},'other:id':r,'main:bad':{...r,width:-2}})),{'main:world':r,'assistant:global':{...r,width:340}})
 assert.deepEqual(parseWindowLayouts('{"main:world":{"x":1e999,"y":2,"width":3,"height":4}}'),{})
 assert.deepEqual(parseWindowLayouts('[]'),{})
})
test('the assistant floats above the work window instead of reserving a column',()=>{
 const work=defaultWindow(size,'main'),assistant=defaultWindow(size,'assistant')
 assert.equal(work.width,bounds.width)
 assert.ok(assistant.x<work.x+work.width&&assistant.x+assistant.width>work.x,'assistant overlays the work window')
 assert.ok(assistant.x+assistant.width<=size.width-8)
 assert.deepEqual(fitWindow(work,bounds,'main'),work)
 const compact={width:910,height:464},compactWork=defaultWindow(compact,'main')
 assert.equal(compactWork.width,windowBounds(compact,'main').width)
})

test('short workspaces retain a lower margin without reserving a removed global rail',()=>{
 for(const height of [336,464,480])for(const kind of ['main','assistant','navigation'] as const){
  const size={width:683,height},b=windowBounds(size,kind),r=defaultWindow(size,kind)
  assert.equal(r.y,10);assert.equal(r.height,height-30)
  assert.ok(r.y+r.height<=height-20)
  const preference={x:300,y:80,width:700,height:650},copy={...preference}
  inside(fitWindow(preference,b,kind),b);assert.deepEqual(preference,copy)
 }
})

test('discussion uses full-width independent bounds at 100–200% and stays within the stage',()=>{
 for(const size of [{width:1672,height:881},{width:683,height:336},{width:540,height:300}]){
  const full=windowBounds(size,'main',true),normal=windowBounds(size,'main')
  assert.equal(full.x,16);assert.ok(full.width>normal.width)
  const chosen=defaultWindow(size,'main',true)
  assert.equal(chosen.width,full.width);inside(chosen,full)
  for(const edge of windowEdges)inside(changeWindow(chosen,10000,10000,edge,full,'main'),full)
  assert.ok(chosen.y+chosen.height<=size.height-20)
 }
 const main={x:310,y:28,width:720,height:510},discussion={x:40,y:18,width:1200,height:700}
 assert.deepEqual(parseWindowLayouts(JSON.stringify({'main:desk':main,'main:group-chat':discussion})),{'main:desk':main,'main:group-chat':discussion})
})

 test('navigation layout persists independently and all handles stay inside the stage',()=>{
 const size={width:683,height:336},b=windowBounds(size,'navigation'),r=defaultWindow(size,'navigation')
 for(const edge of [...windowEdges,'move'] as const) for(const d of [-10000,10000]) inside(changeWindow(r,d,d,edge,b,'navigation'),b)
 assert.deepEqual(parseWindowLayouts(JSON.stringify({'navigation:planning':r})),{'navigation:planning':r})
 })


test('default navigation and work window keep a gap at narrow widths and high zoom',()=>{
 for(const width of [640,683,880,910,1100,1366,1672]){
  const size={width,height:336},nav=defaultWindow(size,'navigation'),main=defaultWindow(size,'main')
  assert.ok(main.x>=nav.x+nav.width+8,`overlap at ${width}px`)
  assert.ok(main.x+main.width<=width-24)
 }
})
