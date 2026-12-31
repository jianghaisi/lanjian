import { StructuredResponseFailure } from '../../assistant/application/structured-response-repair'
import { randomUUID } from 'node:crypto'
import { AppError, isAppError } from '../../../core/errors/app-error'
import type { PlanningChapterDetailJob, PlanningPackageProposal } from '../../../../contracts/index'
import type { PlanningGenerationPreview } from '../../../../contracts/planning/types'
import type { ChapterDetailProgress, ChapterDetailBatchSink } from './chapter-detail-service'
import type { PlanningChapterDetailVolumeProposal } from '../../../../contracts/index'

type PreviewOperation = { id: string; workItemId: string }
type Runner = {
  generate: (proposalId: string, volume: number, signal?: AbortSignal, progress?: ChapterDetailProgress, operation?: PreviewOperation, sink?: ChapterDetailBatchSink, mode?: 'continue' | 'overwrite') => Promise<PlanningPackageProposal>
  storeChapterDetail?: (proposalId: string, detail: PlanningChapterDetailVolumeProposal) => Promise<PlanningPackageProposal>
  preview?: (operationId: string, workItemId: string) => PlanningGenerationPreview | null
  discardPreview?: (operationId: string) => void
  /** 最近一批模型原文；失败时写进任务快照，供作者核对模型实际返回。 */
  lastRawReply?: string
  /** 复核未通过原因；任务完成时带出，写入正式章纲时作为“待复核”首行。 */
  lastReviewFailure?: string
}
type Active = { state: PlanningChapterDetailJob; controller: AbortController; mode: 'continue' | 'overwrite' }

export class ChapterDetailJobService {
  private jobs = new Map<string, Active>()
  constructor(private runner: Runner, private workItemId: () => Promise<string>, private now = () => new Date(), private id = () => randomUUID()) {}
  async start(proposalId: string, volume: number, mode: 'continue' | 'overwrite' = 'continue') {
    const owner = await this.workItemId()
    if ([...this.jobs.values()].some((item) => item.state.workItemId === owner && item.state.status === 'running')) throw new AppError('CONFLICT', '当前书稿已有详细章纲任务。', { recoverable: true })
    const state: PlanningChapterDetailJob = { id: this.id(), workItemId: owner, proposalId, volume, status: 'running', stage: 'chapterDetail', progress: { completed: 0, total: 1, message: `正在准备第 ${volume} 卷详细章纲` }, startedAt: this.now().toISOString() }
    const job = { state, controller: new AbortController(), mode }; this.jobs.set(state.id, job); void this.run(job); return structuredClone(state)
  }
  status(id: string) {
    const job = this.require(id)
    const preview = this.runner.preview?.(job.state.id, job.state.workItemId)
    return structuredClone(preview ? { ...job.state, preview } : job.state)
  }
  cancel(id: string) {
    const job = this.require(id)
    if (job.state.status === 'running') {
      job.controller.abort()
      this.runner.discardPreview?.(job.state.id)
      job.state = { ...job.state, status: 'cancelled', completedAt: this.now().toISOString(), progress: { ...job.state.progress, message: '已停止生成，未保存不完整结果' } }
    }
    return structuredClone(job.state)
  }
  cancelAll() { for (const job of this.jobs.values()) if (job.state.status === 'running') this.cancel(job.state.id) }
  clear() { this.cancelAll(); this.jobs.clear() }
  private async run(job: Active) {
    try {
      const proposal = await this.runner.generate(job.state.proposalId, job.state.volume, job.controller.signal, (completed, total, message) => { if (job.state.status === 'running') job.state = { ...job.state, progress: { completed, total, message } } }, { id: job.state.id, workItemId: job.state.workItemId },
        this.runner.storeChapterDetail
          ? async (detail) => { await this.runner.storeChapterDetail!(job.state.proposalId, detail) }
          : undefined,
        job.mode)
      if (job.state.status === 'running') job.state = { ...job.state, status: 'completed', completedAt: this.now().toISOString(), proposal, ...(this.runner.lastReviewFailure?.trim() ? { reviewNote: this.runner.lastReviewFailure.trim().slice(0, 1_000) } : {}), progress: { ...job.state.progress, completed: job.state.progress.total, message: `第 ${job.state.volume} 卷详细章纲候选已完成` } }
    } catch (error) {
      const rawReply = this.runner.lastRawReply?.trim()
      if (job.state.status === 'running') job.state = { ...job.state, status: 'failed', ...(error instanceof StructuredResponseFailure ? { rawResult: JSON.stringify({ original: error.originalContent, last: error.lastContent }) } : rawReply ? { rawResult: rawReply.slice(0, 200_000) } : {}), completedAt: this.now().toISOString(), error: { code: 'GENERATION_FAILED', message: chapterDetailFailureMessage(error), stage: 'chapterDetail' }, progress: { ...job.state.progress, message: '详细章纲未完成' } }
    } finally { this.runner.discardPreview?.(job.state.id) }
  }
  private require(id: string) { const job = this.jobs.get(id); if (!job) throw new AppError('NOT_FOUND', '详细章纲任务不存在或已经过期。', { recoverable: true }); return job }
}

/**
 * 失败原因只展示应用自己写的文案：模型层已经把 HTTP 状态、超时、型号与参数问题
 * 转成可读的 AppError，这里再覆盖成“请检查模型连接”会把真实原因和模型故障混为一谈。
 * 其他运行时异常仍不外泄，只说明未完成，避免带出凭据、请求头或本地路径。
 */
function chapterDetailFailureMessage(error: unknown): string {
  if (error instanceof StructuredResponseFailure || isAppError(error)) {
    const message = error.message.trim()
    if (message) return message.slice(0, 1_000)
  }
  return '详细章纲未完成，已保留已生成的章节；请重试或缩小本次生成范围。'
}
