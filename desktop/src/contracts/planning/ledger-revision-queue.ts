import { boundedBoolean, boundedInteger, boundedNumber, boundedString, enumValue, exactRecord, invalid, requiredString } from '../core/validation'

/**
 * 章纲定额变更后的自动修订待处理清单（PRD R9 / AC9）。
 *
 * 只读投影：作者要看到「哪一章、为什么、影响什么状态」，并能触发重试。
 * 正文冲突段落原文与模型原文都不在这里——穿过 IPC 的只有物品名、
 * 定额与正文的变化量和可读原因。
 */
export const chapterLedgerRevisionConflictCodes = [
  'ledger.PLAN_DELETED',
  'ledger.DELTA_MISMATCH',
  'ledger.PLAN_UNFULFILLED'
] as const

export type ChapterLedgerRevisionConflictCode = typeof chapterLedgerRevisionConflictCodes[number]

export type ChapterLedgerRevisionConflictSummary = {
  code: ChapterLedgerRevisionConflictCode
  /** 0 起的段落序号，只用来告诉作者「第几段」，不携带段落原文。 */
  paragraphIndex: number
  resourceEntityId: string
  resourceName: string
  /** 重新确认后的章纲定额；0 表示本章已没有这条定额。 */
  planDelta: number
  /** 正文里明确写出的变化量；null 表示只提到物品、没写方向与数量。 */
  bodyDelta: number | null
  reason: string
}

export type ChapterLedgerRevisionPendingItem = {
  revisionId: string
  chapterId: number
  /** 作者看到的章节序号与标题；标题缺失时为空串，界面回退到序号。 */
  chapterPosition: number
  chapterTitle: string
  /** 待处理原因：模型不可用 / 修订后仍有冲突 / 修订没有写入正文。 */
  reason: string
  planFingerprint: string
  createdAt: string
  updatedAt: string
  conflicts: ChapterLedgerRevisionConflictSummary[]
}

/**
 * 后台修订或手动重试的失败记录（数据库 / 调度故障）。
 * 这类故障不再被静默吞掉：记下来给作者看，确认章纲本身仍然成功。
 */
export type ChapterLedgerRevisionRunFailure = {
  operation: 'confirm' | 'retry'
  chapterId: number | null
  code: string
  message: string
  at: string
}

export type ChapterLedgerRevisionQueueView = {
  version: 1
  pending: ChapterLedgerRevisionPendingItem[]
  /** 后台修订或重试正在进行；界面据此禁用按钮而不是重复触发。 */
  running: boolean
  lastFailure: ChapterLedgerRevisionRunFailure | null
  checkedAt: string
}

const conflictCodes = chapterLedgerRevisionConflictCodes

/**
 * 严格解码：未知字段直接判为非法，冲突里的正文段落（`paragraph`）
 * 一旦混进来就会在边界处被拒绝，而不是悄悄送给渲染进程。
 */
export function decodeChapterLedgerRevisionQueueView(value: unknown, path = 'chapterLedgerRevisionQueue'): ChapterLedgerRevisionQueueView {
  const view = exactRecord(value, path, ['version', 'pending', 'running', 'lastFailure', 'checkedAt'])
  if (view.version !== 1) invalid(`${path}.version`, '必须是 1')
  if (!Array.isArray(view.pending) || view.pending.length > 200) invalid(`${path}.pending`, '必须是最多 200 项的列表')
  return {
    version: 1,
    pending: view.pending.map((item, index) => decodePendingItem(item, `${path}.pending[${index}]`)),
    running: boundedBoolean(view.running, `${path}.running`),
    lastFailure: view.lastFailure === null ? null : decodeRunFailure(view.lastFailure, `${path}.lastFailure`),
    checkedAt: timestamp(view.checkedAt, `${path}.checkedAt`)
  }
}

function decodePendingItem(value: unknown, path: string): ChapterLedgerRevisionPendingItem {
  const item = exactRecord(value, path, [
    'revisionId', 'chapterId', 'chapterPosition', 'chapterTitle', 'reason',
    'planFingerprint', 'createdAt', 'updatedAt', 'conflicts'
  ])
  if (!Array.isArray(item.conflicts) || item.conflicts.length > 200) invalid(`${path}.conflicts`, '必须是最多 200 项的列表')
  return {
    revisionId: requiredString(item.revisionId, `${path}.revisionId`, 512),
    chapterId: boundedInteger(item.chapterId, `${path}.chapterId`, 1, Number.MAX_SAFE_INTEGER),
    chapterPosition: boundedInteger(item.chapterPosition, `${path}.chapterPosition`, 1, Number.MAX_SAFE_INTEGER),
    chapterTitle: boundedString(item.chapterTitle, `${path}.chapterTitle`, 200),
    reason: boundedString(item.reason, `${path}.reason`, 4_000),
    planFingerprint: requiredString(item.planFingerprint, `${path}.planFingerprint`, 128),
    createdAt: timestamp(item.createdAt, `${path}.createdAt`),
    updatedAt: timestamp(item.updatedAt, `${path}.updatedAt`),
    conflicts: item.conflicts.map((conflict, index) => decodeConflict(conflict, `${path}.conflicts[${index}]`))
  }
}

function decodeConflict(value: unknown, path: string): ChapterLedgerRevisionConflictSummary {
  const conflict = exactRecord(value, path, [
    'code', 'paragraphIndex', 'resourceEntityId', 'resourceName', 'planDelta', 'bodyDelta', 'reason'
  ])
  return {
    code: enumValue(conflict.code, `${path}.code`, conflictCodes),
    paragraphIndex: boundedInteger(conflict.paragraphIndex, `${path}.paragraphIndex`, 0, 1_000_000),
    resourceEntityId: requiredString(conflict.resourceEntityId, `${path}.resourceEntityId`, 512),
    resourceName: requiredString(conflict.resourceName, `${path}.resourceName`, 200),
    planDelta: boundedNumber(conflict.planDelta, `${path}.planDelta`, -1_000_000_000, 1_000_000_000),
    bodyDelta: conflict.bodyDelta === null ? null : boundedNumber(conflict.bodyDelta, `${path}.bodyDelta`, -1_000_000_000, 1_000_000_000),
    reason: boundedString(conflict.reason, `${path}.reason`, 4_000)
  }
}

function decodeRunFailure(value: unknown, path: string): ChapterLedgerRevisionRunFailure {
  const failure = exactRecord(value, path, ['operation', 'chapterId', 'code', 'message', 'at'])
  return {
    operation: enumValue(failure.operation, `${path}.operation`, ['confirm', 'retry'] as const),
    chapterId: failure.chapterId === null ? null : boundedInteger(failure.chapterId, `${path}.chapterId`, 1, Number.MAX_SAFE_INTEGER),
    code: requiredString(failure.code, `${path}.code`, 100),
    message: boundedString(failure.message, `${path}.message`, 4_000),
    at: timestamp(failure.at, `${path}.at`)
  }
}

function timestamp(value: unknown, path: string): string {
  const text = boundedString(value, path, 100)
  if (!Number.isFinite(Date.parse(text))) invalid(path, '必须是时间')
  return text
}
