// Cache only validated native activity; no window object crosses contextBridge.
export function createWindowActivityBridge(){
  let active:boolean|undefined,revision=0
  const listeners=new Set<(active:boolean)=>void>()
  return {
    receive(value:unknown){
      if(typeof value!=='boolean')return
      active=value;revision++
      for(const listener of listeners)listener(value)
    },
    subscribe(listener:(active:boolean)=>void){
      listeners.add(listener)
      const ticket=revision
      queueMicrotask(()=>{if(listeners.has(listener)&&ticket===revision&&active!==undefined)listener(active)})
      return ()=>{listeners.delete(listener)}
    }
  }
}
