import type { AutomationLevel, AutomationSettings } from '../../../../contracts/planning/automation'
import type { ChapterLedgerPlanEntry } from '../../review/domain/chapter-ledger-fulfillment'
import type { AutomationGeneration, AutomationPorts, LedgerBooking } from './project-automation-service'

/**
 * 生产接线用的只读依赖。全部来自现有服务（WorkspaceService / OutlinePlanningService /
 * SqliteManuscriptService / DocumentService），不新增门禁判定，也不复制业务规则。
 */
export type ProjectAutomationSources = {
  settings(): Promise<AutomationSettings>
  saveSettings(level: AutomationLevel): Promise<AutomationSettings>
  chapters(): Promise<Array<{ id: number; position: number }>>
  chapter(chapterId: number): Promise<{ id: number; position: number; bodyVersionId?: string | null }>
  chapterOutline(chapterId: number): Promise<{ content: string; confirmed: boolean; stale: boolean }>
  /** 与界面同一套 workflowStatus：`readyForProse` 是唯一正文门禁。 */
  workflowStatus(chapterId: number): Promise<{ readyForProse: boolean; missingForProse: string[] }>
  storyEntities(): Promise<Array<{ entityType: string; canonicalName: string; nameStatus: 'named' | 'unnamed' }>>
  confirmChapterOutline(chapterId: number): Promise<void>
  chapterLedgerPlan(chapterId: number): Promise<ChapterLedgerPlanEntry[]>
  /** 上次确认章纲时已经落账的定额：与保存的定额比对，决定是否需要重新确认记账。 */
  chapterMaterializedLedger(chapterId: number): Promise<LedgerBooking[]>
  replaceChapterLedgerPlan(chapterId: number, entries: ChapterLedgerPlanEntry[]): Promise<void>
  resourceLedger(): Promise<{ balances: Array<{ resourceName: string; quantity: number; isNegative: boolean }> }>
  generation?: AutomationGeneration
}

/**
 * 把现有服务包成自动化端口。所有写操作都走与界面相同的正式入口；
 * `generation` 缺项时自动化按「模型不可用」中断，绝不在本地伪造章纲、账目或正文。
 */
export function createProjectAutomationPorts(sources: ProjectAutomationSources): AutomationPorts {
  return {
    settings: () => sources.settings(),
    chapters: () => sources.chapters(),
    chapterState: async (chapterId) => {
      const [chapter, outline, entities] = await Promise.all([
        sources.chapter(chapterId),
        sources.chapterOutline(chapterId),
        sources.storyEntities()
      ])
      return {
        chapterId,
        position: chapter.position,
        outline,
        unnamedCharacters: entities.filter((entity) => entity.entityType === 'character' && entity.nameStatus === 'unnamed').length,
        bodyVersionId: chapter.bodyVersionId ?? null
      }
    },
    proseGate: async (chapterId) => {
      const status = await sources.workflowStatus(chapterId)
      return { ready: status.readyForProse, missing: status.missingForProse }
    },
    balances: async () => (await sources.resourceLedger()).balances,
    entityNames: () => sources.storyEntities(),
    confirmChapterOutline: (chapterId) => sources.confirmChapterOutline(chapterId),
    ledgerPlan: (chapterId) => sources.chapterLedgerPlan(chapterId),
    materializedLedger: (chapterId) => sources.chapterMaterializedLedger(chapterId),
    recordLedgerPlan: (chapterId, entries) => sources.replaceChapterLedgerPlan(chapterId, entries),
    generation: sources.generation ?? {}
  }
}
