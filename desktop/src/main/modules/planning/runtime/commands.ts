import { resolve } from 'node:path'
import { decodeUpstreamReviewArgs } from '../../../../contracts/planning/upstream-review-contracts'
import { decodeOutlineAutosaveStageArgs } from '../../../../contracts/planning/ipc'
import { decodeOutlineHistoryKeyArgs, decodeOutlineHistoryRestoreArgs } from '../../../../contracts/planning/ipc'
import { decodeVolumeGenerationArgs } from '../../../../contracts/planning/ipc'
import { estimatePlanningTokens, planningFixedBlock, planningInputBudget } from '../domain/planning-context'
import { decodeAutosaveCheckpointIdArgs } from '../../../../contracts/manuscript/ipc'
import type { IpcRegistrar } from '../../../platform/ipc/validated-ipc'
import { AppError } from '../../../core/errors/app-error'
import { ChapterDetailJobService } from '../application/chapter-detail-job-service'
import { DocumentService } from '../../manuscript/application/document-service'
import { ProjectService } from '../../library/application/project-service'
import { OutlinePlanningService } from '../application/outline-planning-service'
import { WorkspaceService } from '../../library/application/workspace-service'
import { PlanningJobService } from '../application/planning-job-service'
import { PlanningPackageService } from '../application/planning-package-service'
import { IdeaGenerationService } from '../application/idea-generation-service'
import { OutlineExpansionTaskService } from '../application/outline-expansion-task-service'
import { OutlineExpansionAdoptionService } from '../application/outline-expansion-adoption-service'
import { VolumeGenerationJobService } from '../application/volume-generation-job-service'
import { SqliteManuscriptService } from '../../manuscript/application/sqlite-manuscript-service'
import type { ChapterLedgerRevisionRunner } from '../application/chapter-ledger-revision-runner'
import type { ChapterOutlineConfirmation } from '../application/chapter-outline-confirmation'
import { chapterLedgerRevisionQueueView } from '../application/chapter-ledger-revision-queue'
import {
  decodeIdeaSaveArgs,
  decodeIdeaDeleteArgs,
  decodeIdeaGenerationArgs,
  decodeOutlineExpansionArgs,
  decodePlanningOutlineKeyArgs,
  decodeWritingAgentRetryArgs,
  decodeChapterIdArgs,
  decodeOutlineVolumeNumberArgs,
  decodeChapterOutlineUpdateArgs,
  decodeChapterMirrorRecoveryTokenArgs,
  decodeJobIdArgs,
  decodeNoArgs,
  decodeOptionalChapterIdArgs,
  decodePlanningPackageArgs,
  decodePlanningCharacterSeedAdoptionArgs,
  decodePlanningWorldSeedAdoptionArgs,
  decodePlanningPowerSystemAdoptionArgs,
  decodePlanningCheatSystemAdoptionArgs,
  decodePlanningProposalIdArgs,
  decodePlanningChapterDetailArgs,
  decodePlanningChapterDetailAdoptionArgs,
  decodePlanningChapterDetailAdoptionPreviewArgs,
  decodePlanningTotalAdoptionArgs,
  decodePlanningVolumeOutlineAdoptionArgs,
  decodePlanningVolumeOutlinePreviewArgs,
  decodePlanningVolumeStructureArgs,
  decodeOutlineUpdateArgs,
  decodeOutlineVolumeCreateArgs,
  decodePlannedChapterUpdateArgs,
  decodePlannedChapterStartArgs,
  decodeOutlineVolumeRenameArgs,
  decodeOutlineEventPlacementArgs,
  decodeOutlineEventChapterPlacementArgs,
  decodeOutlineChapterPlacementArgs,
  decodeOutlineVolumeArgs,
  decodeResearchEventIdArgs
} from '../../../../contracts/ipc'
import { registerValidatedIpc } from '../../../platform/ipc/validated-ipc'

import { ChapterStoryContractService } from '../application/chapter-story-contract-service'

interface Dependencies {
  chapterStoryContracts: ChapterStoryContractService
  documents: DocumentService
  outlinePlanning: OutlinePlanningService
  planningJobs: PlanningJobService
  projects: ProjectService
  planningPackages: PlanningPackageService
  chapterDetailJobs: ChapterDetailJobService
  sqliteManuscripts: SqliteManuscriptService
  ideaGenerations: IdeaGenerationService
  outlineExpansions: OutlineExpansionTaskService
  workspace: WorkspaceService
  volumeGeneration: VolumeGenerationJobService
  outlineExpansionAdoptions: OutlineExpansionAdoptionService
  ledgerRevisions: ChapterLedgerRevisionRunner
  /** 章纲确认即记账的唯一入口（界面与项目级自动化共用）。 */
  outlineConfirmations: ChapterOutlineConfirmation<Awaited<ReturnType<OutlinePlanningService['confirmChapterOutline']>>>
}

export function registerPlanningIpc(ipcMain: IpcRegistrar, dependencies: Dependencies): void {
  const {
    documents,
    outlinePlanning,
    planningJobs,
    projects,
    planningPackages,
    chapterDetailJobs,
    sqliteManuscripts,
    ideaGenerations,
    outlineExpansions,
    workspace,
    volumeGeneration,
    outlineExpansionAdoptions,
    ledgerRevisions,
    outlineConfirmations
  } = dependencies
  /**
   * 章纲定额变更后的待处理清单。章节序号与标题在这里补齐，
   * 冲突段落原文与模型原文在投影里被丢弃（见 chapterLedgerRevisionQueueView）。
   */
  const ledgerRevisionQueue = async () => chapterLedgerRevisionQueueView({
    records: await sqliteManuscripts.chapterLedgerRevisions(await projects.currentPath(), { status: 'pending' }),
    chapters: (await documents.chapters()).map((chapter) => ({
      id: chapter.id,
      position: chapter.position,
      title: chapter.title
    })),
    running: ledgerRevisions.running,
    lastFailure: ledgerRevisions.lastFailure(),
    checkedAt: new Date().toISOString()
  })
  registerValidatedIpc(ipcMain, 'outlines:autosave-stage', decodeOutlineAutosaveStageArgs, input => documents.stageOutlineAutosave(input))
  registerValidatedIpc(ipcMain, 'outlines:autosave-finalize', decodeAutosaveCheckpointIdArgs, id => documents.finalizeOutlineAutosave(id))
  registerValidatedIpc(ipcMain, 'outlines:autosave-recoveries', decodeNoArgs, () => documents.outlineAutosaveRecoveries())
  registerValidatedIpc(ipcMain, 'outlines:autosave-discard', decodeAutosaveCheckpointIdArgs, id => documents.discardOutlineAutosaveRecovery(id))
  registerValidatedIpc(ipcMain, 'outlines:history', decodeOutlineHistoryKeyArgs, key => documents.outlineHistory(key))
  registerValidatedIpc(ipcMain, 'outlines:restore-history', decodeOutlineHistoryRestoreArgs, (key, id, expected) => documents.restoreOutlineHistory(key, id, expected))
  // The job owner is the book root captured when the job started (`ProjectSummary.id` is
  // the canonical book path). Compare paths — not a raw string — against the same source
  // `planning:start` used, and never reload the whole manuscript summary on every poll.
  const ownedJob = async <T extends { workItemId: string }, R>(read: () => T, action: (job: T) => R): Promise<R> => {
    const owner = await projects.currentPath()
    const job = read()
    if (!sameBookPath(job.workItemId, owner)) {
      throw new AppError('NOT_FOUND', '任务不属于当前作品。', { recoverable: true, details: { jobBook: job.workItemId, currentBook: owner } })
    }
    return action(job)
  }
  registerValidatedIpc(ipcMain, 'planning:generate-chapter-story', decodeChapterIdArgs, chapterId => projects.runInCurrentBook(() => dependencies.chapterStoryContracts.generate(chapterId)))
  registerValidatedIpc(ipcMain, 'planning:prepare-chapter-story-contract', decodeChapterIdArgs, chapterId => projects.runInCurrentBook(() => dependencies.chapterStoryContracts.prepare(chapterId)))
  registerValidatedIpc(ipcMain, 'planning:adopt-chapter-story-contract', decodeJobIdArgs, token => dependencies.chapterStoryContracts.adopt(token))
  registerValidatedIpc(ipcMain, 'outlines:decide-upstream-review', decodeUpstreamReviewArgs, input => outlinePlanning.decideUpstreamReview(input))
  registerValidatedIpc(ipcMain, 'outlines:list', decodeNoArgs, () => documents.outlines())
  registerValidatedIpc(ipcMain, 'outlines:get', decodeOutlineVolumeArgs, (volume) => documents.outline(volume))
  registerValidatedIpc(ipcMain, 'outlines:update', decodeOutlineUpdateArgs, (volume, content) =>
    outlinePlanning.updateOutline(volume, content)
  )
  registerValidatedIpc(ipcMain, 'outlines:tree', decodeNoArgs, () => documents.outlineTree())
  registerValidatedIpc(ipcMain, 'outlines:planning-status', decodeOptionalChapterIdArgs, (chapterId) =>
    outlinePlanning.status(chapterId)
  )
  registerValidatedIpc(ipcMain, 'outlines:chronicle-chapter-plans', decodeNoArgs, () =>
    outlinePlanning.chronicleChapterPlans()
  )
  registerValidatedIpc(ipcMain, 'outlines:acknowledge-review', decodeOutlineVolumeArgs, (volume) =>
    outlinePlanning.acknowledgeOutlineReview(volume)
  )
  registerValidatedIpc(ipcMain, 'outlines:confirm-planning', decodeOutlineVolumeArgs, (volume) =>
    outlinePlanning.confirmPlanningOutline(volume)
  )
  registerValidatedIpc(ipcMain, 'outlines:assign-event', decodeResearchEventIdArgs, (eventId) =>
    outlinePlanning.assignEvent(eventId)
  )
  registerValidatedIpc(ipcMain, 'outlines:unassign-event', decodeResearchEventIdArgs, (eventId) =>
    outlinePlanning.unassignEvent(eventId)
  )
  registerValidatedIpc(ipcMain, 'outlines:create-volume', decodeOutlineVolumeCreateArgs, (title) =>
    outlinePlanning.createVolume(title)
  )
  registerValidatedIpc(ipcMain, 'outlines:get-planned-chapter', decodeChapterIdArgs, (id) =>
    documents.getPlannedChapter(id)
  )
  registerValidatedIpc(ipcMain, 'outlines:update-planned-chapter', decodePlannedChapterUpdateArgs, (input) =>
    documents.updatePlannedChapter(input)
  )
  registerValidatedIpc(ipcMain, 'outlines:start-planned-chapter', decodePlannedChapterStartArgs, (input) =>
    outlinePlanning.startPlannedChapter(input)
  )
  registerValidatedIpc(ipcMain, 'outlines:rename-volume', decodeOutlineVolumeRenameArgs, (volume, title) =>
    outlinePlanning.renameVolume(volume, title)
  )
  registerValidatedIpc(ipcMain, 'outlines:delete-volume', decodeOutlineVolumeNumberArgs, (volume) =>
    outlinePlanning.deleteVolume(volume)
  )
  registerValidatedIpc(ipcMain, 'outlines:restore-volume', decodeOutlineVolumeNumberArgs, (volume) =>
    outlinePlanning.restoreVolume(volume)
  )
  registerValidatedIpc(ipcMain, 'outlines:delete-planned-chapter', decodeChapterIdArgs, (chapterId) =>
    outlinePlanning.deletePlannedChapter(chapterId)
  )
  registerValidatedIpc(ipcMain, 'outlines:restore-planned-chapter', decodeChapterIdArgs, (chapterId) =>
    outlinePlanning.restorePlannedChapter(chapterId)
  )
  registerValidatedIpc(ipcMain, 'outlines:place-event', decodeOutlineEventPlacementArgs, (eventId, volume) =>
    outlinePlanning.placeEvent(eventId, volume)
  )
  registerValidatedIpc(
    ipcMain,
    'outlines:place-event-in-chapter',
    decodeOutlineEventChapterPlacementArgs,
    (eventId, chapterId) => outlinePlanning.placeEventInChapter(eventId, chapterId)
  )
  registerValidatedIpc(ipcMain, 'outlines:place-chapter', decodeOutlineChapterPlacementArgs, (chapterId, volume) =>
    outlinePlanning.placeChapter(chapterId, volume)
  )
  registerValidatedIpc(ipcMain, 'outlines:review-chapter', decodeChapterIdArgs, (chapterId) =>
    outlinePlanning.reviewChapterOutline(chapterId)
  )
  // 章纲确认即记账：确认章纲 → 记住重算前的定额 → 覆盖账目并重算余额 → 调度受影响正文修订。
  // 项目级自动化调用同一个入口，两边的余额与后续重算结果因此必然一致。
  registerValidatedIpc(ipcMain, 'outlines:confirm-chapter', decodeChapterIdArgs, (chapterId) =>
    outlineConfirmations.confirm(chapterId)
  )
  // 待处理清单（只读）：作者能看到哪一章、为什么、影响哪些定额，且不含正文片段。
  registerValidatedIpc(ipcMain, 'outlines:ledger-revision-queue', decodeNoArgs, () =>
    projects.runInCurrentBook(ledgerRevisionQueue)
  )
  // 重试入口：跑同一条正式服务；失败既留失败记录，也作为可读错误返回给作者。
  registerValidatedIpc(ipcMain, 'outlines:retry-ledger-revisions', decodeNoArgs, () =>
    projects.runInCurrentBook(async () => {
      await ledgerRevisions.retry()
      return ledgerRevisionQueue()
    })
  )
  registerValidatedIpc(ipcMain, 'chapter-outlines:list', decodeNoArgs, () => documents.chapterOutlines())
  registerValidatedIpc(ipcMain, 'chapter-outlines:preview-external-mirror', decodeChapterIdArgs, (id) =>
    documents.previewExternalOutlineMirror(id)
  )
  registerValidatedIpc(
    ipcMain,
    'chapter-outlines:adopt-external-mirror',
    decodeChapterMirrorRecoveryTokenArgs,
    (token) => documents.adoptExternalOutlineMirror(token)
  )
  registerValidatedIpc(ipcMain, 'chapter-outlines:get', decodeChapterIdArgs, (chapterId) =>
    documents.chapterOutline(chapterId)
  )
  registerValidatedIpc(ipcMain, 'chapter-outlines:update', decodeChapterOutlineUpdateArgs, (chapterId, content) =>
    outlinePlanning.updateChapterOutline(chapterId, content)
  )
  registerValidatedIpc(ipcMain, 'planning:start', decodeNoArgs, () =>
    projects.runBookTask('自动谋篇', async () => planningJobs.start((await projects.currentSummary()).id), id => planningJobs.status(id))
  )
  registerValidatedIpc(ipcMain, 'planning:start-volume-plan', decodeNoArgs, () =>
    projects.runBookTask('生成卷名候选', async () => planningJobs.start((await projects.currentSummary()).id, 'volumePlan'), id => planningJobs.status(id))
  )
  registerValidatedIpc(ipcMain, 'planning:job', decodeJobIdArgs, (jobId) => ownedJob(() => planningJobs.status(jobId), job => job))
  registerValidatedIpc(ipcMain, 'planning:cancel', decodeJobIdArgs, (jobId) => ownedJob(() => planningJobs.status(jobId), () => planningJobs.cancel(jobId)))
  registerValidatedIpc(ipcMain, 'planning:draft', decodeNoArgs, () => planningPackages.get())
  registerValidatedIpc(ipcMain, 'planning:save-draft', decodePlanningPackageArgs, (proposal) =>
    planningPackages.save(proposal)
  )
  registerValidatedIpc(ipcMain, 'planning:discard-draft', decodeNoArgs, () => planningPackages.discard())
  registerValidatedIpc(ipcMain, 'planning:recover-damaged-draft', decodeNoArgs, () =>
    planningPackages.recoverDamagedDraft()
  )
  registerValidatedIpc(ipcMain, 'planning:material-index', decodeNoArgs, () => workspace.planningMaterialIndex())
  registerValidatedIpc(ipcMain, 'planning:context-estimate', decodeNoArgs, async () => {
    const [profile, foundation, powerSystem, cheatSystem, realms, systemTemplate, bundle, budget] = await Promise.all([
      workspace.bookProfile(), workspace.foundation(true), workspace.powerSystem(true),
      workspace.cheatSystem(true), workspace.realms(true), workspace.systemTemplate(true),
      workspace.planningContextBundle(), workspace.contextBudgetPreferences()
    ])
    const fixedBlock = planningFixedBlock({
      profile,
      settings: { foundation, powerSystem, cheatSystem, realms, systemTemplate },
      include: ['worldView', 'characters', 'realms', 'powerSystem', 'cheatSystem', 'systemTemplate']
    })
    // 必带上下文（已保存总纲/正式设定/事件约束）不计入“可挑选素材”的预算占用，只报总额。
    const mandatoryTokens = estimatePlanningTokens(bundle.fixed)
    const budgetTokens = planningInputBudget(budget)
    const fixedTokens = estimatePlanningTokens(fixedBlock) + mandatoryTokens
    const materialTokens = estimatePlanningTokens(bundle.materials)
    return { budgetTokens, fixedTokens, materialTokens, exceeds: fixedTokens + materialTokens > budgetTokens }
  })
  registerValidatedIpc(ipcMain, 'planning:preview-total-adoption', decodePlanningProposalIdArgs, (proposalId) =>
    planningPackages.previewTotalAdoption(proposalId)
  )
  registerValidatedIpc(ipcMain, 'planning:adopt-total', decodePlanningTotalAdoptionArgs, (input) =>
    planningPackages.adoptTotal(input)
  )
  registerValidatedIpc(ipcMain, 'planning:preview-volume-structure', decodePlanningProposalIdArgs, (proposalId) =>
    planningPackages.previewVolumeStructure(proposalId)
  )
  registerValidatedIpc(ipcMain, 'planning:initialize-volume-structure', decodePlanningVolumeStructureArgs, (input) =>
    planningPackages.initializeVolumeStructure(input)
  )
  registerValidatedIpc(
    ipcMain,
    'planning:preview-volume-outline-adoption',
    decodePlanningVolumeOutlinePreviewArgs,
    (proposalId, order) => planningPackages.previewVolumeOutlineAdoption(proposalId, order)
  )
  registerValidatedIpc(ipcMain, 'planning:adopt-volume-outline', decodePlanningVolumeOutlineAdoptionArgs, (input) =>
    planningPackages.adoptVolumeOutline(input)
  )
  registerValidatedIpc(
    ipcMain,
    'planning:preview-chapter-detail-adoption',
    decodePlanningChapterDetailAdoptionPreviewArgs,
    (proposalId, chapterId) => planningPackages.previewChapterDetailAdoption(proposalId, chapterId)
  )
  registerValidatedIpc(ipcMain, 'planning:adopt-chapter-detail', decodePlanningChapterDetailAdoptionArgs, (input) =>
    planningPackages.adoptChapterDetail(input)
  )
  registerValidatedIpc(
    ipcMain,
    'planning:preview-character-seed-adoption',
    decodePlanningProposalIdArgs,
    (proposalId) => planningPackages.previewCharacterSeedAdoption(proposalId)
  )
  registerValidatedIpc(ipcMain, 'planning:adopt-character-seeds', decodePlanningCharacterSeedAdoptionArgs, (input) =>
    planningPackages.adoptCharacterSeeds(input)
  )
  registerValidatedIpc(ipcMain, 'planning:preview-world-seed-adoption', decodePlanningProposalIdArgs, (proposalId) =>
    planningPackages.previewWorldSeedAdoption(proposalId)
  )
  registerValidatedIpc(ipcMain, 'planning:adopt-world-seed', decodePlanningWorldSeedAdoptionArgs, (input) =>
    planningPackages.adoptWorldSeed(input)
  )
  registerValidatedIpc(ipcMain, 'planning:preview-power-system-adoption', decodePlanningProposalIdArgs, (proposalId) =>
    planningPackages.previewPowerSystemAdoption(proposalId)
  )
  registerValidatedIpc(ipcMain, 'planning:adopt-power-system', decodePlanningPowerSystemAdoptionArgs, (input) =>
    planningPackages.adoptPowerSystem(input)
  )
  registerValidatedIpc(ipcMain, 'planning:preview-cheat-system-adoption', decodePlanningProposalIdArgs, (proposalId) =>
    planningPackages.previewCheatSystemAdoption(proposalId)
  )
  registerValidatedIpc(ipcMain, 'planning:adopt-cheat-system', decodePlanningCheatSystemAdoptionArgs, (input) =>
    planningPackages.adoptCheatSystem(input)
  )
  registerValidatedIpc(ipcMain, 'planning:chapter-detail-statuses', decodePlanningProposalIdArgs, (proposalId) =>
    planningPackages.chapterDetailStatuses(proposalId)
  )
  registerValidatedIpc(
    ipcMain,
    'planning:start-chapter-detail',
    decodePlanningChapterDetailArgs,
    (proposalId, volume, mode) => projects.runBookTask('详细章纲', () => chapterDetailJobs.start(proposalId, volume, mode), id => chapterDetailJobs.status(id))
  )
  registerValidatedIpc(ipcMain, 'planning:chapter-detail-job', decodeJobIdArgs, (jobId) =>
    ownedJob(() => chapterDetailJobs.status(jobId), job => job)
  )
  registerValidatedIpc(ipcMain, 'planning:cancel-chapter-detail', decodeJobIdArgs, (jobId) =>
    ownedJob(() => chapterDetailJobs.status(jobId), () => chapterDetailJobs.cancel(jobId))
  )
  registerValidatedIpc(ipcMain, 'workspace:list-ideas', decodeNoArgs, async () =>
    sqliteManuscripts.ideas(await projects.currentPath())
  )
  registerValidatedIpc(ipcMain, 'workspace:save-idea', decodeIdeaSaveArgs, async (input) =>
    sqliteManuscripts.saveIdea(await projects.currentPath(), input)
  )
  registerValidatedIpc(ipcMain, 'workspace:delete-idea', decodeIdeaDeleteArgs, async (ideaId) => {
    await sqliteManuscripts.deleteIdea(await projects.currentPath(), ideaId)
    return { deleted: true }
  })
  registerValidatedIpc(ipcMain, 'workspace:start-idea-generation', decodeIdeaGenerationArgs, (input) =>
    projects.runBookTask('灵感生成', () => ideaGenerations.start(input), id => ideaGenerations.status(id))
  )
  registerValidatedIpc(ipcMain, 'workspace:retry-idea-generation', decodeWritingAgentRetryArgs, (id, operationId) =>
    projects.runBookTask('灵感生成', () => ideaGenerations.retry(id, operationId), taskId => ideaGenerations.status(taskId))
  )
  registerValidatedIpc(ipcMain, 'workspace:start-outline-expansion', decodeOutlineExpansionArgs, (input) =>
    projects.runBookTask('章纲扩展', () => outlineExpansions.start(input), id => outlineExpansions.status(id))
  )
  registerValidatedIpc(ipcMain, 'workspace:retry-outline-expansion', decodeWritingAgentRetryArgs, (id, operationId) =>
    projects.runBookTask('章纲扩展', () => outlineExpansions.retry(id, operationId), taskId => outlineExpansions.status(taskId))
  )
  registerValidatedIpc(ipcMain, 'workspace:get-planning-outline', decodePlanningOutlineKeyArgs, (key) =>
    workspace.planningOutline(key)
  )
  registerValidatedIpc(ipcMain, 'workspace:list-outline-expansions', decodeNoArgs, () => outlineExpansions.recent())
  registerValidatedIpc(ipcMain, 'workspace:cancel-outline-expansion', decodeJobIdArgs, (id) =>
    outlineExpansions.cancel(id)
  )
  registerValidatedIpc(ipcMain, 'workspace:preview-outline-expansion-adoption', decodeJobIdArgs, (id) =>
    outlineExpansionAdoptions.preview(id)
  )
  registerValidatedIpc(ipcMain, 'workspace:adopt-outline-expansion', decodeJobIdArgs, (token) =>
    outlineExpansionAdoptions.adopt(token)
  )
  registerValidatedIpc(ipcMain, 'planning:start-volume-generation', decodeVolumeGenerationArgs, (proposalId, orders, mode, materialIds) => volumeGeneration.start(proposalId, orders, mode, materialIds))
  registerValidatedIpc(ipcMain, 'planning:volume-generation-job', decodeJobIdArgs, id => volumeGeneration.status(id))
  registerValidatedIpc(ipcMain, 'planning:cancel-volume-generation', decodeJobIdArgs, id => volumeGeneration.cancel(id))
  registerValidatedIpc(ipcMain, 'workspace:list-idea-generations', decodeNoArgs, () => ideaGenerations.recent())
  registerValidatedIpc(ipcMain, 'workspace:idea-generation', decodeJobIdArgs, (id) => ideaGenerations.status(id))
  registerValidatedIpc(ipcMain, 'workspace:cancel-idea-generation', decodeJobIdArgs, (id) => ideaGenerations.cancel(id))
}

/** Book identity is the canonical book root path; Windows paths are compared case-insensitively. */
function sameBookPath(left: string, right: string): boolean {
  const identity = (value: string) => (process.platform === 'win32' ? resolve(value).toLocaleLowerCase('en-US') : resolve(value))
  return identity(left) === identity(right)
}
