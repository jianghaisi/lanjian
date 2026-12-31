import { randomUUID } from 'node:crypto'
import { AppError } from '../../../core/errors/app-error'
import type { InspirationCard, InspirationSelection, InspirationSelectionReceipt, InspirationSource } from '../../../../contracts/inspiration/types'
import type { InspirationService } from './inspiration-service'
import { inspirationDigest } from '../domain/source'

export type InspirationBook = {id:string;title:string;identity:string;run<T>(work:()=>Promise<T>):Promise<T>;find(provenance:string):Promise<string|undefined>;add(title:string,content:string,provenance:string):Promise<string>}
export type InspirationBooks = {capture(id:string):Promise<InspirationBook>}
type PreparedCard={card:InspirationCard;content:string}
type SelectionDocument={source:InspirationSource;segments:Array<{id:string;title:string;startSeconds:number|null;endSeconds:number|null}>}
type Permit={preview:InspirationSelection;book:InspirationBook;hash:string;expires:number;contents:PreparedCard[]}
export class InspirationSelectionService {
  private readonly permits=new Map<string,Permit>()
  private lane:Promise<unknown>=Promise.resolve()
  constructor(private readonly library:InspirationService,private readonly books:InspirationBooks){}
  /** 一次可收入多张卡片；每张卡片各自校验来源版本，避免跨书混入过期内容。 */
  async prepare(input:{bookId:string;cards:Array<{cardId:string;sourceVersion:string}>;operationId:string}):Promise<InspirationSelection>{
    if(!input.cards.length||input.cards.length>20)throw this.conflict()
    const documents=new Map<string,SelectionDocument>()
    const prepared:PreparedCard[]=[]
    const sources:InspirationSource[]=[]
    const seen=new Set<string>()
    for(const ref of input.cards){
      if(seen.has(ref.cardId))throw this.conflict()
      seen.add(ref.cardId)
      const card=await this.library.readCard(ref.cardId)
      if(card.stale||card.sourceVersion!==ref.sourceVersion)throw this.conflict()
      let document=documents.get(card.sourceId)
      if(!document){
        const loaded=await this.library.store.document(card.sourceId,card.sourceVersion)
        document=loaded as unknown as SelectionDocument
        documents.set(card.sourceId,document)
        sources.push(document.source)
      }
      prepared.push({card,content:this.renderCard(card,document)})
    }
    const book=await this.books.capture(input.bookId)
    const content=prepared.length===1
      ? prepared[0].content
      : prepared.map((item,index)=>`【卡片 ${index+1}｜${item.card.title}】\n${item.content}`).join('\n\n')
    const preview={token:randomUUID(),operationId:input.operationId,bookId:book.id,bookTitle:book.title,cards:prepared.map(item=>item.card),sources,content}
    for(const [key,p]of this.permits)if(p.expires<Date.now())this.permits.delete(key)
    if(this.permits.size>=32)throw this.conflict()
    const hash=inspirationDigest([book.id,book.identity,...prepared.map(item=>[item.card.id,item.card.sourceVersion]),content])
    this.permits.set(preview.token,{preview,book,hash,expires:Date.now()+600_000,contents:prepared})
    return structuredClone(preview)
  }
  commit(token:string):Promise<InspirationSelectionReceipt>{
    const result=this.lane.then(()=>this.commitNow(token));this.lane=result.then(()=>{},()=>{});return result
  }
  private async commitNow(token:string):Promise<InspirationSelectionReceipt>{
    const p=this.permits.get(token);if(!p||p.expires<Date.now())throw this.conflict()
    const {preview,book,hash,contents}=p,old=await this.library.store.effect(preview.operationId)
    if(old&&old.inputHash!==hash)throw this.conflict()
    if(old?.receipt)return old.receipt
    for(const item of contents){
      const card=await this.library.readCard(item.card.id)
      if(card.stale||card.sourceVersion!==item.card.sourceVersion||inspirationDigest(card)!==inspirationDigest(item.card))throw this.conflict()
      await this.library.store.document(card.sourceId,card.sourceVersion)
    }
    const fresh=await this.books.capture(book.id);if(fresh.identity!==book.identity)throw this.conflict()
    await this.library.store.saveEffect({operationId:preview.operationId,inputHash:hash,status:'intent'})
    return book.run(async()=>{
      const items=[] as InspirationSelectionReceipt['items']
      for(const item of contents){
        const current=await this.library.readCard(item.card.id);if(current.stale)throw this.conflict()
        const provenance=`inspiration:${current.sourceId}:${current.sourceVersion}:${current.id}`
        const materialId=await book.find(provenance)??await book.add(current.title,item.content,provenance)
        items.push({sourceId:current.sourceId,sourceVersion:current.sourceVersion,cardId:current.id,materialId})
      }
      const receipt={operationId:preview.operationId,bookId:book.id,items,createdAt:new Date().toISOString()}
      await this.library.store.saveEffect({operationId:preview.operationId,inputHash:hash,status:'completed',receipt});return receipt
    })
  }
  /** 单张卡片写进素材库的正文：情节五段 + 来源与证据。 */
  private renderCard(card:InspirationCard,document:SelectionDocument):string{
    const evidence=card.evidence.map(e=>{const s=document.segments.find(s=>s.id===e.segmentId);return s?`${s.title}${s.startSeconds===null?'':`（${s.startSeconds}—${s.endSeconds}秒）`}：${e.quote}`:`${e.quote}`}).join('\n')
    return `${card.narrative}\n\n冲突：${card.conflict}\n人物选择：${card.choice}\n结果：${card.outcome}\n转折：${card.turn}\n伏笔：${card.foreshadowing}\n\n来源：${document.source.title}\n版本：${card.sourceVersion}\n${evidence}`
  }
  private conflict(){return new AppError('CONFLICT','灵感卡、目标作品或预览依据已变化，请重新核对。',{recoverable:true})}
}
