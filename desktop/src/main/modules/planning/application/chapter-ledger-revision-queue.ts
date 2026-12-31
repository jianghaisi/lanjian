import type { WorkspaceChapterLedgerRevisionRecord } from '../../../core/ports/workspace-database'
import type {
  ChapterLedgerRevisionQueueView,
  ChapterLedgerRevisionRunFailure
} from '../../../../contracts/planning/ledger-revision-queue'

export type LedgerRevisionQueueChapter = { id: number; position: number; title: string }

/**
 * 待处理清单的 IPC 投影（PRD R9 / AC9）。
 *
 * 这是敏感信息的唯一边界：`chapter_ledger_revisions.conflicts_json` 里带着
 * 冲突段落的正文原文，模型原文留在 AI 候选里，两者都不穿过 IPC。
 * 这里逐字段挑出「哪个物品、章纲要求多少、正文写了多少、为什么」。
 */
export function chapterLedgerRevisionQueueView(input: {
  records: WorkspaceChapterLedgerRevisionRecord[]
  chapters: LedgerRevisionQueueChapter[]
  running: boolean
  lastFailure: ChapterLedgerRevisionRunFailure | null
  checkedAt: string
}): ChapterLedgerRevisionQueueView {
  const byId = new Map(input.chapters.map((chapter) => [chapter.id, chapter]))
  return {
    version: 1,
    pending: input.records
      .filter((record) => record.status === 'pending')
      .map((record) => {
        const chapter = byId.get(record.legacyChapterId)
        return {
          revisionId: record.id,
          chapterId: record.legacyChapterId,
          // 章节被删掉时仍要显示这条待处理项，序号回退到章节 ID 而不是编一个顺序。
          chapterPosition: chapter?.position ?? record.legacyChapterId,
          chapterTitle: chapter?.title ?? '',
          reason: record.reason,
          planFingerprint: record.planFingerprint,
          createdAt: record.createdAt,
          updatedAt: record.updatedAt,
          conflicts: record.conflicts.map((conflict) => ({
            code: conflict.code,
            paragraphIndex: conflict.paragraphIndex,
            resourceEntityId: conflict.resourceEntityId,
            resourceName: conflict.resourceName,
            planDelta: conflict.planDelta,
            bodyDelta: conflict.bodyDelta,
            reason: conflict.reason
          }))
        }
      }),
    running: input.running,
    lastFailure: input.lastFailure,
    checkedAt: input.checkedAt
  }
}
