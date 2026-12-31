export type WindowRect = { x: number; y: number; width: number; height: number }
export type WindowSize = { width: number; height: number }
export type WindowKind = 'main' | 'assistant' | 'navigation'
export type ResizeEdge = 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'nw'
export const windowLayoutKey = 'lanjian-window-layout-v1'
export const windowEdges: ResizeEdge[] = ['n','ne','e','se','s','sw','w','nw']
const limit=(n:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,n))
export function windowBounds(size:WindowSize,kind:WindowKind,fullWidth=false):WindowRect {
  const left=kind==='main'&&!fullWidth?Math.min(272,Math.max(220,size.width*.165))+24:16
  const short=size.height<=480
  return {x:Math.min(left,Math.max(8,size.width-320)),y:short?10:18,width:Math.max(1,size.width-left-24),height:Math.max(1,size.height-(short?30:50))}
}
export function fitWindow(rect:WindowRect,bounds:WindowRect,kind:WindowKind):WindowRect {
  const width=limit(rect.width,Math.min(kind==='navigation'?220:kind==='main'?540:310,bounds.width),bounds.width)
  const height=limit(rect.height,Math.min(kind==='navigation'?240:kind==='main'?300:360,bounds.height),bounds.height)
  return {x:limit(rect.x,bounds.x,bounds.x+bounds.width-width),y:limit(rect.y,bounds.y,bounds.y+bounds.height-height),width,height}
}
// The work window always takes its full stage width: the assistant is an
// independent floating window that overlays the right edge instead of
// reserving a column, so opening it never resizes the window underneath.
export function defaultWindow(size:WindowSize,kind:WindowKind,fullWidth=false):WindowRect {
  const bounds=windowBounds(size,kind,fullWidth)
  const width=kind==='navigation'?Math.min(272,Math.max(220,size.width*.165)):kind==='assistant'?430:bounds.width
  const short=size.height<=480
  const height=short?bounds.height:kind==='assistant'?Math.min(620,bounds.height-70):bounds.height-16
  return fitWindow({x:kind==='assistant'?size.width-width-30:bounds.x,y:short?bounds.y:kind==='assistant'?78:28,width,height},bounds,kind)
}
export function changeWindow(start:WindowRect,dx:number,dy:number,edge:ResizeEdge|'move',bounds:WindowRect,kind:WindowKind):WindowRect {
  if(edge==='move')return fitWindow({...start,x:start.x+dx,y:start.y+dy},bounds,kind)
  const minW=Math.min(kind==='navigation'?220:kind==='main'?540:310,bounds.width),minH=Math.min(kind==='navigation'?240:kind==='main'?300:360,bounds.height)
  let l=start.x,r=l+start.width,t=start.y,b=t+start.height
  if(edge.includes('w'))l=limit(l+dx,bounds.x,r-minW)
  if(edge.includes('e'))r=limit(r+dx,l+minW,bounds.x+bounds.width)
  if(edge.includes('n'))t=limit(t+dy,bounds.y,b-minH)
  if(edge.includes('s'))b=limit(b+dy,t+minH,bounds.y+bounds.height)
  return fitWindow({x:l,y:t,width:r-l,height:b-t},bounds,kind)
}
export function parseWindowLayouts(raw:string|null):Record<string,WindowRect>{
  if(!raw||raw.length>60000)return {}
  try{
    const data:unknown=JSON.parse(raw)
    if(!data||typeof data!=='object'||Array.isArray(data))return {}
    return Object.fromEntries(Object.entries(data).filter(([key,value])=>key.length<140&&/^(main|assistant|navigation):[\w:-]+$/.test(key)&&value&&['x','y','width','height'].every(k=>typeof value[k]==='number'&&Number.isFinite(value[k])&&Math.abs(value[k])<20000)&&value.width>0&&value.height>0).slice(0,100))
  }catch{return {}}
}
