/**
 * 渲染层统一的 AI 任务状态模型。
 *
 * 各领域后端任务（谋篇、详细章纲、设定起草、采风、写作代理……）各有自己的状态枚举，
 * 界面层只认这里的 6 个状态；文案、百分比和进度条数值也只在这里计算，
 * 页面和弹窗不要再各自写三元表达式翻译状态。
 */
export type AiTaskStatus = 'idle' | 'running' | 'paused' | 'completed' | 'failed' | 'cancelled'

export type AiTaskProgressSnapshot = { completed: number; total: number; message?: string }

/** 弹窗与进度组件消费的最小视图。 */
export type AiTaskView = {
  status: AiTaskStatus
  /** 当前阶段文案；为空时按状态给默认文案。 */
  detail: string
  /** 0–100；null 表示进度未知（显示不确定进度条）。 */
  percent: number | null
  error: string
}

const STATUS_ALIASES: Record<string, AiTaskStatus> = {
  idle: 'idle',
  queued: 'running',
  starting: 'running',
  resuming: 'running',
  preparing: 'running',
  running: 'running',
  streaming: 'running',
  cancelling: 'running',
  paused: 'paused',
  'paused-limit': 'paused',
  completed: 'completed',
  complete: 'completed',
  succeeded: 'completed',
  failed: 'failed',
  interrupted: 'failed',
  'usage-unconfirmed': 'failed',
  cancelled: 'cancelled'
}

/** 把任意领域任务状态归一成界面状态；未知值按 idle 处理，不臆造进度。 */
export function normalizeAiTaskStatus(raw: string | null | undefined): AiTaskStatus {
  return (raw && STATUS_ALIASES[raw]) || 'idle'
}

export function isAiTaskActive(status: AiTaskStatus): boolean {
  return status === 'running' || status === 'paused'
}


const DEFAULT_DETAIL: Record<AiTaskStatus, string> = {
  idle: '',
  running: '正在生成…',
  paused: '已暂停',
  completed: '已完成',
  failed: '未完成',
  cancelled: '未完成'
}

export function aiTaskDetailLabel(view: Pick<AiTaskView, 'status' | 'detail'>): string {
  return view.detail || DEFAULT_DETAIL[view.status]
}

export function aiTaskPercentLabel(view: Pick<AiTaskView, 'status' | 'percent'>): string {
  if (view.status === 'completed') return '100%'
  if (view.status === 'failed' || view.status === 'cancelled') return '未完成'
  return view.percent == null ? '进行中' : `${Math.round(view.percent)}%`
}

/** 进度条数值；null 表示应显示不确定进度条。 */
export function aiTaskProgressValue(view: Pick<AiTaskView, 'status' | 'percent'>): number | null {
  if (view.status === 'completed') return 100
  if (view.status === 'failed' || view.status === 'cancelled') return 0
  if (view.status === 'running' && view.percent == null) return null
  return Math.max(0, Math.min(100, view.percent ?? 0))
}

export function progressPercent(progress: AiTaskProgressSnapshot | null | undefined): number | null {
  return progress && progress.total > 0 ? progress.completed / progress.total * 100 : null
}

type ProgressJobLike = {
  status?: string | null
  progress?: AiTaskProgressSnapshot | null
  error?: { message?: string } | string | null
  errorMessage?: string | null
}

/**
 * 适配所有“status + progress{completed,total,message} + error”形状的后端任务：
 * PlanningJob、PlanningChapterDetailJob、BookTaskSummary、TaskCenterItem 等。
 */
export function aiTaskViewFromJob(job: ProgressJobLike | null | undefined, options: { detail?: (job: ProgressJobLike) => string } = {}): AiTaskView {
  if (!job) return { status: 'idle', detail: '', percent: null, error: '' }
  const error = typeof job.error === 'string' ? job.error : job.error?.message || job.errorMessage || ''
  return {
    status: normalizeAiTaskStatus(job.status),
    detail: options.detail ? options.detail(job) : job.progress?.message || '',
    percent: progressPercent(job.progress),
    error
  }
}
