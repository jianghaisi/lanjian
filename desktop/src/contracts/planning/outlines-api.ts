import type { ChronicleChapterPlanProjection } from './chapter-plan'
import type {
  ChapterOutlineReview,
  OutlineDocument,
  OutlineList,
  OutlinePlanningStatus,
  OutlineUpdateResult,
  OutlineVolume,
  PlannedChapterOutline,
  PlannedChapterOutlineUpdate,
  PlannedChapterStartInput,
  PlannedChapterStartResult,
  VolumeOutline
} from './types'

import type { ChapterLedgerRevisionQueueView } from './ledger-revision-queue'
export type OutlineAutosaveCheckpoint = {
  id: string; legacyKey: string; baseVersionId: string; title: string; content: string
  status: 'staged' | 'finalized' | 'conflict' | 'discarded'; mergeWindowMs: number
  windowEndsAt: string; conflictCurrentVersionId: string | null; finalizedVersionId: string | null; operationCount: number
}
export type OutlineAutosaveStageInput = {
  legacyKey: string; baseVersionId: string; clientOperationId: string; title: string; content: string; mergeWindowMs?: number
}
export type OutlineHistoryEntry = {
  id: string; versionNo: number; title: string; content: string
  createdAt: string; reason: 'manual' | 'autosave' | 'ai' | 'restore' | 'legacy_import'; isCurrent: boolean
}
export type DesktopOutlinesApi = {
  list: () => Promise<OutlineList>
  getPlannedChapter: (chapterId: number) => Promise<PlannedChapterOutline>
  updatePlannedChapter: (input: PlannedChapterOutlineUpdate) => Promise<PlannedChapterOutline>
  startPlannedChapter: (input: PlannedChapterStartInput) => Promise<PlannedChapterStartResult>
  get: (volume: OutlineVolume) => Promise<OutlineDocument>
  update: (volume: OutlineVolume, content: string) => Promise<OutlineUpdateResult>
  stageAutosave: (input: OutlineAutosaveStageInput) => Promise<{ checkpoint: OutlineAutosaveCheckpoint; merged: boolean; idempotent: boolean }>
  autosaveRecoveries: () => Promise<OutlineAutosaveCheckpoint[]>
  finalizeAutosave: (checkpointId: string) => Promise<{ checkpoint: OutlineAutosaveCheckpoint; outline: { legacyKey: string; title: string; content: string; currentVersionId: string } | null; insertedVersion: boolean }>
  discardAutosaveRecovery: (checkpointId: string) => Promise<OutlineAutosaveCheckpoint>
  history: (legacyKey: string) => Promise<OutlineHistoryEntry[]>
  restoreHistory: (legacyKey: string, versionId: string, expectedCurrentVersionId: string) => Promise<{ legacyKey: string; title: string; content: string; revision: string; currentVersionId: string }>
  tree: () => Promise<{ volumes: VolumeOutline[] }>
  planningStatus: (chapterId?: number) => Promise<OutlinePlanningStatus>
  chronicleChapterPlans: () => Promise<ChronicleChapterPlanProjection>
  assignEvent: (eventId: string) => Promise<OutlinePlanningStatus>
  unassignEvent: (eventId: string) => Promise<OutlinePlanningStatus>
  createVolume: (title: string) => Promise<OutlinePlanningStatus>
  renameVolume: (volume: number, title: string) => Promise<OutlinePlanningStatus>
  deleteVolume: (volume: number) => Promise<OutlinePlanningStatus>
  restoreVolume: (volume: number) => Promise<OutlinePlanningStatus>
  deletePlannedChapter: (chapterId: number) => Promise<OutlinePlanningStatus>
  restorePlannedChapter: (chapterId: number) => Promise<OutlinePlanningStatus>
  placeEvent: (eventId: string, volume: number | null) => Promise<OutlinePlanningStatus>
  placeEventInChapter: (eventId: string, chapterId: number) => Promise<OutlinePlanningStatus>
  placeChapter: (chapterId: number, volume: number | null) => Promise<OutlinePlanningStatus>
  decideUpstreamReview: (input: import('./upstream-review-contracts').UpstreamReviewInput) => Promise<OutlinePlanningStatus>
  reviewChapter: (chapterId: number) => Promise<ChapterOutlineReview>
  confirmChapter: (chapterId: number) => Promise<OutlinePlanningStatus>
  acknowledgeReview: (volume: OutlineVolume) => Promise<OutlinePlanningStatus>
  confirmPlanning: (volume: OutlineVolume) => Promise<OutlinePlanningStatus>
  /** 章纲定额变更后的待处理清单（只读，不含正文片段）。 */
  ledgerRevisionQueue: () => Promise<ChapterLedgerRevisionQueueView>
  /** 重试待处理项：跑同一条正式服务，失败会作为可读错误返回。 */
  retryLedgerRevisions: () => Promise<ChapterLedgerRevisionQueueView>
}
