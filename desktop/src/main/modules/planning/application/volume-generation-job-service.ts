import { randomUUID } from 'node:crypto'
import { AppError } from '../../../core/errors/app-error'
import type { PlanningVolumeProposal, VolumeGenerationJob } from '../../../../contracts/planning/types'
import type { PlanningDraftService } from './planning-draft-service'
import type { PlanningPackageService } from './planning-package-service'

type Job = VolumeGenerationJob
/** skip：只填空白卷；overwrite：直接替换；rewrite：把现有正文作为改写依据。 */
export type VolumeOutlineMode = 'skip' | 'overwrite' | 'rewrite'
type Active = { job: Job; abort: AbortController; mode: VolumeOutlineMode; materialIds: string[] | null }
/**
 * 卷纲正文的固定格式：简要说明必有，卷纲正文可以为空。
 * 用统一标签渲染，读取时也能据此把两段拆开。
 */
export const volumeOutlineLabels = { summary: '简要说明', outline: '卷纲正文' } as const

export function renderVolumeOutline(volume: Pick<PlanningVolumeProposal, 'summary' | 'storyContent'>): string {
  return [
    `${volumeOutlineLabels.summary}：${volume.summary.trim()}`,
    '',
    `${volumeOutlineLabels.outline}：`,
    volume.storyContent?.trim() || ''
  ].join('\n').trimEnd() + '\n'
}

/** 解析卷纲正文；缺少“简要说明：”视为格式不合规。 */
export function parseVolumeOutline(content: string): { summary: string; outline: string } | null {
  const summaryMatch = content.match(/简要说明：([\s\S]*?)(?:\n\s*卷纲正文：|$)/)
  if (!summaryMatch) return null
  const outlineMatch = content.match(/卷纲正文：([\s\S]*)$/)
  return {
    summary: summaryMatch[1].trim(),
    outline: (outlineMatch?.[1] || '').trim()
  }
}
/** 卷纲正文是否已有作者内容：只要“卷纲正文：”后面有实际文字，就视为需要作者确认才能覆盖。 */
export function hasVolumeOutline(content: string): boolean {
  const text = content.trim()
  if (!text) return false
  const parsed = parseVolumeOutline(text)
  return parsed ? parsed.outline.length > 0 : true
}

const initialVolumeText = (volume: PlanningVolumeProposal) => renderVolumeOutline({ summary: volume.summary, storyContent: undefined })

/** Sequential and cancellable. Existing volume text is preserved unless a single-volume regeneration is explicit. */
export class VolumeGenerationJobService {
  private jobs = new Map<string, Active>()
  constructor(private readonly packages: PlanningPackageService, private readonly drafts: PlanningDraftService,
    private readonly currentPath: () => Promise<string>, private readonly outline: (order: number) => Promise<{ content: string }>,
    private readonly plannedVolumes: () => Promise<number>, private readonly writeOutline?: (order: number, content: string) => Promise<unknown>) {}

  async start(proposalId: string, orders: number[], mode: VolumeOutlineMode, materialIds: string[] | null = null): Promise<Job> {
    const root = await this.currentPath()
    const proposal = await this.packages.get()
    const count = await this.plannedVolumes()
    if (!proposal || proposal.id !== proposalId || proposal.workItemId !== root || !Number.isInteger(count) || count < 1 || count > 100 || proposal.volumes.length !== count ||
      !orders.length || orders.length > 100 || new Set(orders).size !== orders.length ||
      orders.some(order => !Number.isInteger(order) || order < 1 || order > count || !proposal.volumes.some(item => item.order === order)))
      throw new AppError('VALIDATION_ERROR', '分卷候选、作品或计划卷数已变化。', { recoverable: true })
    if ([...this.jobs.values()].some(({ job }) => job.workItemId === root && job.status === 'running'))
      throw new AppError('CONFLICT', '已有分卷任务运行中。', { recoverable: true })
    const skipped: number[] = [], ready: number[] = []
    // 能否生成只看卷纲正文：正文为空即可生成，与卷名是否已采用为正式分卷无关。
    // skip 模式保留已有正文并跳过；overwrite / rewrite 由作者明确选择，允许写入。
    for (const order of orders) {
      if (mode === 'skip') {
        const current = await this.outline(order)
        if (hasVolumeOutline(current.content)) { skipped.push(order); continue }
      }
      ready.push(order)
    }
    if (!ready.length) throw new AppError('CONFLICT', '所选卷都已有卷纲正文；请改为覆盖或依据现有卷纲改写。', { recoverable: true })
    const job: Job = { id: randomUUID(), workItemId: root, proposalId, status: 'running', orders: ready, completed: [], skipped, current: null }
    const active: Active = { job, abort: new AbortController(), mode, materialIds }
    this.jobs.set(job.id, active)
    void this.run(active)
    return structuredClone(job)
  }
  /** 任务状态里附带当前卷的只读预览；结束时不再暴露，避免残留旧的增量。 */
  async status(id: string): Promise<Job> {
    const active = await this.require(id)
    const job = structuredClone(active.job)
    if (job.status === 'running' && this.drafts.preview) job.preview = this.drafts.preview(job.id, job.workItemId)
    return job
  }
  async cancel(id: string): Promise<Job> {
    const active = await this.require(id)
    active.abort.abort()
    if (active.job.status === 'running') active.job.status = 'cancelled'
    return structuredClone(active.job)
  }
  cancelAll(): void { for (const { job, abort } of this.jobs.values()) { abort.abort(); if (job.status === 'running') job.status = 'cancelled' } }
  private async require(id: string): Promise<Active> {
    const active = this.jobs.get(id)
    if (!active || active.job.workItemId !== await this.currentPath()) throw new AppError('NOT_FOUND', '分卷任务不属于当前作品。', { recoverable: true })
    return active
  }
  private async run(active: Active): Promise<void> {
    const { job, abort } = active
    try {
      for (const order of job.orders) {
        if (abort.signal.aborted || await this.currentPath() !== job.workItemId) { job.status = 'cancelled'; return }
        job.current = order
        const proposal = await this.packages.get()
        const source = proposal?.id === job.proposalId && proposal.volumes.find(item => item.order === order)
        if (!source || !proposal) throw new AppError('CONFLICT', '候选已变化。', { recoverable: true })
        // 运行前再查一次：skip 模式仍跳过已有正文；overwrite/rewrite 只在排版期间被改动时才放弃。
        const current = await this.outline(order)
        if (active.mode === 'skip' && hasVolumeOutline(current.content)) { job.skipped.push(order); continue }
        const outline = parseVolumeOutline(current.content)
        const generated: PlanningVolumeProposal = await this.drafts.generateVolume(proposal, order, abort.signal, active.materialIds,
          active.mode === 'rewrite' ? (outline?.outline || '') : null,
          { id: job.id, workItemId: job.workItemId })
        if (abort.signal.aborted || await this.currentPath() !== job.workItemId) { job.status = 'cancelled'; return }
        if ((await this.outline(order)).content !== current.content) { job.skipped.push(order); continue }
        await this.packages.storeGeneratedVolume(job.proposalId, order, source, generated, proposal.totalOutline)
        await (this.writeOutline
          ? this.writeOutline(order, renderVolumeOutline({
              summary: generated.summary,
              storyContent: generated.storyContent
            }))
          : this.packages.writeGeneratedVolumeOutline(job.proposalId, order, generated))
        job.completed.push(order)
      }
      job.current = null
      job.status = 'completed'
    } catch (error) {
      if (abort.signal.aborted) { job.status = 'cancelled'; return }
      job.status = 'failed'
      job.error = error instanceof Error ? error.message : '分卷生成失败'
    } finally {
      // 任务结束时丢弃内存预览：未完成的输出不进入可能被读到的状态。
      this.drafts.discardPreview?.(job.id)
    }
  }
}
