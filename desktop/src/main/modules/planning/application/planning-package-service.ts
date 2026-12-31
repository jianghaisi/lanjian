import { mkdir, readFile, rename, unlink } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import type { ChapterStoryConstraints } from '../../../../contracts/planning/chapter-story-contract'
import { join, relative } from 'node:path'
import { AppError } from '../../../core/errors/app-error'
import { renderPlanningChapterDetail, chapterDetailFingerprint, withReviewMark } from '../domain/planning-chapter-detail'
import { renderVolumeOutline } from './volume-generation-job-service'
import { projectDirectory } from '../../../platform/storage/project-path'
import type { BookProfile, CharacterStateView, CheatSystemData, FoundationData, OutlineDocument, OutlinePlanningStatus, OutlineUpdateResult, PlanningChapterDetailAdoptionPreview, PlanningChapterDetailAdoptionResult, PlanningChapterDetailStatus, PlanningChapterDetailVolumeProposal, PlanningCharacterSeed, PlanningCharacterSeedPreview, PlanningCharacterSeedResult, PlanningCheatSystemPreview, PlanningCheatSystemResult, PlanningDraftRecoveryResult, PlanningPackageProposal, PlanningPowerSystemPreview, PlanningPowerSystemResult, PlanningTotalAdoptionPreview, PlanningTotalAdoptionResult, PlanningVolumeOutlinePreview, PlanningVolumeOutlineResult, PlanningVolumeProposal, PlanningVolumeStructurePreview, PlanningVolumeStructureResult, PlanningWorldSeedPreview, PlanningWorldSeedResult, PowerSystemData, ProjectSummary, RealmLevel } from '../../../../contracts/index'
import { decodePlanningPackageArgs } from '../../../../contracts/ipc'
import { writeJson } from '../../../platform/storage/json-store'

type CurrentProject = {
  currentPath: () => Promise<string>
  currentSummary: () => Promise<ProjectSummary>
}

type StoredPlanningDraft = { version: 1; proposal: PlanningPackageProposal; updatedAt: string }
type OutlinePlanningPort = {
  status: (chapterId?: number) => Promise<OutlinePlanningStatus>
  updateOutline: (volume: 'total' | number, content: string) => Promise<OutlineUpdateResult>
  initializeVolumeStructure: (input: Array<{ order: number; title: string }>) => Promise<OutlinePlanningStatus>
  updateChapterOutline?: (chapterId: number, content: string, plannedVolume?: number, constraints?: ChapterStoryConstraints) => Promise<{ chapterId: number; content: string }>
}
type OutlineDocumentPort = {
  outline: (volume: 'total' | number) => Promise<OutlineDocument>
  chapterOutlines: () => Promise<Array<{ chapterId: number; content: string }>>
  chapterOutline?: (chapterId: number) => Promise<{ chapterId: number; content: string }>
}
type CharacterStatePort = {
  previewPlanningSeeds: (proposalId: string, seeds: PlanningCharacterSeed[]) => Promise<PlanningCharacterSeedPreview>
  adoptPlanningSeeds: (input: { proposalId: string; seeds: PlanningCharacterSeed[]; candidateFingerprint: string; currentFingerprint: string }) => Promise<{ state: CharacterStateView; anchorFingerprint: string }>
}
type FoundationPort = {
  bookProfile?: () => Promise<BookProfile>
  foundationSnapshot: () => Promise<{ data: FoundationData; fingerprint: string }>
  adoptPlanningWorldView: (input: { worldView: string; currentFingerprint: string }) => Promise<{ data: FoundationData; fingerprint: string }>
  powerSystemSnapshot: () => Promise<{ data: PowerSystemData; fingerprint: string }>
  adoptPlanningPowerSystem: (input: { overview: string; currentFingerprint: string }) => Promise<{ data: PowerSystemData; fingerprint: string }>
  cheatSystemSnapshot: () => Promise<{ data: CheatSystemData; fingerprint: string }>
  adoptPlanningCheatSystem: (input: { overview: string; currentFingerprint: string }) => Promise<{ data: CheatSystemData; fingerprint: string }>
  realms: () => Promise<{ levels: RealmLevel[] }>
  systemTemplate: () => Promise<{ template: string }>
}

export class PlanningPackageService {
  private mutation: Promise<void> = Promise.resolve()

  constructor(
    private readonly projects: CurrentProject,
    private readonly planning?: OutlinePlanningPort,
    private readonly documents?: OutlineDocumentPort,
    private readonly now = () => new Date(),
    private readonly characters?: CharacterStatePort,
    private readonly foundation?: FoundationPort
  ) {}

  get(): Promise<PlanningPackageProposal | null> {
    return this.serialize(async () => {
      return this.readStored()
    })
  }

  save(input: PlanningPackageProposal): Promise<PlanningPackageProposal> {
    return this.serialize(async () => {
      const [proposal] = decodePlanningPackageArgs([input])
      await this.assertOwner(proposal)
      const existing = await this.readStored()
      if (existing && existing.id !== proposal.id) throw new AppError('CONFLICT', '本书已有谋篇候选，请先核对或明确放弃旧候选，不能自动覆盖。', { recoverable: true })
      if (existing?.id === proposal.id && existing.volumes.some(item => item.outlinePending && !proposal.volumes.find(volume => volume.order === item.order)?.outlinePending))
        throw new AppError('CONFLICT', '待生成状态只能在逐卷生成候选后解除。', { recoverable: true })
      const claimedAdoption = proposal.adoption?.totalOutline
      const storedAdoption = existing?.id === proposal.id ? existing.adoption?.totalOutline : undefined
      if (claimedAdoption && (JSON.stringify(claimedAdoption) !== JSON.stringify(storedAdoption) || claimedAdoption.fingerprint !== fingerprint(renderPlanningTotalOutline(proposal)))) {
        throw new AppError('CONFLICT', '总纲采用状态只能由正式采用事务更新，已阻止候选伪造状态。', { recoverable: true })
      }
      const claimedStructure = proposal.adoption?.volumeStructure
      const storedStructure = existing?.id === proposal.id ? existing.adoption?.volumeStructure : undefined
      if (claimedStructure && (JSON.stringify(claimedStructure) !== JSON.stringify(storedStructure) || claimedStructure.fingerprint !== fingerprint(renderPlanningVolumeStructure(proposal)))) {
        throw new AppError('CONFLICT', '篇卷目录采用状态只能由正式初始化事务更新，已阻止候选伪造状态。', { recoverable: true })
      }
      const claimedVolumeOutlines = proposal.adoption?.volumeOutlines || []
      const storedVolumeOutlines = existing?.id === proposal.id ? existing.adoption?.volumeOutlines || [] : []
      for (const claimed of claimedVolumeOutlines) {
        const stored = storedVolumeOutlines.find((item) => item.order === claimed.order)
        const volume = proposal.volumes.find((item) => item.order === claimed.order)
        if (!stored || !volume || JSON.stringify(claimed) !== JSON.stringify(stored) || claimed.fingerprint !== fingerprint(renderPlanningVolumeOutline(volume)) || !claimedAdoption || !claimedStructure) {
          throw new AppError('CONFLICT', '卷纲采用状态只能由正式逐卷采用事务更新，已阻止候选伪造状态。', { recoverable: true })
        }
      }
      const claimedChapterOutlines = proposal.adoption?.chapterOutlines || []
      const storedChapterOutlines = existing?.id === proposal.id ? existing.adoption?.chapterOutlines || [] : []
      for (const claimed of claimedChapterOutlines) {
        const stored = storedChapterOutlines.find((item) => item.chapter === claimed.chapter)
        const detail = proposal.chapterDetails?.flatMap((item) => item.chapters).find((item) => item.chapter === claimed.chapter)
        const volume = detail && proposal.volumes.find((item) => item.order === detail.volume)
        if (!stored || !detail || !volume || JSON.stringify(claimed) !== JSON.stringify(stored)
          || claimed.candidateFingerprint !== chapterDetailFingerprint(detail)
          || claimed.totalFingerprint !== fingerprint(renderPlanningTotalOutline(proposal))
          || claimed.volumeFingerprint !== fingerprint(renderPlanningVolumeOutline(volume))) {
          throw new AppError('CONFLICT', '章纲采用状态只能由正式逐章采用事务更新，已阻止候选伪造状态。', { recoverable: true })
        }
      }
      const claimedCharacterSeeds = proposal.adoption?.characterSeeds
      const storedCharacterSeeds = existing?.id === proposal.id ? existing.adoption?.characterSeeds : undefined
      if (claimedCharacterSeeds && (JSON.stringify(claimedCharacterSeeds) !== JSON.stringify(storedCharacterSeeds) || claimedCharacterSeeds.fingerprint !== fingerprint(renderPlanningCharacterSeeds(proposal)))) {
        throw new AppError('CONFLICT', '人物种子采用状态只能由正式人物锚点事务更新，已阻止候选伪造状态。', { recoverable: true })
      }
      const claimedWorldSeed = proposal.adoption?.worldSeed
      const storedWorldSeed = existing?.id === proposal.id ? existing.adoption?.worldSeed : undefined
      if (claimedWorldSeed && (JSON.stringify(claimedWorldSeed) !== JSON.stringify(storedWorldSeed) || claimedWorldSeed.fingerprint !== fingerprint(renderPlanningWorldSeed(proposal)))) {
        throw new AppError('CONFLICT', '世界种子采用状态只能由正式世界观事务更新，已阻止候选伪造状态。', { recoverable: true })
      }
      const claimedPowerSystem = proposal.adoption?.powerSystem
      const storedPowerSystem = existing?.id === proposal.id ? existing.adoption?.powerSystem : undefined
      if (claimedPowerSystem && (JSON.stringify(claimedPowerSystem) !== JSON.stringify(storedPowerSystem) || claimedPowerSystem.fingerprint !== fingerprint(renderPlanningPowerSystem(proposal)))) {
        throw new AppError('CONFLICT', '力量体系采用状态只能由正式采用事务更新，已阻止候选伪造状态。', { recoverable: true })
      }
      const claimedCheatSystem = proposal.adoption?.cheatSystem
      const storedCheatSystem = existing?.id === proposal.id ? existing.adoption?.cheatSystem : undefined
      if (claimedCheatSystem && (JSON.stringify(claimedCheatSystem) !== JSON.stringify(storedCheatSystem) || claimedCheatSystem.fingerprint !== fingerprint(renderPlanningCheatSystem(proposal)))) {
        throw new AppError('CONFLICT', '金手指或特殊优势采用状态只能由正式采用事务更新，已阻止候选伪造状态。', { recoverable: true })
      }
      const stored: StoredPlanningDraft = { version: 1, proposal, updatedAt: this.now().toISOString() }
      await writeJson(await this.path(), stored)
      return structuredClone(proposal)
    })
  }

  mergeVolumePlan(input: PlanningPackageProposal): Promise<PlanningPackageProposal> {
    return this.serialize(async () => {
      const existing = await this.readStored()
      if (!this.planning || !this.documents) throw new AppError('FEATURE_UNAVAILABLE', '正式卷目录服务暂不可用。', { recoverable: true })
      await this.assertOwner(input)
      if (existing && existing.workItemId !== input.workItemId) throw new AppError('CONFLICT', '规划候选不属于当前作品。', { recoverable: true })
      const currentTotal = (await this.documents.outline('total')).content.trim()
      if (!currentTotal || currentTotal !== input.totalOutline.content.trim()) throw new AppError('CONFLICT', '生成期间总纲已变化；没有写入卷名，请重新生成。', { recoverable: true })
      const currentStatus = await this.planning.status()
      const preview = volumeStructurePreview(input, currentStatus, fingerprint(currentTotal))
      if (preview.conflicts.length) throw new AppError('CONFLICT', preview.conflicts[0], { recoverable: true })

      // Volume names and their short directions become the visible volume outlines immediately.
      const currentByOrder = new Map(currentStatus.volumes.map(item => [item.volume, item]))
      await this.planning.initializeVolumeStructure(input.volumes.map(({ order, title }) => ({ order, title })))
      for (const volume of input.volumes) {
        if (!currentByOrder.get(volume.order)?.outlineExists) {
          await this.planning.updateOutline(volume.order, renderVolumeOutline({ summary: volume.summary, storyContent: undefined }))
        }
      }
      const base = existing || input
      const { volumeStructure: _volumeStructure, volumeOutlines: _volumeOutlines, chapterOutlines: _chapterOutlines, ...adoption } = base.adoption || {}
      const merged: PlanningPackageProposal = {
        ...base,
        volumes: input.volumes,
        basedOn: { ...base.basedOn, inputFingerprint: input.basedOn.inputFingerprint, totalOutlineFingerprint: fingerprint(currentTotal) },
        adoption: adoption && Object.keys(adoption).length ? adoption : undefined
      }
      await this.writeStored(merged)
      return structuredClone(merged)
    })
  }

  discard(): Promise<{ success: true }> {
    return this.serialize(async () => {
      await unlink(await this.path()).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== 'ENOENT') throw error
      })
      return { success: true as const }
    })
  }

  recoverDamagedDraft(): Promise<PlanningDraftRecoveryResult> {
    return this.serialize(async () => {
      const root = await this.projects.currentPath()
      let failure: unknown
      try {
        const current = await this.readStored()
        if (!current) throw new AppError('NOT_FOUND', '当前作品没有需要恢复的自动谋篇候选。', { recoverable: true })
      } catch (error) {
        failure = error
      }
      if (!failure) throw new AppError('CONFLICT', '当前自动谋篇候选可以正常读取，不需要恢复。', { recoverable: true })
      if (!(failure instanceof AppError) || !['INVALID_PROJECT_STATE', 'CONFLICT'].includes(failure.code)) throw failure
      const confirmedRoot = await this.projects.currentPath()
      if (confirmedRoot !== root) throw new AppError('CONFLICT', '作品已经切换，未移动任何候选文件。', { recoverable: true })
      const source = await projectDirectory(root, join(root, '.webnovel', 'planning', 'automatic-planning-draft.json'))
      const recoveryRoot = await projectDirectory(root, join(root, '.webnovel', 'planning', 'recovery'))
      await mkdir(recoveryRoot, { recursive: true })
      const stamp = this.now().toISOString().replace(/[:.]/g, '-')
      const target = await projectDirectory(root, join(recoveryRoot, `${stamp}-automatic-planning-draft.json`))
      await rename(source, target)
      return { success: true, recoveryRelativePath: relative(root, target).replaceAll('\\', '/') }
    })
  }

  chapterDetailStatuses(proposalId: string): Promise<PlanningChapterDetailStatus[]> {
    return this.serialize(async () => {
      const proposal = await this.requiredProposal(proposalId)
      return Promise.all(proposal.volumes.map(async (volume) => {
        const detail = proposal.chapterDetails?.find((item) => item.volume === volume.order)
        if (!detail) return { volume: volume.order, exists: false, stale: false, chapterCount: 0 }
        const stale = !(await this.detailSourcesCurrent(proposal, volume, detail))
        return { volume: volume.order, exists: true, stale, chapterCount: detail.chapters.length, ...(stale ? { reason: '总纲或卷纲已变化，请重新生成本卷详细章纲。' } : {}) }
      }))
    })
  }

  storeChapterDetail(proposalId: string, detail: PlanningChapterDetailVolumeProposal): Promise<PlanningPackageProposal> {
    return this.serialize(async () => {
      const proposal = await this.requiredProposal(proposalId)
      const volume = proposal.volumes.find((item) => item.order === detail.volume)
      if (!volume || !(await this.detailSourcesCurrent(proposal, volume, detail))) {
        throw new AppError('CONFLICT', '本卷已保存章纲与当前作品定义或卷序不一致（例如每卷章数已修改、章序错位或超出本卷范围），本次没有保存。请核对作品定义的每卷章数后重新生成。', { recoverable: true })
      }
      const regeneratedChapters = new Set(detail.chapters.map((item) => item.chapter))
      const next = {
        ...proposal,
        chapterDetails: [...(proposal.chapterDetails || []).filter((item) => item.volume !== detail.volume), detail].sort((a, b) => a.volume - b.volume),
        adoption: proposal.adoption ? { ...proposal.adoption, chapterOutlines: (proposal.adoption.chapterOutlines || []).filter((item) => !regeneratedChapters.has(item.chapter)) } : undefined
      }
      const [validated] = decodePlanningPackageArgs([next])
      await this.writeStored(validated)
      return structuredClone(validated)
    })
  }

  previewTotalAdoption(proposalId: string): Promise<PlanningTotalAdoptionPreview> {
    return this.serialize(async () => {
      const proposal = await this.requiredProposal(proposalId)
      this.assertFoundationAdoptions(proposal)
      const planning = this.requirePlanning()
      const documents = this.requireDocuments()
      const candidateContent = renderPlanningTotalOutline(proposal)
      const currentContent = (await documents.outline('total')).content
      const status = await planning.status()
      return {
        proposalId: proposal.id,
        candidateFingerprint: fingerprint(candidateContent),
        currentFingerprint: fingerprint(currentContent),
        changes: candidateContent !== currentContent,
        current: {
          exists: Boolean(currentContent.trim()), excerpt: excerpt(currentContent), characterCount: currentContent.length,
          revision: status.totalRevision, confirmed: status.totalApproval.status === 'confirmed'
        },
        candidate: { title: proposal.totalOutline.title, excerpt: excerpt(candidateContent), characterCount: candidateContent.length },
        affected: {
          chapterOutlines: (await documents.chapterOutlines()).filter((item) => item.content.trim()).length,
          confirmedVolumes: status.volumes.filter((item) => item.approval.status === 'confirmed').length,
          totalConfirmation: status.totalApproval.status === 'confirmed'
        }
      }
    })
  }

  adoptTotal(input: { proposalId: string; candidateFingerprint: string; currentFingerprint: string }): Promise<PlanningTotalAdoptionResult> {
    return this.serialize(async () => {
      const proposal = await this.requiredProposal(input.proposalId)
      this.assertFoundationAdoptions(proposal)
      const planning = this.requirePlanning()
      const documents = this.requireDocuments()
      const candidateContent = renderPlanningTotalOutline(proposal)
      const currentContent = (await documents.outline('total')).content
      if (fingerprint(candidateContent) !== input.candidateFingerprint || fingerprint(currentContent) !== input.currentFingerprint) {
        throw new AppError('CONFLICT', '候选或正式总纲已在预览后发生变化，请重新查看影响后再采用。', { recoverable: true })
      }
      await planning.updateOutline('total', candidateContent)
      const status = await planning.status()
      proposal.adoption = { ...preserveFoundationAdoptions(proposal), totalOutline: {
        fingerprint: input.candidateFingerprint,
        adoptedAt: this.now().toISOString(),
        revision: status.totalRevision
      } }
      await this.writeStored(proposal)
      return { proposal: structuredClone(proposal), planning: status }
    })
  }

  /** Persist the generated volume text and compare the entire source to avoid racing author edits. */
  storeGeneratedVolume(proposalId: string, order: number, source: PlanningVolumeProposal, generated: PlanningVolumeProposal, total: PlanningPackageProposal['totalOutline']): Promise<PlanningPackageProposal> {
    return this.serialize(async () => {
      const proposal = await this.requiredProposal(proposalId)
      const previous = proposal.volumes.find(item => item.order === order)
      if (JSON.stringify(proposal.totalOutline) !== JSON.stringify(total)) throw new AppError('CONFLICT', '总纲候选在生成中变化，本次结果未保存。', { recoverable: true })
      if (!previous || JSON.stringify(previous) !== JSON.stringify(source)) throw new AppError('CONFLICT', '分卷候选在生成中已修改；本次结果未保存。', { recoverable: true })
      const adoption = proposal.adoption && { ...proposal.adoption,
        volumeOutlines: (proposal.adoption.volumeOutlines || []).filter(item => item.order !== order),
        chapterOutlines: (proposal.adoption.chapterOutlines || []).filter(item => !proposal.chapterDetails?.some(group => group.volume === order && group.chapters.some(chapter => chapter.chapter === item.chapter))) }
      const [validated] = decodePlanningPackageArgs([{ ...proposal, adoption, volumes: proposal.volumes.map(item => item.order === order ? { ...generated, outlinePending: undefined } : item) }])
      await this.writeStored(validated)
      return structuredClone(validated)
    })
  }

  writeGeneratedVolumeOutline(proposalId: string, order: number, generated: PlanningVolumeProposal): Promise<void> {
    return this.serialize(async () => {
      const proposal = await this.requiredProposal(proposalId)
      const volume = proposal.volumes.find(item => item.order === order)
      if (!volume || volume.title !== generated.title || volume.storyContent !== generated.storyContent)
        throw new AppError('CONFLICT', '卷纲生成结果与已保存的卷内容不一致。', { recoverable: true })
      await this.requirePlanning().updateOutline(order, renderPlanningVolumeOutline(generated))
    })
  }

  previewVolumeStructure(proposalId: string): Promise<PlanningVolumeStructurePreview> {
    return this.serialize(async () => {
      const proposal = await this.requiredProposal(proposalId)
      const planning = this.requirePlanning()
      const documents = this.requireDocuments()
      const totalContent = (await documents.outline('total')).content
      this.assertCurrentAdoptedTotal(proposal, totalContent)
      const status = await planning.status()
      return volumeStructurePreview(proposal, status, fingerprint(totalContent))
    })
  }

  initializeVolumeStructure(input: { proposalId: string; candidateFingerprint: string; currentFingerprint: string; totalFingerprint: string }): Promise<PlanningVolumeStructureResult> {
    return this.serialize(async () => {
      const proposal = await this.requiredProposal(input.proposalId)
      const planning = this.requirePlanning()
      const documents = this.requireDocuments()
      const totalContent = (await documents.outline('total')).content
      this.assertCurrentAdoptedTotal(proposal, totalContent)
      const status = await planning.status()
      const preview = volumeStructurePreview(proposal, status, fingerprint(totalContent))
      if (preview.candidateFingerprint !== input.candidateFingerprint || preview.currentFingerprint !== input.currentFingerprint || preview.totalFingerprint !== input.totalFingerprint) {
        throw new AppError('CONFLICT', '候选篇卷、正式篇卷或总纲已在预览后发生变化，请重新查看影响。', { recoverable: true })
      }
      if (preview.conflicts.length) throw new AppError('CONFLICT', preview.conflicts[0], { recoverable: true })
      const nextStatus = await planning.initializeVolumeStructure(proposal.volumes.map((item) => ({ order: item.order, title: item.title })))
      proposal.adoption = { ...(proposal.adoption || {}), volumeStructure: {
        fingerprint: input.candidateFingerprint,
        initializedAt: this.now().toISOString(),
        totalRevision: nextStatus.totalRevision
      }, volumeOutlines: [] }
      await this.writeStored(proposal)
      return { proposal: structuredClone(proposal), planning: nextStatus }
    })
  }

  previewVolumeOutlineAdoption(proposalId: string, order: number): Promise<PlanningVolumeOutlinePreview> {
    return this.serialize(async () => {
      const proposal = await this.requiredProposal(proposalId)
      const planning = this.requirePlanning()
      const documents = this.requireDocuments()
      const status = await planning.status()
      const volume = this.assertVolumeOutlineReady(proposal, status, order)
      const currentContent = (await documents.outline(order)).content
      const candidateContent = renderPlanningVolumeOutline(volume)
      const placedChapterIds = new Set(status.chapterPlacements.filter((item) => item.volume === order).map((item) => item.chapterId))
      return {
        proposalId: proposal.id,
        order,
        parentFingerprint: status.totalApproval.fingerprint,
        candidateFingerprint: fingerprint(candidateContent),
        currentFingerprint: fingerprint(currentContent),
        changes: candidateContent !== currentContent,
        current: {
          exists: Boolean(currentContent.trim()), excerpt: excerpt(currentContent), characterCount: currentContent.length,
          revision: status.volumes.find((item) => item.volume === order)?.revision || 0,
          confirmed: status.volumes.find((item) => item.volume === order)?.approval.status === 'confirmed'
        },
        candidate: { title: volume.title, excerpt: excerpt(candidateContent), characterCount: candidateContent.length },
        affected: {
          chapterOutlines: (await documents.chapterOutlines()).filter((item) => placedChapterIds.has(item.chapterId) && item.content.trim()).length,
          volumeConfirmation: status.volumes.find((item) => item.volume === order)?.approval.status === 'confirmed'
        }
      }
    })
  }

  adoptVolumeOutline(input: { proposalId: string; order: number; parentFingerprint: string; candidateFingerprint: string; currentFingerprint: string }): Promise<PlanningVolumeOutlineResult> {
    return this.serialize(async () => {
      const proposal = await this.requiredProposal(input.proposalId)
      const planning = this.requirePlanning()
      const documents = this.requireDocuments()
      const status = await planning.status()
      const volume = this.assertVolumeOutlineReady(proposal, status, input.order)
      const currentContent = (await documents.outline(input.order)).content
      const candidateContent = renderPlanningVolumeOutline(volume)
      if (status.totalApproval.fingerprint !== input.parentFingerprint || fingerprint(candidateContent) !== input.candidateFingerprint || fingerprint(currentContent) !== input.currentFingerprint) {
        throw new AppError('CONFLICT', '父级总纲、候选卷纲或正式卷纲已在预览后发生变化，请重新查看影响。', { recoverable: true })
      }
      await planning.updateOutline(input.order, candidateContent)
      const nextStatus = await planning.status()
      const adoptedVolume = nextStatus.volumes.find((item) => item.volume === input.order)
      if (!adoptedVolume) throw new AppError('INVALID_PROJECT_STATE', '卷纲写入后篇卷状态缺失，已停止记录采用状态。', { recoverable: false })
      const previous = proposal.adoption?.volumeOutlines || []
      proposal.adoption = { ...(proposal.adoption || {}), volumeOutlines: [
        ...previous.filter((item) => item.order !== input.order),
        {
          order: input.order,
          fingerprint: input.candidateFingerprint,
          adoptedAt: this.now().toISOString(),
          revision: adoptedVolume.revision,
          totalFingerprint: input.parentFingerprint
        }
      ].sort((left, right) => left.order - right.order) }
      await this.writeStored(proposal)
      return { proposal: structuredClone(proposal), planning: nextStatus }
    })
  }

  previewChapterDetailAdoption(proposalId: string, chapterId: number): Promise<PlanningChapterDetailAdoptionPreview> {
    return this.serialize(async () => this.chapterDetailAdoptionPreview(await this.requiredProposal(proposalId), chapterId))
  }

  adoptChapterDetail(input: { proposalId: string; chapterId: number; upstreamFingerprint: string; candidateFingerprint: string; currentFingerprint: string; reviewNote?: string }): Promise<PlanningChapterDetailAdoptionResult> {
    return this.serialize(async () => {
      const proposal = await this.requiredProposal(input.proposalId)
      const preview = await this.chapterDetailAdoptionPreview(proposal, input.chapterId)
      if (preview.upstreamFingerprint !== input.upstreamFingerprint || preview.candidateFingerprint !== input.candidateFingerprint || preview.currentFingerprint !== input.currentFingerprint) {
        throw new AppError('CONFLICT', '上游大纲、详细章纲候选或正式章纲已在预览后变化，请重新查看影响。', { recoverable: true })
      }
      const detail = this.chapterDetailEntry(proposal, input.chapterId)
      const planning = this.requirePlanning()
      if (!planning.updateChapterOutline) throw new AppError('INVALID_PROJECT_STATE', '正式章纲写入服务尚未就绪。', { recoverable: true })
      const rendered = renderPlanningChapterDetail(detail)
      await planning.updateChapterOutline(input.chapterId, input.reviewNote?.trim() ? withReviewMark(rendered, input.reviewNote.trim()) : rendered, detail.volume, detail.storyContent !== undefined ? detailConstraints(detail) : undefined)
      const status = await planning.status(input.chapterId)
      const previous = proposal.adoption?.chapterOutlines || []
      proposal.adoption = { ...(proposal.adoption || {}), chapterOutlines: [
        ...previous.filter((item) => item.chapter !== input.chapterId),
        {
          chapter: input.chapterId,
          candidateFingerprint: input.candidateFingerprint,
          adoptedAt: this.now().toISOString(),
          totalFingerprint: fingerprint(renderPlanningTotalOutline(proposal)),
          volumeFingerprint: fingerprint(renderPlanningVolumeOutline(proposal.volumes[detail.volume - 1]))
        }
      ].sort((left, right) => left.chapter - right.chapter) }
      await this.writeStored(proposal)
      return { proposal: structuredClone(proposal), planning: status }
    })
  }

  previewCharacterSeedAdoption(proposalId: string): Promise<PlanningCharacterSeedPreview> {
    return this.serialize(async () => {
      const proposal = await this.requiredProposal(proposalId)
      return this.requireCharacters().previewPlanningSeeds(proposal.id, proposal.blueprint.characters)
    })
  }

  adoptCharacterSeeds(input: { proposalId: string; candidateFingerprint: string; currentFingerprint: string }): Promise<PlanningCharacterSeedResult> {
    return this.serialize(async () => {
      const proposal = await this.requiredProposal(input.proposalId)
      if (fingerprint(renderPlanningCharacterSeeds(proposal)) !== input.candidateFingerprint) {
        throw new AppError('CONFLICT', '人物种子已在预览后变化，请重新核对。', { recoverable: true })
      }
      const result = await this.requireCharacters().adoptPlanningSeeds({
        proposalId: proposal.id,
        seeds: proposal.blueprint.characters,
        candidateFingerprint: input.candidateFingerprint,
        currentFingerprint: input.currentFingerprint
      })
      proposal.adoption = { ...preserveFoundationAdoptions(proposal), characterSeeds: {
        fingerprint: input.candidateFingerprint,
        adoptedAt: this.now().toISOString(),
        anchorFingerprint: result.anchorFingerprint
      } }
      await this.writeStored(proposal)
      return { proposal: structuredClone(proposal), characters: result.state }
    })
  }

  previewWorldSeedAdoption(proposalId: string): Promise<PlanningWorldSeedPreview> {
    return this.serialize(async () => {
      const proposal = await this.requiredProposal(proposalId)
      const candidate = renderPlanningWorldSeed(proposal)
      const current = await this.requireFoundation().foundationSnapshot()
      return {
        proposalId: proposal.id,
        candidateFingerprint: fingerprint(candidate),
        currentFingerprint: current.fingerprint,
        changes: candidate !== current.data.worldView,
        current: { exists: Boolean(current.data.worldView), excerpt: excerpt(current.data.worldView), characterCount: current.data.worldView.length },
        candidate: { excerpt: excerpt(candidate), characterCount: candidate.length },
        preserved: { useRealms: current.data.useRealms, useSystem: current.data.useSystem }
      }
    })
  }

  adoptWorldSeed(input: { proposalId: string; candidateFingerprint: string; currentFingerprint: string }): Promise<PlanningWorldSeedResult> {
    return this.serialize(async () => {
      const proposal = await this.requiredProposal(input.proposalId)
      const candidate = renderPlanningWorldSeed(proposal)
      if (fingerprint(candidate) !== input.candidateFingerprint) {
        throw new AppError('CONFLICT', '世界种子已在预览后发生变化，请重新查看影响。', { recoverable: true })
      }
      const result = await this.requireFoundation().adoptPlanningWorldView({ worldView: candidate, currentFingerprint: input.currentFingerprint })
      proposal.adoption = { ...preserveFoundationAdoptions(proposal), worldSeed: {
        fingerprint: input.candidateFingerprint,
        adoptedAt: this.now().toISOString(),
        foundationFingerprint: result.fingerprint
      } }
      await this.writeStored(proposal)
      return { proposal: structuredClone(proposal), foundation: result.data }
    })
  }

  previewPowerSystemAdoption(proposalId: string): Promise<PlanningPowerSystemPreview> {
    return this.serialize(async () => {
      const proposal = await this.requiredProposal(proposalId)
      const candidate = renderPlanningPowerSystem(proposal)
      const workspace = this.requireFoundation()
      const [current, foundation, realms] = await Promise.all([workspace.powerSystemSnapshot(), workspace.foundationSnapshot(), workspace.realms()])
      return {
        proposalId: proposal.id,
        candidateFingerprint: fingerprint(candidate),
        currentFingerprint: current.fingerprint,
        changes: candidate !== current.data.overview,
        current: { exists: Boolean(current.data.overview), excerpt: excerpt(current.data.overview), characterCount: current.data.overview.length },
        candidate: { exists: Boolean(candidate), excerpt: excerpt(candidate), characterCount: candidate.length },
        preserved: { realmLevels: realms.levels.length, realmsEnabled: foundation.data.useRealms }
      }
    })
  }

  adoptPowerSystem(input: { proposalId: string; candidateFingerprint: string; currentFingerprint: string }): Promise<PlanningPowerSystemResult> {
    return this.serialize(async () => {
      const proposal = await this.requiredProposal(input.proposalId)
      const candidate = renderPlanningPowerSystem(proposal)
      if (fingerprint(candidate) !== input.candidateFingerprint) {
        throw new AppError('CONFLICT', '力量体系候选已在预览后发生变化，请重新查看影响。', { recoverable: true })
      }
      const result = await this.requireFoundation().adoptPlanningPowerSystem({ overview: candidate, currentFingerprint: input.currentFingerprint })
      proposal.adoption = { ...preserveFoundationAdoptions(proposal), powerSystem: {
        fingerprint: input.candidateFingerprint,
        adoptedAt: this.now().toISOString(),
        powerSystemFingerprint: result.fingerprint
      } }
      await this.writeStored(proposal)
      return { proposal: structuredClone(proposal), powerSystem: result.data }
    })
  }

  previewCheatSystemAdoption(proposalId: string): Promise<PlanningCheatSystemPreview> {
    return this.serialize(async () => {
      const proposal = await this.requiredProposal(proposalId)
      const candidate = renderPlanningCheatSystem(proposal)
      const workspace = this.requireFoundation()
      const [current, foundation, systemUi] = await Promise.all([workspace.cheatSystemSnapshot(), workspace.foundationSnapshot(), workspace.systemTemplate()])
      return {
        proposalId: proposal.id,
        candidateFingerprint: fingerprint(candidate),
        currentFingerprint: current.fingerprint,
        changes: candidate !== current.data.overview,
        current: { exists: Boolean(current.data.overview), excerpt: excerpt(current.data.overview), characterCount: current.data.overview.length },
        candidate: { exists: Boolean(candidate), excerpt: excerpt(candidate), characterCount: candidate.length },
        preserved: { templateCharacters: systemUi.template.length, systemEnabled: foundation.data.useSystem }
      }
    })
  }

  adoptCheatSystem(input: { proposalId: string; candidateFingerprint: string; currentFingerprint: string }): Promise<PlanningCheatSystemResult> {
    return this.serialize(async () => {
      const proposal = await this.requiredProposal(input.proposalId)
      const candidate = renderPlanningCheatSystem(proposal)
      if (fingerprint(candidate) !== input.candidateFingerprint) {
        throw new AppError('CONFLICT', '金手指或特殊优势候选已在预览后发生变化，请重新查看影响。', { recoverable: true })
      }
      const result = await this.requireFoundation().adoptPlanningCheatSystem({ overview: candidate, currentFingerprint: input.currentFingerprint })
      proposal.adoption = { ...preserveFoundationAdoptions(proposal), cheatSystem: {
        fingerprint: input.candidateFingerprint,
        adoptedAt: this.now().toISOString(),
        cheatSystemFingerprint: result.fingerprint
      } }
      await this.writeStored(proposal)
      return { proposal: structuredClone(proposal), cheatSystem: result.data }
    })
  }

  private async assertOwner(proposal: PlanningPackageProposal): Promise<void> {
    const current = await this.projects.currentSummary()
    if (proposal.workItemId !== current.id) {
      throw new AppError('CONFLICT', '自动谋篇候选不属于当前作品，已阻止保存。', { recoverable: true })
    }
  }

  private async requiredProposal(proposalId: string): Promise<PlanningPackageProposal> {
    const proposal = await this.readStored()
    if (!proposal || proposal.id !== proposalId) throw new AppError('NOT_FOUND', '当前作品没有可采用的自动谋篇候选。', { recoverable: true })
    return proposal
  }

  private assertCurrentAdoptedTotal(proposal: PlanningPackageProposal, currentContent: string): void {
    const adoption = proposal.adoption?.totalOutline
    const candidateFingerprint = fingerprint(renderPlanningTotalOutline(proposal))
    if (!adoption || adoption.fingerprint !== candidateFingerprint || fingerprint(currentContent) !== adoption.fingerprint) {
      throw new AppError('CONFLICT', '请先采用当前候选总纲；总纲变化后需要重新采用，才能初始化篇卷目录。', { recoverable: true })
    }
  }

  private assertFoundationAdoptions(proposal: PlanningPackageProposal): void {
    // Direct outline generation no longer requires the legacy four-part
    // foundation adoption checklist. Author-approved work context is read
    // directly from the current project when the outline is generated.
  }

  private assertVolumeOutlineReady(proposal: PlanningPackageProposal, status: OutlinePlanningStatus, order: number): PlanningVolumeProposal {
    const volume = proposal.volumes.find((item) => item.order === order)
    if (!volume) throw new AppError('NOT_FOUND', '候选中没有这一卷。', { recoverable: true })
    const formalVolume = status.volumes.find((current) => current.volume === order)
    if (!formalVolume || formalVolume.title !== volume.title.trim())
      throw new AppError('CONFLICT', '目标卷名已经变化，请重新读取卷纲候选。', { recoverable: true })
    return volume
  }

  private async detailSourcesCurrent(
    proposal: PlanningPackageProposal,
    volume: PlanningPackageProposal['volumes'][number],
    detail: PlanningChapterDetailVolumeProposal,
    profile?: BookProfile
  ): Promise<boolean> {
    // Detailed chapter plans remain usable after an author edits an upstream
    // outline. The author has already chosen to continue; structural identity
    // and chapter allocation still need to be valid, but historical fingerprints
    // are informational and must not become a writing gate.
    const { basedOn } = detail
    const currentProfile = profile ?? await this.foundation?.bookProfile?.()
    if (!currentProfile) return true
    if (basedOn.bookProfileFingerprint !== profileFingerprint(currentProfile)) return false
    // 章数由逐批校验保证（每批章序连续、循环覆盖整卷区间），这里再要求
    // “已保存章数恰好等于每卷章数”会让分批保存的中间态永远不成立，
    // 也会把“生成中途失败后先采用已完成部分”误判成上游变化。
    const chapterCount = currentProfile.chaptersPerVolume
    if (!detail.chapters.length || detail.chapters.length > chapterCount) return false
    const firstChapter = (volume.order - 1) * chapterCount + 1
    return detail.chapters.every((chapter, index) => chapter.chapter === firstChapter + index
      && chapter.volume === volume.order && chapter.volumeChapter === index + 1)
  }

  private chapterDetailEntry(proposal: PlanningPackageProposal, chapterId: number) {
    const detail = proposal.chapterDetails?.flatMap((item) => item.chapters).find((item) => item.chapter === chapterId)
    if (!detail) throw new AppError('NOT_FOUND', '候选中没有这一章的详细章纲。', { recoverable: true })
    return detail
  }

  private async chapterDetailAdoptionPreview(proposal: PlanningPackageProposal, chapterId: number): Promise<PlanningChapterDetailAdoptionPreview> {
    const detail = this.chapterDetailEntry(proposal, chapterId)
    const volume = proposal.volumes.find((item) => item.order === detail.volume)
    const detailVolume = proposal.chapterDetails?.find((item) => item.volume === detail.volume)
    if (!volume || !detailVolume || !(await this.detailSourcesCurrent(proposal, volume, detailVolume))) {
      throw new AppError('CONFLICT', '这章详细章纲候选无法对应当前卷纲，请重新生成本卷详细章纲。', { recoverable: true })
    }
    const planning = this.requirePlanning()
    const documents = this.requireDocuments()
    if (!documents.chapterOutline) throw new AppError('INVALID_PROJECT_STATE', '正式章纲读取服务尚未就绪。', { recoverable: true })
    const status = await planning.status(chapterId)
    const formalVolume = status.volumes.find((item) => item.volume === detail.volume)
    if (!formalVolume) throw new AppError('CONFLICT', '目标卷纲尚未建立，请先确认卷名。', { recoverable: true })
    const currentContent = (await documents.chapterOutline(chapterId)).content
    const candidateContent = renderPlanningChapterDetail(detail)
    const upstreamFingerprint = fingerprint(JSON.stringify({
      chapterId,
      volume: detail.volume,
      detail: detailVolume.basedOn,
      totalApproval: status.totalApproval.fingerprint,
      volumeApproval: formalVolume.approval.fingerprint
    }))
    return {
      proposalId: proposal.id,
      chapterId,
      volume: detail.volume,
      upstreamFingerprint,
      candidateFingerprint: chapterDetailFingerprint(detail),
      currentFingerprint: fingerprint(currentContent),
      changes: candidateContent !== currentContent,
      current: { exists: Boolean(currentContent.trim()), excerpt: excerpt(currentContent), characterCount: currentContent.length, confirmed: status.chapter?.review.status === 'confirmed' },
      candidate: { title: detail.title, excerpt: excerpt(candidateContent), characterCount: candidateContent.length, beatCount: detail.beats.length },
      affected: { confirmation: status.chapter?.review.status === 'confirmed' }
    }
  }

  private async readStored(): Promise<PlanningPackageProposal | null> {
    const path = await this.path()
    let raw: string
    try { raw = await readFile(path, 'utf8') }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
      throw error
    }
    let stored: unknown
    try { stored = JSON.parse(raw) } catch { throw invalidState() }
    if (!stored || typeof stored !== 'object' || Array.isArray(stored)) throw invalidState()
    const record = stored as Record<string, unknown>
    if (record.version !== 1 || !('proposal' in record)) throw invalidState()
    let proposal: PlanningPackageProposal
    try { [proposal] = decodePlanningPackageArgs([record.proposal]) } catch { throw invalidState() }
    await this.assertOwner(proposal)
    return proposal
  }

  private async writeStored(proposal: PlanningPackageProposal): Promise<void> {
    const stored: StoredPlanningDraft = { version: 1, proposal, updatedAt: this.now().toISOString() }
    await writeJson(await this.path(), stored)
  }

  private requirePlanning(): OutlinePlanningPort {
    if (!this.planning) throw new AppError('INVALID_PROJECT_STATE', '总纲采用服务尚未就绪。', { recoverable: true })
    return this.planning
  }

  private requireDocuments(): OutlineDocumentPort {
    if (!this.documents) throw new AppError('INVALID_PROJECT_STATE', '总纲文档服务尚未就绪。', { recoverable: true })
    return this.documents
  }

  private requireCharacters(): CharacterStatePort {
    if (!this.characters) throw new AppError('INVALID_PROJECT_STATE', '人物锚点服务尚未就绪。', { recoverable: true })
    return this.characters
  }

  private requireFoundation(): FoundationPort {
    if (!this.foundation) throw new AppError('INVALID_PROJECT_STATE', '世界观采用服务尚未就绪。', { recoverable: true })
    return this.foundation
  }

  private async path(): Promise<string> {
    const root = await this.projects.currentPath()
    return projectDirectory(root, join(root, '.webnovel', 'planning', 'automatic-planning-draft.json'))
  }

  private async serialize<T>(action: () => Promise<T>): Promise<T> {
    const previous = this.mutation
    let release!: () => void
    this.mutation = new Promise<void>((resolve) => { release = resolve })
    await previous
    try { return await action() } finally { release() }
  }
}

export function renderPlanningTotalOutline(proposal: PlanningPackageProposal): string {
  return `# ${proposal.totalOutline.title.trim()}\n\n> ${proposal.totalOutline.summary.trim()}\n\n${proposal.totalOutline.content.trim()}\n`
}

export function renderPlanningVolumeStructure(proposal: PlanningPackageProposal): string {
  return JSON.stringify(proposal.volumes.map((item) => ({ order: item.order, title: item.title.trim() })))
}

export function renderPlanningVolumeOutline(volume: PlanningVolumeProposal): string {
  if (volume.storyContent !== undefined) return `# 第 ${volume.order} 卷 · ${volume.title.trim()}\n\n${volume.storyContent.trim()}\n`
  return `# 第 ${volume.order} 卷 · ${volume.title.trim()}\n\n> 本卷目标：${volume.goal.trim()}\n\n## 事件链\n\n${volume.summary.trim()}\n\n## 卷末状态\n\n${volume.ending.trim()}\n`
}

export function renderPlanningCharacterSeeds(proposal: PlanningPackageProposal): string {
  return JSON.stringify(proposal.blueprint.characters.map((seed) => ({
    name: seed.name.trim(), role: seed.role.trim(), arcSeed: seed.arcSeed.trim()
  })))
}

export function renderPlanningWorldSeed(proposal: PlanningPackageProposal): string {
  return proposal.blueprint.worldView.trim()
}

export function renderPlanningPowerSystem(proposal: PlanningPackageProposal): string {
  return proposal.blueprint.powerSystem.trim()
}

export function renderPlanningCheatSystem(proposal: PlanningPackageProposal): string {
  return proposal.blueprint.cheatSystem.trim()
}

function preserveFoundationAdoptions(proposal: PlanningPackageProposal): NonNullable<PlanningPackageProposal['adoption']> {
  const { totalOutline: _totalOutline, volumeStructure: _volumeStructure, volumeOutlines: _volumeOutlines, chapterOutlines: _chapterOutlines, ...foundationAdoptions } = proposal.adoption || {}
  return foundationAdoptions
}

function volumeStructurePreview(proposal: PlanningPackageProposal, status: OutlinePlanningStatus, totalFingerprint: string): PlanningVolumeStructurePreview {
  const candidateOrders = new Set(proposal.volumes.map((item) => item.order))
  const actions = proposal.volumes.map((item) => {
    const current = status.volumes.find((volume) => volume.volume === item.order)
    return {
      order: item.order,
      action: !current ? 'create' as const : current.title === item.title.trim() ? 'keep' as const : 'rename' as const,
      ...(current ? { fromTitle: current.title } : {}),
      toTitle: item.title.trim(),
      outlineExists: current?.outlineExists || false
    }
  })
  const preservedExtraVolumes = status.volumes.filter((item) => !candidateOrders.has(item.volume)).map((item) => ({ order: item.volume, title: item.title }))
  const finalTitles = new Map(status.volumes.map((item) => [item.volume, item.title]))
  proposal.volumes.forEach((item) => finalTitles.set(item.order, item.title.trim()))
  const keys = [...finalTitles.values()].map((item) => item.normalize('NFKC').toLocaleLowerCase('zh-CN'))
  const conflicts: string[] = []
  if (proposal.volumes.some((item) => !item.title.trim() || item.title.trim().length > 120)) conflicts.push('候选卷名需要 1 到 120 个字符，请先修改候选。')
  if (new Set(keys).size !== keys.length) conflicts.push('候选卷名与当前书稿保留的篇卷重名，请先调整后再初始化。')
  return {
    proposalId: proposal.id,
    candidateFingerprint: fingerprint(renderPlanningVolumeStructure(proposal)),
    currentFingerprint: fingerprint(JSON.stringify(status.volumes.map((item) => ({ order: item.volume, title: item.title })))),
    totalFingerprint,
    changes: actions.some((item) => item.action !== 'keep'),
    actions,
    preservedExtraVolumes,
    conflicts,
    affected: {
      placedChapters: status.chapterPlacements.length,
      confirmedVolumes: status.volumes.filter((item) => item.approval.status === 'confirmed').length,
      totalConfirmation: status.totalApproval.status === 'confirmed'
    }
  }
}

function fingerprint(content: string): string { return createHash('sha256').update(content).digest('hex') }
function profileFingerprint(profile: BookProfile): string {
  return fingerprint(JSON.stringify({ plannedVolumes: profile.plannedVolumes, chaptersPerVolume: profile.chaptersPerVolume, targetWordsPerChapter: profile.targetWordsPerChapter }))
}
function excerpt(content: string): string { return content.trim().slice(0, 800) }

function invalidState(): AppError {
  return new AppError('INVALID_PROJECT_STATE', '自动谋篇候选文件已损坏；为保护作品，应用不会覆盖它。', { recoverable: false })
}

function detailConstraints(detail: ChapterStoryConstraints): ChapterStoryConstraints {
  const { entryState, beats, exitState, allowedFacts, forbiddenEvents, foreshadowActions } = detail
  return { entryState, beats, exitState, allowedFacts, forbiddenEvents, foreshadowActions }
}
