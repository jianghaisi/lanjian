import { StructuredResponseFailure } from '../../assistant/application/structured-response-repair'
import { randomUUID } from 'node:crypto'
import { AppError } from '../../../core/errors/app-error'
import type { PlanningJob, PlanningPackageProposal, PlanningStage } from '../../../../contracts/index'
import type { PlanningGenerationPreview } from '../../../../contracts/planning/types'
import type { PlanningProgress } from './planning-draft-service'

type PreviewOperation = { id: string; workItemId: string }
export type PlanningRunner = {
  generate: (workItemId: string, signal?: AbortSignal, onProgress?: PlanningProgress, mode?: 'full' | 'volumePlan', operation?: PreviewOperation) => Promise<PlanningPackageProposal>
  preview?: (operationId: string, workItemId: string) => PlanningGenerationPreview | null
  discardPreview?: (operationId: string) => void
}

type ActiveJob = { state: PlanningJob; controller: AbortController; mode: 'full' | 'volumePlan' }
const PLANNING_JOB_TIMEOUT_MS = 8 * 60_000

export class PlanningJobService {
  private readonly jobs = new Map<string, ActiveJob>()

  constructor(
    private readonly runner: PlanningRunner,
    private readonly now = () => new Date(),
    private readonly id: () => string = () => randomUUID(),
    private readonly timeoutMs = PLANNING_JOB_TIMEOUT_MS
  ) {}

  start(workItemId: string, mode: 'full' | 'volumePlan' = 'full'): PlanningJob {
    if (!workItemId.trim()) throw new AppError('VALIDATION_ERROR', '书稿工作项无效。', { recoverable: true })
    if ([...this.jobs.values()].some((job) => job.state.workItemId === workItemId && job.state.status === 'running')) {
      throw new AppError('CONFLICT', '当前书稿已有自动谋篇任务，请先停止或等待完成。', { recoverable: true })
    }
    this.prune()
    const controller = new AbortController()
    const state: PlanningJob = {
      id: this.id(),
      workItemId,
      status: 'running',
      stage: mode === 'volumePlan' ? 'volumePlan' : 'totalOutline',
      progress: { completed: 0, total: 5, message: mode === 'volumePlan' ? '正在读取总纲、作品定义、素材与正式设定' : '正在准备总纲生成依据' },
      startedAt: this.now().toISOString()
    }
    const job = { state, controller, mode }
    this.jobs.set(state.id, job)
    void this.run(job)
    return snapshot(state)
  }

  status(jobId: string): PlanningJob {
    const job = this.require(jobId)
    return snapshot(job.state, this.runner.preview?.(job.state.id, job.state.workItemId))
  }

  cancel(jobId: string): PlanningJob {
    const job = this.require(jobId)
    if (job.state.status !== 'running') return snapshot(job.state)
    job.controller.abort()
    this.runner.discardPreview?.(job.state.id)
    job.state = { ...job.state, status: 'cancelled', completedAt: this.now().toISOString(), progress: { ...job.state.progress, message: '已停止自动谋篇' } }
    return snapshot(job.state)
  }

  cancelAll(): void {
    for (const job of this.jobs.values()) if (job.state.status === 'running') this.cancel(job.state.id)
  }

  clear(): void {
    this.cancelAll()
    this.jobs.clear()
  }

  private async run(job: ActiveJob): Promise<void> {
    let failedStage: PlanningStage = job.mode === 'volumePlan' ? 'volumePlan' : 'totalOutline'
    const timeout = setTimeout(() => {
      if (job.state.status !== 'running') return
      job.state = {
        ...job.state,
        status: 'failed',
        completedAt: this.now().toISOString(),
        error: { code: 'PLANNING_TIMEOUT', message: '谋篇任务超过 8 分钟仍未完成，已停止等待；正式设定与大纲没有改变。请检查 Magpie 调用记录后再重试。', stage: job.state.stage },
        progress: { ...job.state.progress, message: '任务超时，已停止' }
      }
      job.controller.abort(new AppError('FEATURE_UNAVAILABLE', '谋篇任务超过整体时限，已停止等待。', { recoverable: true }))
    }, this.timeoutMs)
    // 超时计时器只是兜底：测试或退出流程不应因为它而挂着事件循环。
    timeout.unref?.()
    try {
      const proposal = await this.runner.generate(job.state.workItemId, job.controller.signal, (stage, completed, message) => {
        if (job.state.status !== 'running' || job.controller.signal.aborted) return
        failedStage = stage
        job.state = { ...job.state, stage, progress: { completed, total: job.state.progress.total, message } }
      }, job.mode, { id: job.state.id, workItemId: job.state.workItemId })
      // The deadline owns the terminal state once it fires; a late model reply must
      // never overwrite the reported failure or save a proposal after the stop.
      if (job.controller.signal.aborted) return
      if (job.state.status !== 'running' || job.controller.signal.aborted) return
      job.state = {
        ...job.state,
        status: 'completed',
        stage: job.mode === 'volumePlan' ? 'volumePlan' : 'totalOutline',
        progress: { completed: job.state.progress.total, total: job.state.progress.total, message: job.mode === 'volumePlan' ? '卷名候选已经完成' : '总纲已经完成' },
        completedAt: this.now().toISOString(),
        ...(job.mode === 'volumePlan' && proposal.volumes.length
          ? { rawResult: JSON.stringify({ volumes: proposal.volumes.map(({ order, title, summary }) => ({ order, title, summary })) }, null, 2) } : {}),
        proposal
      }
    } catch (error) {
      if (job.state.status !== 'running' || job.controller.signal.aborted) return
      job.state = {
        ...job.state,
        status: 'failed',
        ...(error instanceof StructuredResponseFailure ? { rawResult: JSON.stringify({ original: error.originalContent, last: error.lastContent, recovery: error.lastContent }) } : {}),
        completedAt: this.now().toISOString(),
        error: { code: 'GENERATION_FAILED', message: error instanceof StructuredResponseFailure ? error.message : job.mode === 'volumePlan' && error instanceof AppError && error.message.trim() ? `卷名候选未完成：${error.message}` : `${job.mode === 'volumePlan' ? '卷名候选' : '总纲'}未完成，请检查作品资料与模型连接后重试。${error instanceof AppError && error.message.trim() ? `（${error.message}）` : ''}`, stage: failedStage },
        progress: { ...job.state.progress, message: job.mode === 'volumePlan' ? '卷名候选未完成' : '总纲未完成' }
      }
    } finally {
      this.runner.discardPreview?.(job.state.id)
      clearTimeout(timeout)
    }
  }

  private require(jobId: string): ActiveJob {
    const job = this.jobs.get(jobId)
    if (!job) throw new AppError('NOT_FOUND', '自动谋篇任务不存在或已经过期。', { recoverable: true })
    return job
  }

  private prune(): void {
    const terminal = [...this.jobs.values()].filter((job) => job.state.status !== 'running')
    for (const job of terminal.slice(0, Math.max(0, terminal.length - 49))) this.jobs.delete(job.state.id)
  }
}

function snapshot(state: PlanningJob, preview?: PlanningGenerationPreview | null): PlanningJob {
  return structuredClone(preview ? { ...state, preview } : state)
}
