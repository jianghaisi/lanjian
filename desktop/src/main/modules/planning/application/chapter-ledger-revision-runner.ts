import type { ChapterLedgerRevisionRunFailure } from '../../../../contracts/planning/ledger-revision-queue'
import { isAppError } from '../../../core/errors/app-error'
import type { LedgerRevisionPlanEntry } from './chapter-ledger-revision-service'

/** 只依赖两个正式入口；服务本身（模型通道、正文事务）不在这里替换。 */
export type ChapterLedgerRevisionTrigger = {
  afterChapterPlanConfirmed(input: { chapterId: number; previousEntries: LedgerRevisionPlanEntry[] }): Promise<unknown>
  retryPending(): Promise<unknown>
}

/** 失败记录里的消息有上限：故障原因要给作者看，但不能变成第二个正文通道。 */
const MAX_FAILURE_MESSAGE = 2_000

/**
 * 章纲定额变更后的自动修订有两个入口：确认章纲后的后台修订、作者手动重试（PRD R9 / AC9）。
 *
 * 模型不可用由服务自己降级成待处理记录并写可读原因，不会抛到这里；
 * 抛出来的只可能是数据库 / 调度故障。这类故障既不能让「确认章纲」整体失败，
 * 也不能像以前那样 `.catch(() => undefined)` 静默吞掉：记进可观察的失败记录，
 * 界面上能看到，日志里也留下一条（只带入口、章节与错误码，不含正文片段）。
 */
export class ChapterLedgerRevisionRunner {
  private tail: Promise<void> = Promise.resolve()
  private active = 0
  private failure: ChapterLedgerRevisionRunFailure | null = null

  constructor(
    private readonly revisions: ChapterLedgerRevisionTrigger,
    private readonly now: () => Date = () => new Date(),
    private readonly observe: (failure: ChapterLedgerRevisionRunFailure) => void = (failure) => {
      console.warn(`[planning] chapter ledger revision failed: ${failure.operation} ${failure.code}`, {
        operation: failure.operation,
        chapterId: failure.chapterId,
        code: failure.code,
        message: failure.message,
        at: failure.at
      })
    }
  ) {}

  get running(): boolean {
    return this.active > 0
  }

  lastFailure(): ChapterLedgerRevisionRunFailure | null {
    return this.failure
  }

  /**
   * 确认章纲后的后台修订：永远不 reject（否则会变成未处理的 Promise 拒绝），
   * 故障落到 `lastFailure()` 与日志；确认接口本身仍然返回成功。
   */
  scheduleAfterConfirm(input: { chapterId: number; previousEntries: LedgerRevisionPlanEntry[] }): Promise<void> {
    return this.enqueue('confirm', input.chapterId, () => this.revisions.afterChapterPlanConfirmed(input))
  }

  /**
   * 作者手动重试：跑同一条正式服务。失败时既留下失败记录也把错误抛给调用方，
   * 界面因此能显示可读原因，而不是「什么都没发生」。
   */
  async retry(): Promise<void> {
    await this.enqueue('retry', null, () => this.revisions.retryPending(), true)
  }

  private enqueue(
    operation: ChapterLedgerRevisionRunFailure['operation'],
    chapterId: number | null,
    run: () => Promise<unknown>,
    rethrow = false
  ): Promise<void> {
    this.active += 1
    // 串行执行：同一章的确认修订与手动重试不会互相覆盖正文版本。
    const started = this.tail.then(async () => {
      try {
        await run()
        // 这次跑通了：上一次的数据库/调度故障不再是当前状态。
        this.failure = null
      } catch (error) {
        const failure: ChapterLedgerRevisionRunFailure = {
          operation,
          chapterId,
          code: isAppError(error) ? error.code : 'INTERNAL_ERROR',
          message: describe(error),
          at: this.now().toISOString()
        }
        this.failure = failure
        this.observe(failure)
        if (rethrow) throw error
      } finally {
        this.active -= 1
      }
    })
    this.tail = started.catch(() => undefined)
    return started
  }
}

function describe(error: unknown): string {
  const message = (error instanceof Error ? error.message : String(error ?? '')).trim()
  const text = message || '修订任务没有完成，原因未提供。'
  return text.length > MAX_FAILURE_MESSAGE ? text.slice(0, MAX_FAILURE_MESSAGE) : text
}
