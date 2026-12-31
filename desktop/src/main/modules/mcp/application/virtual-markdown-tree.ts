import { createHash } from 'node:crypto'
import { AppError } from '../../../core/errors/app-error'
import {
  FORESHADOW_RELATIONS_PROVIDER,
  isReservedSystemSourceCard,
  parseCharactersMd,
  parseIdeasMd,
  parseRealmsMd,
  parseSourcesMd,
  parseSystemMd,
  seedForeshadowRelationsMd,
  serializeCharactersMd,
  serializeForeshadowRelationsCard,
  serializeIdeasMd,
  serializeRealmsMd,
  serializeSourcesMd,
  serializeSystemMd,
  splitForeshadowRelationsToCardFields
} from '../../../../contracts/markdown/markdown-structured-adapters'
import type { ProjectService } from '../../library/application/project-service'
import type { WorkspaceService } from '../../library/application/workspace-service'
import type { ResearchLibraryService } from '../../library/application/research-library-service'
import type { DocumentService } from '../../manuscript/application/document-service'
import type { SqliteManuscriptService } from '../../manuscript/application/sqlite-manuscript-service'
import type { OutlinePlanningService } from '../../planning/application/outline-planning-service'

export type VirtualMarkdownDocKind =
  | 'total-outline'
  | 'volume-outline'
  | 'chapter-outline'
  | 'manuscript-prose'
  | 'setting-world'
  | 'setting-characters'
  | 'setting-realms'
  | 'setting-system'
  | 'setting-foreshadows'
  | 'material-ideas'
  | 'material-manual'
  | 'material-web'

export type VirtualMarkdownNode = {
  uri: string
  relativePath: string
  kind: VirtualMarkdownDocKind
  title: string
  revision: string
  characterCount: number
  isEmpty: boolean
  volume?: number
  chapterId?: number
}

export type VirtualMarkdownReadResult = VirtualMarkdownNode & {
  content: string
}

function sha256(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

function pad2(n: number): string {
  return String(Math.max(1, Math.trunc(n))).padStart(2, '0')
}

function sanitizeSegment(raw: string, fallback: string): string {
  const cleaned = String(raw || '')
    .replace(/[\\/:*?"<>|\r\n]+/g, ' ')
    .trim()
    .slice(0, 60)
  return cleaned || fallback
}

function formatVolumeFolder(volume: number, title?: string): string {
  const clean = sanitizeSegment(title || '', '')
  return clean ? `第${pad2(volume)}卷-${clean}` : `第${pad2(volume)}卷`
}

export class VirtualMarkdownTreeService {
  constructor(
    private readonly ports: {
      projects: ProjectService
      workspace: WorkspaceService
      researchLibrary: ResearchLibraryService
      documents: DocumentService
      sqliteManuscripts: SqliteManuscriptService
      outlinePlanning: OutlinePlanningService
      reconcileCharacterStates?: (chapters: import('../../../../contracts/index').Chapter[], scopedIds?: number[]) => Promise<void>
    }
  ) {}

  private async requireOpenBookRoot(): Promise<string> {
    return this.ports.projects.currentPath()
  }

  async listTree(): Promise<VirtualMarkdownNode[]> {
    const docs = await this.collectAllDocuments()
    return docs.map(({ content: _content, ...meta }) => meta)
  }

  async readDocument(target: string): Promise<VirtualMarkdownReadResult> {
    const needle = String(target || '').trim()
    if (!needle) {
      throw new AppError('VALIDATION_ERROR', '请提供要读取的 .md 文档路径或名称。', { recoverable: true })
    }
    const fastStatic = await this.readStaticDocumentIfMatched(needle)
    if (fastStatic) return fastStatic

    const docs = await this.collectAllDocuments()
    const resolved = this.matchDocument(docs, needle)
    if (!resolved) {
      throw new AppError('NOT_FOUND', `未找到匹配的文档：${needle}。可先调用 markdown_list_tree 查看完整目录。`, {
        recoverable: true
      })
    }
    return resolved
  }

  private buildNode(
    relativePath: string,
    kind: VirtualMarkdownDocKind,
    title: string,
    content: string,
    explicitRevision?: string,
    extra?: { volume?: number; chapterId?: number }
  ): VirtualMarkdownReadResult {
    const clean = String(content ?? '')
    return {
      uri: `lanjian://markdown/${encodeURIComponent(relativePath)}`,
      relativePath,
      kind,
      title,
      content: clean,
      revision: explicitRevision && explicitRevision.trim() ? explicitRevision : sha256(clean),
      characterCount: clean.length,
      isEmpty: clean.trim().length === 0,
      ...(extra?.volume !== undefined ? { volume: extra.volume } : {}),
      ...(extra?.chapterId !== undefined ? { chapterId: extra.chapterId } : {})
    }
  }

  /**
   * O(1) fast-path for top-level `总纲.md`, `设定/*.md`, and `素材/*.md` so reading/writing
   * core setting & material Markdown files never copies SQLite WAL snapshots or scans 900 chapters.
   */
  private async readStaticDocumentIfMatched(rawNeedle: string): Promise<VirtualMarkdownReadResult | null> {
    let needle = rawNeedle.trim()
    if (needle.startsWith('lanjian://markdown/')) {
      try {
        needle = decodeURIComponent(needle.slice('lanjian://markdown/'.length))
      } catch {
        // Keep raw
      }
    }
    const norm = needle.replace(/\\/g, '/').replace(/^\/+/, '').toLowerCase()
    const matchAny = (...candidates: string[]) => candidates.includes(norm)

    if (matchAny('总纲.md', '总纲')) {
      await this.requireOpenBookRoot()
      const outlines = await this.ports.documents.outlines()
      return this.buildNode('总纲.md', 'total-outline', '全书总纲', outlines.total?.content ?? '')
    }
    if (matchAny('设定/世界观.md', '世界观.md', '世界观')) {
      await this.requireOpenBookRoot()
      const foundation = await this.ports.workspace.foundation(true)
      return this.buildNode('设定/世界观.md', 'setting-world', '世界观', foundation.worldView ?? '')
    }
    if (matchAny('设定/人物设定.md', '人物设定.md', '人物设定')) {
      await this.requireOpenBookRoot()
      const foundation = await this.ports.workspace.foundation(true)
      return this.buildNode('设定/人物设定.md', 'setting-characters', '人物设定', serializeCharactersMd(foundation.characters ?? []))
    }
    if (matchAny('设定/境界与力量.md', '境界与力量.md', '境界与力量')) {
      await this.requireOpenBookRoot()
      const [powerSystem, realms] = await Promise.all([
        this.ports.workspace.powerSystem(true),
        this.ports.workspace.realms(true)
      ])
      return this.buildNode(
        '设定/境界与力量.md',
        'setting-realms',
        '境界与力量',
        serializeRealmsMd({ overview: powerSystem.overview, realms: realms.levels })
      )
    }
    if (matchAny('设定/金手指与系统模板.md', '金手指与系统模板.md', '金手指与系统模板')) {
      await this.requireOpenBookRoot()
      const [cheatSystem, systemTemplate] = await Promise.all([
        this.ports.workspace.cheatSystem(true),
        this.ports.workspace.systemTemplate(true)
      ])
      return this.buildNode(
        '设定/金手指与系统模板.md',
        'setting-system',
        '金手指与系统模板',
        serializeSystemMd({ overview: cheatSystem.overview, systemTemplate: systemTemplate.template })
      )
    }
    if (matchAny('设定/伏笔与关系.md', '伏笔与关系.md', '伏笔与关系')) {
      const root = await this.requireOpenBookRoot()
      const sourcesResult = await this.ports.researchLibrary.listSources()
      const card = sourcesResult.sources.find(s => s.provider === FORESHADOW_RELATIONS_PROVIDER)
      let md = card ? serializeForeshadowRelationsCard(card) : ''
      if (!card) {
        const [ledger, entities, relations] = await Promise.all([
          this.ports.sqliteManuscripts.foreshadowLedger?.(root).catch(() => null),
          this.ports.sqliteManuscripts.storyEntities?.(root).catch(() => []),
          this.ports.sqliteManuscripts.storyEntityRelations?.(root).catch(() => [])
        ])
        md = seedForeshadowRelationsMd({
          foreshadows: ledger?.foreshadows ?? [],
          actions: ledger?.actions ?? [],
          entities: entities ?? [],
          relations: relations ?? []
        })
      }
      return this.buildNode('设定/伏笔与关系.md', 'setting-foreshadows', '伏笔与人物关系', md)
    }
    if (matchAny('素材/灵感便签.md', '灵感便签.md', '灵感便签')) {
      const root = await this.requireOpenBookRoot()
      const ideas = await this.ports.sqliteManuscripts.ideas(root).catch(() => [])
      return this.buildNode('素材/灵感便签.md', 'material-ideas', '灵感便签', serializeIdeasMd(ideas))
    }
    if (matchAny('素材/自备资料.md', '自备资料.md', '自备资料')) {
      await this.requireOpenBookRoot()
      const sourcesResult = await this.ports.researchLibrary.listSources()
      const manual = sourcesResult.sources.filter(s => s.sourceType !== 'web' && !isReservedSystemSourceCard(s))
      return this.buildNode('素材/自备资料.md', 'material-manual', '自备资料', serializeSourcesMd(manual))
    }
    if (matchAny('素材/联网采风.md', '联网采风.md', '联网采风')) {
      await this.requireOpenBookRoot()
      const sourcesResult = await this.ports.researchLibrary.listSources()
      const web = sourcesResult.sources.filter(s => s.sourceType === 'web' && !isReservedSystemSourceCard(s))
      return this.buildNode('素材/联网采风.md', 'material-web', '联网采风', serializeSourcesMd(web))
    }
    return null
  }

  async search(query: string, limit = 20): Promise<Array<{ relativePath: string; kind: VirtualMarkdownDocKind; revision: string; line: number; excerpt: string }>> {
    const q = String(query || '').trim().toLowerCase()
    if (!q) return []
    const docs = await this.collectAllDocuments()
    const hits: Array<{ relativePath: string; kind: VirtualMarkdownDocKind; revision: string; line: number; excerpt: string }> = []
    const maxResults = Math.min(Math.max(1, limit), 100)
    for (const doc of docs) {
      if (!doc.content) continue
      const lines = doc.content.split(/\r?\n/)
      for (let i = 0; i < lines.length; i++) {
        if (lines[i]!.toLowerCase().includes(q)) {
          hits.push({
            relativePath: doc.relativePath,
            kind: doc.kind,
            revision: doc.revision,
            line: i + 1,
            excerpt: lines[i]!.trim().slice(0, 240)
          })
          if (hits.length >= maxResults) return hits
        }
      }
    }
    return hits
  }

  async writeDocument(
    target: string,
    nextContent: string,
    expectedRevision?: string
  ): Promise<VirtualMarkdownReadResult> {
    const root = await this.requireOpenBookRoot()
    const current = await this.readDocument(target)
    if (expectedRevision !== undefined && expectedRevision.trim() !== '' && expectedRevision !== current.revision) {
      throw new AppError(
        'CONFLICT',
        `文档「${current.relativePath}」版本已变化（期望 ${expectedRevision.slice(0, 12)}，当前 ${current.revision.slice(0, 12)}），已拒绝覆盖以保护书稿。`,
        { recoverable: true }
      )
    }

    const normalized = String(nextContent ?? '').replace(/\r\n?/g, '\n')

    switch (current.kind) {
      case 'total-outline': {
        await this.ports.outlinePlanning.updateOutline('total', normalized)
        break
      }
      case 'volume-outline': {
        await this.ports.outlinePlanning.updateOutline(current.volume!, normalized)
        break
      }
      case 'chapter-outline': {
        const chapterId = current.chapterId!
        const status = await this.ports.outlinePlanning.status(chapterId)
        let targetVol = status.chapterPlacements.find(p => p.chapterId === chapterId)?.volume
        if (!targetVol) {
          if (status.volumes.length === 0) {
            await this.ports.outlinePlanning.createVolume('第一卷')
            await this.ports.outlinePlanning.updateOutline(1, '')
            targetVol = 1
          } else {
            targetVol = status.volumes[0]!.volume
          }
          await this.ports.outlinePlanning.placeChapter(chapterId, targetVol)
        }
        const chapters = await this.ports.documents.chapters()
        const hasProse = chapters.some(c => c.id === chapterId)
        if (hasProse) {
          await this.ports.outlinePlanning.updateChapterOutline(chapterId, normalized)
        } else {
          const planned = await this.ports.documents.getPlannedChapter(chapterId)
          await this.ports.documents.updatePlannedChapter({
            chapterId,
            title: planned.title || current.title,
            content: normalized,
            expectedRevision: planned.revision
          })
        }
        break
      }
      case 'manuscript-prose': {
        const chapter = await this.ports.documents.chapter(current.chapterId!)
        const updated = await this.ports.documents.updateChapter(chapter.id, {
          title: chapter.title,
          content: normalized,
          reason: 'manual',
          ...(chapter.revision ? { expectedRevision: chapter.revision } : {})
        })
        await this.ports.reconcileCharacterStates?.([updated], [updated.id])
        break
      }
      case 'setting-world': {
        const foundation = await this.ports.workspace.foundation()
        await this.ports.workspace.saveFoundation({
          ...foundation,
          worldView: normalized
        })
        break
      }
      case 'setting-characters': {
        const foundation = await this.ports.workspace.foundation()
        const characters = parseCharactersMd(normalized, foundation.characters ?? [])
        await this.ports.workspace.saveFoundation({
          ...foundation,
          characters
        })
        break
      }
      case 'setting-realms': {
        const [foundation, existingRealms] = await Promise.all([
          this.ports.workspace.foundation(),
          this.ports.workspace.realms()
        ])
        const parsed = parseRealmsMd(normalized, existingRealms.levels ?? [])
        await this.ports.workspace.savePowerSystem({ overview: parsed.overview })
        await this.ports.workspace.saveRealms(parsed.realms)
        if (Boolean(foundation.useRealms) !== parsed.useRealms) {
          await this.ports.workspace.saveFoundation({
            ...foundation,
            useRealms: parsed.useRealms
          })
        }
        break
      }
      case 'setting-system': {
        const foundation = await this.ports.workspace.foundation()
        const parsed = parseSystemMd(normalized)
        await this.ports.workspace.saveCheatSystem({ overview: parsed.overview })
        await this.ports.workspace.saveSystemTemplate(parsed.systemTemplate)
        if (Boolean(foundation.useSystem) !== parsed.useSystem) {
          await this.ports.workspace.saveFoundation({
            ...foundation,
            useSystem: parsed.useSystem
          })
        }
        break
      }
      case 'setting-foreshadows': {
        const allSources = (await this.ports.researchLibrary.listSources()).sources
        const existingCard = allSources.find(s => s.provider === FORESHADOW_RELATIONS_PROVIDER)
        const splitFields = splitForeshadowRelationsToCardFields(normalized)
        if (!splitFields) {
          if (existingCard) {
            await this.ports.researchLibrary.deleteSource(existingCard.id).catch(() => {})
          }
        } else if (existingCard) {
          await this.ports.researchLibrary.updateSource(existingCard.id, {
            title: splitFields.title,
            excerpt: splitFields.excerpt,
            userNotes: splitFields.userNotes
          })
        } else {
          await this.ports.researchLibrary.createSource({
            sourceType: 'manual',
            provider: FORESHADOW_RELATIONS_PROVIDER,
            title: splitFields.title,
            excerpt: splitFields.excerpt,
            userNotes: splitFields.userNotes
          })
        }
        break
      }
      case 'material-ideas': {
        const existingIdeas = await this.ports.sqliteManuscripts.ideas(root)
        const parsedBlocks = parseIdeasMd(normalized, existingIdeas)
        const keptIds = new Set<string>()
        for (const block of parsedBlocks) {
          const saved = await this.ports.sqliteManuscripts.saveIdea(root, {
            ...(block.id ? { id: block.id } : {}),
            title: block.title,
            content: block.content,
            ...(block.targetType ? { targetType: block.targetType } : {})
          })
          keptIds.add(saved.id)
        }
        for (const old of existingIdeas) {
          if (!keptIds.has(old.id)) {
            await this.ports.sqliteManuscripts.deleteIdea(root, old.id)
          }
        }
        break
      }
      case 'material-manual':
      case 'material-web': {
        const sourceKind = current.kind === 'material-web' ? 'web' : 'manual'
        const allSources = (await this.ports.researchLibrary.listSources()).sources
        const existingSubset = allSources.filter(
          s => !isReservedSystemSourceCard(s) && (sourceKind === 'web' ? s.sourceType === 'web' : s.sourceType !== 'web')
        )
        const parsedBlocks = parseSourcesMd(normalized, existingSubset, sourceKind)
        const keptIds = new Set<string>()
        for (const block of parsedBlocks) {
          if (block.id && existingSubset.some(s => s.id === block.id)) {
            const updated = await this.ports.researchLibrary.updateSource(block.id, {
              title: block.title,
              excerpt: block.excerpt,
              userNotes: block.userNotes,
              ...(block.url ? { url: block.url } : {}),
              ...(block.references ? { references: block.references } : {})
            })
            keptIds.add(updated.id)
          } else {
            const created = await this.ports.researchLibrary.createSource({
              sourceType: sourceKind,
              provider: sourceKind === 'web' ? 'web-research' : 'manual',
              title: block.title,
              excerpt: block.excerpt,
              userNotes: block.userNotes,
              ...(block.url ? { url: block.url } : {}),
              ...(block.references ? { references: block.references } : {})
            })
            keptIds.add(created.id)
          }
        }
        for (const old of existingSubset) {
          if (!keptIds.has(old.id)) {
            await this.ports.researchLibrary.deleteSource(old.id).catch(() => {})
          }
        }
        break
      }
    }

    return this.readDocument(current.relativePath)
  }

  private matchDocument(docs: VirtualMarkdownReadResult[], rawNeedle: string): VirtualMarkdownReadResult | undefined {
    let needle = rawNeedle.trim()
    if (needle.startsWith('lanjian://markdown/')) {
      try {
        needle = decodeURIComponent(needle.slice('lanjian://markdown/'.length))
      } catch {
        // Keep raw
      }
    }
    const norm = needle.replace(/\\/g, '/').replace(/^\/+/, '').toLowerCase()

    // 1. Exact relativePath or URI match
    const exact = docs.find(d => d.relativePath.toLowerCase() === norm || d.uri.toLowerCase() === rawNeedle.toLowerCase())
    if (exact) return exact

    // 2. Shorthand syntax: "卷纲:1", "章纲:2", "正文:3"
    const shorthand = /^(卷纲|章纲|正文)\s*[:：#]\s*(\d+)$/.exec(norm)
    if (shorthand) {
      const kindWord = shorthand[1]
      const num = Number(shorthand[2])
      if (kindWord === '卷纲') return docs.find(d => d.kind === 'volume-outline' && d.volume === num)
      if (kindWord === '章纲') return docs.find(d => d.kind === 'chapter-outline' && d.chapterId === num) ?? docs.filter(d => d.kind === 'chapter-outline')[num - 1]
      if (kindWord === '正文') return docs.find(d => d.kind === 'manuscript-prose' && d.chapterId === num) ?? docs.filter(d => d.kind === 'manuscript-prose')[num - 1]
    }

    // 3. Basename or suffix match (e.g. "世界观.md" or "世界观")
    const withMd = norm.endsWith('.md') ? norm : `${norm}.md`
    const byBasename = docs.find(d => {
      const base = d.relativePath.split('/').at(-1)?.toLowerCase() ?? ''
      return base === norm || base === withMd || d.relativePath.toLowerCase().endsWith(`/${withMd}`)
    })
    if (byBasename) return byBasename

    // 4. Unambiguous substring match
    return docs.find(d => d.relativePath.toLowerCase().includes(norm))
  }

  private async collectAllDocuments(): Promise<VirtualMarkdownReadResult[]> {
    const root = await this.requireOpenBookRoot()
    const [
      outlines,
      chapterOutlineDocs,
      planningStatus,
      chapters,
      foundation,
      realms,
      powerSystem,
      cheatSystem,
      systemTemplate,
      sourcesResult,
      ideas
    ] = await Promise.all([
      this.ports.documents.outlines(),
      this.ports.documents.chapterOutlines(),
      this.ports.outlinePlanning.status(),
      this.ports.documents.chapters(),
      this.ports.workspace.foundation(true),
      this.ports.workspace.realms(true),
      this.ports.workspace.powerSystem(true),
      this.ports.workspace.cheatSystem(true),
      this.ports.workspace.systemTemplate(true),
      this.ports.researchLibrary.listSources(),
      this.ports.sqliteManuscripts.ideas(root).catch(() => [])
    ])

    const results: VirtualMarkdownReadResult[] = []
    const pushDoc = (
      relativePath: string,
      kind: VirtualMarkdownDocKind,
      title: string,
      content: string,
      explicitRevision?: string,
      extra?: { volume?: number; chapterId?: number }
    ) => {
      const clean = String(content ?? '')
      const trimmed = clean.trim()
      results.push({
        uri: `lanjian://markdown/${encodeURIComponent(relativePath)}`,
        relativePath,
        kind,
        title,
        content: clean,
        revision: explicitRevision && explicitRevision.trim() ? explicitRevision : sha256(clean),
        characterCount: clean.length,
        isEmpty: trimmed.length === 0,
        ...(extra?.volume !== undefined ? { volume: extra.volume } : {}),
        ...(extra?.chapterId !== undefined ? { chapterId: extra.chapterId } : {})
      })
    }

    // 1. 总纲.md
    pushDoc('总纲.md', 'total-outline', '全书总纲', outlines.total?.content ?? '')

    // 2. 设定/*.md
    pushDoc('设定/世界观.md', 'setting-world', '世界观', foundation.worldView ?? '')
    pushDoc('设定/人物设定.md', 'setting-characters', '人物设定', serializeCharactersMd(foundation.characters ?? []))
    pushDoc(
      '设定/境界与力量.md',
      'setting-realms',
      '境界与力量',
      serializeRealmsMd({ overview: powerSystem.overview, realms: realms.levels })
    )
    pushDoc(
      '设定/金手指与系统模板.md',
      'setting-system',
      '金手指与系统模板',
      serializeSystemMd({ overview: cheatSystem.overview, systemTemplate: systemTemplate.template })
    )
    const foreshadowCard = sourcesResult.sources.find(s => s.provider === FORESHADOW_RELATIONS_PROVIDER)
    let foreshadowMd = foreshadowCard ? serializeForeshadowRelationsCard(foreshadowCard) : ''
    if (!foreshadowCard) {
      const [ledger, entities, relations] = await Promise.all([
        this.ports.sqliteManuscripts.foreshadowLedger?.(root).catch(() => null),
        this.ports.sqliteManuscripts.storyEntities?.(root).catch(() => []),
        this.ports.sqliteManuscripts.storyEntityRelations?.(root).catch(() => [])
      ])
      foreshadowMd = seedForeshadowRelationsMd({
        foreshadows: ledger?.foreshadows ?? [],
        actions: ledger?.actions ?? [],
        entities: entities ?? [],
        relations: relations ?? []
      })
    }
    pushDoc('设定/伏笔与关系.md', 'setting-foreshadows', '伏笔与人物关系', foreshadowMd)

    // 3. 素材/*.md
    pushDoc('素材/灵感便签.md', 'material-ideas', '灵感便签', serializeIdeasMd(ideas))
    const manualSources = sourcesResult.sources.filter(s => s.sourceType !== 'web' && !isReservedSystemSourceCard(s))
    const webSources = sourcesResult.sources.filter(s => s.sourceType === 'web' && !isReservedSystemSourceCard(s))
    pushDoc('素材/自备资料.md', 'material-manual', '自备资料', serializeSourcesMd(manualSources))
    pushDoc('素材/联网采风.md', 'material-web', '联网采风', serializeSourcesMd(webSources))

    // 4. 卷纲/*.md
    const volumeMetaMap = new Map<number, string>()
    for (const v of planningStatus.volumes) {
      volumeMetaMap.set(v.volume, v.title)
    }
    for (const v of outlines.volumes) {
      if (!volumeMetaMap.has(v.volume)) volumeMetaMap.set(v.volume, v.title)
    }
    const sortedVolumes = [...volumeMetaMap.entries()].sort(([a], [b]) => a - b)
    const volumeContentMap = new Map(outlines.volumes.map(v => [v.volume, v.content]))
    for (const [volNo, volTitle] of sortedVolumes) {
      const folderName = formatVolumeFolder(volNo, volTitle)
      pushDoc(
        `卷纲/${folderName}.md`,
        'volume-outline',
        volTitle || `第 ${volNo} 卷`,
        volumeContentMap.get(volNo) ?? '',
        undefined,
        { volume: volNo }
      )
    }

    // 5. 章纲/第XX卷/第YY章.md
    const placementMap = new Map(planningStatus.chapterPlacements.map(p => [p.chapterId, p.volume]))
    const proseChapterMap = new Map(chapters.map(c => [c.id, c]))
    const outlineEntries = outlines.chapterOutlines ?? []
    const outlineDocMap = new Map(chapterOutlineDocs.map(d => [d.chapterId, d]))

    const seenOutlineIds = new Set<number>()
    for (const entry of outlineEntries) {
      seenOutlineIds.add(entry.chapterId)
      const volNo = entry.volume ?? placementMap.get(entry.chapterId) ?? 1
      const volFolder = formatVolumeFolder(volNo, volumeMetaMap.get(volNo))
      const chPos = proseChapterMap.get(entry.chapterId)?.position ?? entry.chapterId
      const chTitle = sanitizeSegment(entry.title || proseChapterMap.get(entry.chapterId)?.title || '未命名', '未命名')
      const docContent = outlineDocMap.get(entry.chapterId)?.content ?? ''
      pushDoc(
        `章纲/${volFolder}/第${pad2(chPos)}章-${chTitle}.md`,
        'chapter-outline',
        entry.title || chTitle,
        docContent,
        entry.revision,
        { volume: volNo, chapterId: entry.chapterId }
      )
    }
    for (const doc of chapterOutlineDocs) {
      if (seenOutlineIds.has(doc.chapterId)) continue
      const volNo = placementMap.get(doc.chapterId) ?? 1
      const volFolder = formatVolumeFolder(volNo, volumeMetaMap.get(volNo))
      const chPos = proseChapterMap.get(doc.chapterId)?.position ?? doc.chapterId
      const chTitle = sanitizeSegment(doc.title || proseChapterMap.get(doc.chapterId)?.title || '未命名', '未命名')
      pushDoc(
        `章纲/${volFolder}/第${pad2(chPos)}章-${chTitle}.md`,
        'chapter-outline',
        doc.title || chTitle,
        doc.content ?? '',
        undefined,
        { volume: volNo, chapterId: doc.chapterId }
      )
    }

    // 6. 正文/第XX卷/第YY章.md
    for (const ch of chapters) {
      const volNo = placementMap.get(ch.id) ?? 1
      const volFolder = formatVolumeFolder(volNo, volumeMetaMap.get(volNo))
      const chTitle = sanitizeSegment(ch.title || '未命名', '未命名')
      pushDoc(
        `正文/${volFolder}/第${pad2(ch.position)}章-${chTitle}.md`,
        'manuscript-prose',
        ch.title || `第 ${ch.position} 章`,
        ch.content ?? '',
        ch.revision,
        { volume: volNo, chapterId: ch.id }
      )
    }

    return results
  }
}
