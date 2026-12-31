import assert from 'node:assert/strict'
import test from 'node:test'
import { PAPER_TAB_DEPTH, paperTabFace, paperTabTextMatrix, paperTabTilt } from '../../../src/renderer/ui/windows/paper-tab-plane'

test('DOM text lands on all four focused or recessed face corners at responsive sizes', () => {
 for(const active of [false,true])for(const tilt of [46,27,8,-11]){
  for(const [width,height,x,y] of [[248,113.83,30,25],[168,77.11,21,16]]){
   const face=paperTabFace(tilt,active),m=paperTabTextMatrix(tilt,active,width,height,x,y)
   const left=(face.l+4)*width/244,right=(face.r-4)*width/244
   const project=(px:number,py:number)=>{const a=px-x,b=py-y,w=m[3]*a+m[7]*b+m[15];return{x:x+(m[0]*a+m[4]*b+m[12])/w,y:y+(m[1]*a+m[5]*b+m[13])/w}}
   for(const [sx,sy,tx,ty] of [[left,0,left,0],[right,0,right,face.t*height/116],[left,height,left,height],[right,height,right,face.b*height/116]]){
    const p=project(sx,sy);assert.ok(Math.abs(p.x-tx)<1e-8);assert.ok(Math.abs(p.y-ty)<1e-8)
   }
   const a=project(left,height*.4),b=project(right,height*.4),c=project((left+right)/2,height*.4)
   assert.ok(Math.abs((c.y-a.y)*(b.x-a.x)-(b.y-a.y)*(c.x-a.x))<1e-8)
  }
 }
})
test('petals share a focus that follows selection without breaking projected gaps',()=>{
 for(const count of [1,4,6,12])for(const selected of [0,count-1])for(const height of [77,114])for(const scroll of [0,240]){
  const selectedTop=selected*(height+2)-scroll,focus=selectedTop+height*1.45
  let previousBottom:number|undefined
  for(let index=0;index<count;index++){
   const top=index*(height+2)-scroll,tilt=paperTabTilt(top,height,selectedTop),face=paperTabFace(tilt,index===selected)
   const rightTop=top+face.t*height/116,rightBottom=top+face.b*height/116
   assert.ok(Math.abs(rightTop-((1-PAPER_TAB_DEPTH)*top+PAPER_TAB_DEPTH*focus))<1e-8)
   if(previousBottom!==undefined)assert.ok(Math.abs(rightTop-previousBottom-2*(1-PAPER_TAB_DEPTH))<1e-8)
   previousBottom=rightBottom
  }
 }
 assert.deepEqual(paperTabFace(27,true),paperTabFace(27,false),'selection must not resize the face')
})

test('selection preserves the exact paper and text projection for all fan angles', () => {
 for (const tilt of [-20,0,18,45]) {
  assert.deepEqual(paperTabFace(tilt,true),paperTabFace(tilt,false))
  assert.deepEqual(paperTabTextMatrix(tilt,true,216,100,24,18),paperTabTextMatrix(tilt,false,216,100,24,18))
 }
})
test('an offscreen selection keeps the visible petals within the viewport focus band',()=>{
 for(const selectedTop of [-2000,2000])for(const viewportHeight of [150,480]){
  const viewport={top:300,height:viewportHeight},height=77
  for(const top of [viewport.top,viewport.top+height]){
   const tilt=paperTabTilt(top,height,selectedTop,viewport)
   const focus=top+tilt*height/116/PAPER_TAB_DEPTH
   assert.ok(focus>=viewport.top+viewportHeight*.35-1e-8&&focus<=viewport.top+viewportHeight*.75+1e-8)
  }
 }
})
