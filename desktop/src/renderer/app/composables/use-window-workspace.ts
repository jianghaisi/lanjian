import { computed, ref, watch, type Ref } from 'vue'
import { useFloatingWindow } from '../../ui/windows/use-floating-window'
import { settingsSectionTitle, settingsSections } from '../services/settings-navigation'
type Ports={current:Ref<{title:string;path?:string}|null>;style:Ref<string>;active:Ref<string>;leaf:Ref<{id:string;label:string}|undefined>;settingsSection:Ref<string>;assistantOpen:Ref<boolean>;focus:Ref<boolean>;groupVisible:Ref<boolean>;libraryVisible:Ref<boolean>;marketVisible:Ref<boolean>}
export function useWindowWorkspace(ports:Ports){
 const pages=ref<Record<string,string>>({})
 const surface=ref<HTMLElement|null>(null),directory=ref(false),navigationHost=ref<HTMLElement|null>(null),navigationList=ref('')
 const enabled=computed(()=>false)
 const floating=computed(()=>false)
 const key=computed(()=>`main:${ports.active.value==='book-home'?'book-home':ports.leaf.value?.id||'settings:'+ports.settingsSection.value}`)
 const title=computed(()=> (ports.active.value==='settings' ? settingsSectionTitle(ports.settingsSection.value) : undefined) || (ports.active.value==='book-home'?'作品首页':ports.leaf.value?.label||settingsSections.find(s=>s.id===ports.settingsSection.value)?.label||'作品'))
 const window=useFloatingWindow({surface,enabled:floating,key,kind:'main'})
 const groupSurface=ref<HTMLElement|null>(null)
 const groupFloating=computed(()=>false)
 const groupWindow=useFloatingWindow({surface:groupSurface,enabled:groupFloating,key:computed(()=>'main:group-chat'),kind:'main',fullWidth:true})
 const librarySurface=ref<HTMLElement|null>(null)
 const libraryFloating=computed(()=>false)
 const libraryWindow=useFloatingWindow({surface:librarySurface,enabled:libraryFloating,key:computed(()=>'main:inspiration-library'),kind:'main',fullWidth:true})
 const marketSurface=ref<HTMLElement|null>(null)
 const marketFloating=computed(()=>false)
 const marketWindow=useFloatingWindow({surface:marketSurface,enabled:marketFloating,key:computed(()=>'main:plugin-market'),kind:'main',fullWidth:true})
 watch(() => ports.current.value?.path, () => { pages.value = {} })
 watch(key,()=>{directory.value=false})
 return {pages,navigationHost,navigationList,surface,enabled,floating,key,title,directory,window,group:{surface:groupSurface,floating:groupFloating,window:groupWindow},library:{surface:librarySurface,floating:libraryFloating,window:libraryWindow},market:{surface:marketSurface,floating:marketFloating,window:marketWindow}}
}
