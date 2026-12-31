import type { ChapterOutlinePlanningStatus, ChapterOutlineDocument, ChapterOutlineEntry } from './types'

export type ChronicleChapterPlan = {
  chapter: ChapterOutlineEntry
  position?: number
  outline: ChapterOutlineDocument
  status: ChapterOutlinePlanningStatus
  volumeTitle?: string
}

export type ChronicleChapterPlanProjection = {
  plans: ChronicleChapterPlan[]
  checkedAt: string
}
