import type { LedgerRevisionPlanEntry } from './chapter-ledger-revision-service'

/**
 * 章纲确认即记账（PRD R6 / AC8）。
 *
 * 界面的「确认章纲」按钮与项目级自动化必须走同一条流程，否则自动档算出来的余额、
 * 后续章节重算结果与正文修订都会和作者手工确认的结果不同：
 *
 * 确认章纲 → 记住重算前已落账的定额 → 按本章新定额覆盖账目并重算余额 → 调度受影响正文修订。
 *
 * 自动化绝不在这里走捷径：它只是调用同一个入口，不自己实现确认或记账。
 */
export type ChapterOutlineConfirmationPorts<Status> = {
  /** 与界面「确认章纲」按钮相同的入口。 */
  confirmChapterOutline(chapterId: number): Promise<Status>
  /** 该章上次确认时已经落账的定额；重算后用来区分「改/删了哪条」。 */
  materializedLedger(chapterId: number): Promise<LedgerRevisionPlanEntry[]>
  /** 按本章当前定额覆盖账目，并重算该章及之后的余额（不保留历史账）。 */
  materializeLedger(chapterId: number): Promise<void>
  /** 受影响正文的后台修订；不阻塞确认本身，数据库/调度故障由 runner 记录。 */
  scheduleRevision(input: { chapterId: number; previousEntries: LedgerRevisionPlanEntry[] }): void
  /** 把本版章纲已选的人物/地点/物品/组织引用落到当前章纲节点上。 */
  materializeEntityRefs(chapterId: number): Promise<void>
}

export class ChapterOutlineConfirmation<Status = unknown> {
  constructor(private readonly ports: ChapterOutlineConfirmationPorts<Status>) {}

  async confirm(chapterId: number): Promise<Status> {
    const status = await this.ports.confirmChapterOutline(chapterId)
    // 章纲确认即记账（PRD R6）；引用同理，确认这一版就把它落到章纲节点上，
    // 而不是留在某次未确认的编辑里。
    await this.ports.materializeEntityRefs(chapterId)
    // 重算前先记住该章已经落账的定额：「改/删了哪条」只能在这里比较出来。
    const previousEntries = await this.ports.materializedLedger(chapterId)
    await this.ports.materializeLedger(chapterId)
    this.ports.scheduleRevision({ chapterId, previousEntries })
    return status
  }
}
