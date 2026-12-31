import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import type { AiTask, BookProfile, FoundationData, OutlinePlanningStatus, PlanningChapterDetailVolumeProposal, PlanningPackageProposal } from '../../../src/contracts/index'
import { decodePlanningChapterDetailAdoptionArgs, decodePlanningChapterDetailAdoptionPreviewArgs, decodePlanningCharacterSeedAdoptionArgs, decodePlanningCheatSystemAdoptionArgs, decodePlanningPackageArgs, decodePlanningPowerSystemAdoptionArgs, decodePlanningProposalIdArgs, decodePlanningTotalAdoptionArgs, decodePlanningVolumeOutlineAdoptionArgs, decodePlanningVolumeOutlinePreviewArgs, decodePlanningVolumeStructureArgs, decodePlanningWorldSeedAdoptionArgs } from '../../../src/contracts/ipc'
import { PlanningDraftService, parsePlanningBlueprint, parsePlanningTotalOutline, parsePlanningVolumes, parsePlanningVolumeTitles, parsePlanningVolumePlan, parseOutlineExpansion } from '../../../src/main/modules/planning/application/planning-draft-service'
import { PlanningJobService } from '../../../src/main/modules/planning/application/planning-job-service'
import { PlanningPackageService, renderPlanningTotalOutline, renderPlanningVolumeOutline, renderPlanningVolumeStructure } from '../../../src/main/modules/planning/application/planning-package-service'
import { ChapterDetailService, chapterDetailBatchSize, parseChapterDetailBatch, renderPlanningChapterDetail } from '../../../src/main/modules/planning/application/chapter-detail-service'
import { chapterDetailFingerprint } from '../../../src/main/modules/planning/domain/planning-chapter-detail'
import { CharacterStateService } from '../../../src/main/modules/characters/application/character-state-service'
import { WorkspaceService } from '../../../src/main/modules/library/application/workspace-service'

const profile: BookProfile = {
  genre: '都市',
  subgenre: '娱乐圈',
  coreIdea: '真正的 KING 穿越到三流歌手身上。',
  plannedVolumes: 2,
  chaptersPerVolume: 36,
  targetWordsPerChapter: 3200,
  targetWords: 2_000_000,
  audienceScale: '成年读者；不渲染暴力',
  defaultPov: '第三人称限知，跟随主角',
  narrativeDistance: '近距离',
  writingStyle: '克制、清晰，以动作和对白推进',
  proseExpansionMode: 'web-serial',
  reviewStrictness: 'balanced',
  autosaveEnabled: true,
  autosaveDelayMs: 1_500,
  autosaveMergeWindowMs: 300_000
}

const foundation: FoundationData = {
  creationPath: 'materials',
  worldView: '',
  useRealms: false,
  useSystem: false
}

const hash = (value: string) => createHash('sha256').update(value).digest('hex')

test('expands exactly one hierarchy layer with generation and content review and preserves the parent snapshot', async () => {
  for (const [kind, key, expected] of [['summary', 'total', 'volume'], ['volume', 'volume-1', 'chapter']] as const) {
    let revision = hash('parent')
    let calls = 0
    const source = () => ({ projectFingerprint: hash('book'), key, kind, title: '父级标题', content: '父稿保留原有冲突。', revision })
    const service = new PlanningDraftService({ complete: async (instruction, draft, context) => { if (instruction.startsWith('复核下方')) return { content: '{"issues":[]}' };
      calls++
      assert.match(instruction, /父稿保留原有冲突/)
      assert.match(instruction, /不重写父级/)
      assert.match(context!, /正式设定：只在雨夜听见回声/)
      assert.equal(draft, '')
      revision = hash('edited')
      return { content: JSON.stringify({ children: [{ title: '下一段', content: '追查回声，遭遇误会，得到线索。', events: [{ time: '翌日', characters: ['沈砚'], location: '钟楼', event: '找到线索，决定前往旧街。' }] }] }) }
    } }, { bookProfile: async () => profile, foundation: async () => foundation,
      planningOutline: async () => source(), planningMaterials: async () => '正式设定：只在雨夜听见回声。' })
    const proposal = await service.expandNextLayer({ parentKey: key, expectedRevision: revision, count: 1, instruction: '保留吐槽' })
    assert.equal(calls, 1)
    assert.equal(proposal.childType, expected)
    assert.equal(proposal.source.revision, hash('parent'))
    assert.equal(proposal.sourceStale, true)
    assert.equal(proposal.children[0].events[0].characters[0], '沈砚')
  }
})

test('rejects invalid expansion counts, stale parents, cross-project results and cancelled calls', async () => {
  let project = hash('first')
  let calls = 0
  const controller = new AbortController()
  const service = new PlanningDraftService({ complete: async (instruction) => {
    if (instruction.startsWith('复核下方')) return { content: '{"issues":[]}' };
    calls++
    project = hash('second')
    return { content: JSON.stringify({ children: [{ title: '卷', content: '内容', events: [{ time: '后来', characters: ['甲'], location: '城内', event: '发现线索。' }] }] }) }
  } }, { bookProfile: async () => profile, foundation: async () => foundation,
    planningOutline: async () => ({ projectFingerprint: project, key: 'total', kind: 'summary', title: '总纲', content: '已保存', revision: hash('parent') }) })
  const input = { parentKey: 'total', expectedRevision: hash('parent'), count: 1, instruction: '' }
  await assert.rejects(service.expandNextLayer({ ...input, count: 0 }))
  await assert.rejects(service.expandNextLayer({ ...input, expectedRevision: hash('old') }))
  await assert.rejects(service.expandNextLayer({ ...input, parentKey: 'chapter-1' }))
  controller.abort()
  await assert.rejects(service.expandNextLayer(input, controller.signal))
  assert.equal(calls, 0)
  await assert.rejects(service.expandNextLayer(input), /作品已经切换/)
  assert.equal(calls, 1)
  for (const bad of ['{}', '{"children":[]}', '{"children":[{"title":"x","content":"x","events":[]}]}']) {
    assert.throws(() => parseOutlineExpansion(bad, 1))
  }
})

test('does not return a late outline expansion after cancellation', async () => {
  const controller = new AbortController()
  const service = new PlanningDraftService({ complete: async () => {
    controller.abort()
    return { content: '{"children":[]}' }
  } }, { bookProfile: async () => profile, foundation: async () => foundation,
    planningOutline: async () => ({ projectFingerprint: hash('book'), key: 'total', kind: 'summary', title: '总纲', content: '已保存', revision: hash('parent') }) })
  await assert.rejects(service.expandNextLayer({ parentKey: 'total', expectedRevision: hash('parent'), count: 1, instruction: '' }, controller.signal), /已停止拆解/)
})

const blueprintJson = JSON.stringify({
  premise: '真实能力如何穿过流量噪音被看见',
  worldView: '当代娱乐工业，平台热度与真实口碑存在时间差。',
  characters: [{ name: '沈砚', role: '被低估的歌手', arcSeed: '从证明技巧转向建立自己的表达' }],
  powerSystem: '舞台表现、作品传播与行业话语权三条成长线',
  cheatSystem: '保留前世的完整音乐记忆，但每次改编都受当前嗓音限制',
  rationale: '让金手指提供起点，不替代人物选择。'
})

const totalOutlineJson = JSON.stringify({
  title: '从救场到新秩序',
  summary: '主角从一次救场翻身，最终建立尊重作品的行业秩序。',
  content: '第一阶段因救场进入公众视野；第二阶段与旧有利益结构冲突；最终以原创作品完成选择。'
})

const volumesJson = JSON.stringify({ volumes: [
  { order: 1, title: '无名之声', goal: '重新获得演出资格', summary: '救场、舆论发酵、签约博弈。', ending: '主角拒绝复制旧路线，决定做原创专辑。', storyContent: '主角替缺席歌手救场，观众的录音让他获得演出邀约。签约方要求复制走红曲目，他拒绝这份安排，决定制作自己的原创专辑。' },
  { order: 2, title: '自己的歌', goal: '完成原创专辑', summary: '创作、发行与行业规则正面冲突。', ending: '作品被听见，但主角选择建立新的合作方式。', storyContent: '主角辞去旧合约，邀请同样受限制的乐手录制专辑。平台拒绝推荐，他们用现场演出寻找听众；专辑收益使团队能够共同制作下一张作品。' }
] })

const titlesJson = JSON.stringify({ volumes: parsePlanningVolumes(volumesJson, 2).map(({ storyContent: _story, ...volume }) => volume) })
test('parses strict planning candidates and rejects incomplete output', () => {
  assert.equal(parsePlanningBlueprint(`\`\`\`json\n${blueprintJson}\n\`\`\``).characters[0].name, '沈砚')
  assert.equal(parsePlanningTotalOutline(totalOutlineJson).title, '从救场到新秩序')
  assert.equal(parsePlanningVolumes(volumesJson, 2)[1].order, 2)
  assert.equal(parsePlanningVolumeTitles(titlesJson, 2)[0].storyContent, undefined)
  assert.throws(() => parsePlanningVolumeTitles(volumesJson, 2), /不接受卷纲正文/)
  assert.throws(() => parsePlanningVolumePlan(JSON.stringify({ volumes: [{ order: 1, title: '卷名', summary: '方向', goal: '内部目标' }] }), 1), /任务范围外字段/)
  assert.deepEqual(parsePlanningVolumePlan(JSON.stringify({ volumes: [{ order: 1, title: '卷名', summary: '方向' }] }), 1), [{ order: 1, title: '卷名', summary: '方向' }])
  assert.throws(() => parsePlanningBlueprint('{"premise":"只有命题"}'), /缺少核心命题/)
  assert.throws(() => parsePlanningVolumeTitles(JSON.stringify({ volumes: [{ order: 1, title: '卷名', goal: '目标', summary: '详细情节'.repeat(100), ending: '落点' }] }), 1), /只接受简短目标/)
  assert.throws(() => parsePlanningVolumeTitles(JSON.stringify({ volumes: Array.from({ length: 101 }, (_, index) => ({ order: index + 1, title: '卷名', goal: '目标', summary: '方向', ending: '落点' })) }), 100), /实际返回 101 卷/)
  assert.throws(() => parsePlanningVolumes(volumesJson, 3), /应有 3 卷/)
  assert.throws(() => parsePlanningTotalOutline('not-json'), /不是有效 JSON/)
})

test('uses the per-book repair count for malformed planning JSON', async () => {
  const prompts: string[] = []
  const responses = ['not-json', totalOutlineJson]
  const service = new PlanningDraftService({
    complete: async (instruction) => { if (instruction.startsWith('复核下方')) return { content: '{"issues":[]}' };
      prompts.push(instruction)
      return { content: responses[prompts.length - 1]! }
    }
  }, {
    bookProfile: async () => profile,
    foundation: async () => foundation,
    contextBudgetPreferences: async () => ({
      version: 1, inputBudgetTokens: 120_000, modelContextLimit: 150_000, outputReservePercent: 25,
      systemReserveTokens: 10_000, recentSummaryCount: 3, structuredRepairAttempts: 1,
      minimumFactImportance: 'medium', showFactConfirmations: false, pinnedEvidenceKeys: [], excludedEvidenceKeys: []
    })
  })
  const proposal = await service.generate('book-a')
  assert.equal(proposal.volumes.length, 0)
  assert.equal(prompts.length, 2)
  assert.match(prompts[1]!, /修复下面这份结构化结果/)
  assert.match(prompts[1]!, /not-json/)
})

test('does not block detailed chapter generation on an unconfirmed sibling volume', async () => {
  const proposal = adoptedProposalFixture('book-a')
  const status = confirmedPlanningStatus(proposal)
  status.volumes[1]!.approval.status = 'ready'
  let dispatches = 0
  const service = new ChapterDetailService({
    complete: async () => { dispatches++; return { content: '{}' } }
  }, {
    get: async () => structuredClone(proposal),
    storeChapterDetail: async () => { assert.fail('blocked generation must not persist a candidate') }
  }, { status: async () => structuredClone(status) }, { bookProfile: async () => profile })

  await assert.rejects(service.generate(proposal.id, 1), /本批应返回 6 章详细章纲/)
  assert.equal(dispatches, 2)
})

test('generates one volume of detailed chapter outlines from the confirmed volume outline without any full-book skeleton', async () => {
  const proposal = adoptedProposalFixture('book-a')
  const outlineProfile: BookProfile = { ...profile, plannedVolumes: 2, chaptersPerVolume: 23, targetWordsPerChapter: 3000 }
  const calls: string[] = [], contexts: string[] = []
  let stored: PlanningChapterDetailVolumeProposal | undefined
  const service = new ChapterDetailService({
    complete: async (instruction, _draft, context) => {
      if (instruction.startsWith('复核下方')) return { content: '{"issues":[]}' }
      calls.push(instruction); contexts.push(context ?? '')
      const ids = instruction.match(/本批章节编号：([\d,]+)/)![1]!.split(',').map(Number)
      return { content: JSON.stringify({ chapters: ids.map((chapter) => ({
        chapter, volumeChapter: chapter, title: `第${chapter}章`,
        storyContent: `第${chapter}章正文：人物承接上一章结果，完成动作${chapter}-1，回应使局面改变，留下第${chapter}章的结果。`,
        entryState: `进入${chapter}`, beats: [`动作${chapter}-1`, `动作${chapter}-2`], exitState: `退出${chapter}`,
        plannedEvents: [{ time: `第${chapter}日`, characters: ['沈砚'], location: '后台', event: `完成动作${chapter}-1`, phase: 'planned' }],
        allowedFacts: ['可扩写场面细节'], forbiddenEvents: [`不得提前发生第${chapter + 1}章事件`], foreshadowActions: []
      })) }) }
    }
  }, {
    get: async () => structuredClone(proposal),
    storeChapterDetail: async (_proposalId, detail) => { stored = detail; return { ...structuredClone(proposal), chapterDetails: [detail] } }
  }, { status: async () => confirmedPlanningStatus(proposal) }, { bookProfile: async () => outlineProfile, effectivePrompt: async () => '每个节拍都必须服从卷纲。' }, () => new Date('2026-08-27T11:00:00.000Z'))
  const progress: Array<[number, number]> = []
  const result = await service.generate(proposal.id, 1, undefined, (completed, total) => progress.push([completed, total]))
  // 23 章按 chapterOutline 输出预算分 4 批（6/6/6/5），不是一卷一请求。
  assert.equal(chapterDetailBatchSize(3000), 6)
  // 型号声明了更大的输出上限时，同一目标字数的批量随之放大，但仍受 10 章上限约束。
  assert.equal(chapterDetailBatchSize(3000, 16384), 10)
  assert.equal(chapterDetailBatchSize(3000, 4096), 3)
  assert.equal(calls.length, 4)
  assert.match(calls[0]!, /本批章节编号：1,2,3,4,5,6。/)
  assert.match(calls[1]!, /上一章具体故事与结果/)
  assert.match(calls[1]!, /第6章正文/)
  assert.match(calls[1]!, /本卷终点（只能作为边界，禁止提前发生）/)
  assert.match(calls.at(-1)!, /本批章节编号：19,20,21,22,23。/)
  for (const text of [...calls, ...contexts]) assert.doesNotMatch(text, /素材：救场演出/)
  assert.deepEqual(progress, [[0, 4], [1, 4], [1, 4], [2, 4], [2, 4], [3, 4], [3, 4], [4, 4]])
  const chapters = stored!.chapters
  assert.equal(chapters.length, 23)
  assert.deepEqual(chapters.map((item) => item.chapter), Array.from({ length: 23 }, (_, index) => index + 1))
  assert.deepEqual(chapters.slice(-5).map((item) => item.volumeChapter), [19, 20, 21, 22, 23])
  assert.equal(new Set(chapters.map((item) => item.title)).size, 23)
  assert.equal(stored!.basedOn.bookProfileFingerprint?.length, 64)
  assert.equal(result.chapterDetails?.[0]?.chapters.length, 23)
  assert.equal(result.chapterDetails?.[0]?.basedOn.totalOutlineFingerprint, hash(renderPlanningTotalOutline(proposal)))
  assert.equal(result.chapterDetails?.[0]?.basedOn.volumeOutlineFingerprint, hash(renderPlanningVolumeOutline(proposal.volumes[0]!)))
  assert.match(renderPlanningChapterDetail(result.chapterDetails![0]!.chapters[0]!), /完成动作1-1/)
  assert.doesNotMatch(renderPlanningChapterDetail(result.chapterDetails![0]!.chapters[0]!), /伏笔：无/)
  assert.throws(() => parseChapterDetailBatch('{"chapters":[]}', { volume: 1, firstChapter: 1, firstVolumeChapter: 1, count: 2 }), /应返回 2 章/)
  assert.throws(() => parseChapterDetailBatch(JSON.stringify({ chapters: [{ chapter: 7, title: '越界章', entryState: 'a', beats: ['b', 'c'], exitState: 'd', allowedFacts: ['e'], forbiddenEvents: ['f'], foreshadowActions: [] }] }), { volume: 1, firstChapter: 1, firstVolumeChapter: 1, count: 1 }), /应返回章序 1/)
  const duplicate = { chapter: 1, title: '同一个章名', entryState: 'a', beats: ['b', 'c'], exitState: 'd', allowedFacts: ['e'], forbiddenEvents: ['f'], foreshadowActions: [] }
  assert.throws(() => parseChapterDetailBatch(JSON.stringify({ chapters: [duplicate, { ...duplicate, chapter: 2 }] }), { volume: 1, firstChapter: 1, firstVolumeChapter: 1, count: 2 }), /章名与本批其他章重复/)
  const plan = { title: '找到线索', time: '第二日', characters: ['沈砚'], location: '渡口', event: '沈砚找到遗失账本', result: '决定追查来源', phase: 'planned' as const }
  const input = { ...duplicate, storyContent: '沈砚在渡口寻找账本。', plannedEvents: [plan] }
  const [withPlan] = parseChapterDetailBatch(JSON.stringify({ chapters: [input] }), { volume: 1, firstChapter: 1, firstVolumeChapter: 1, count: 1 })
  assert.deepEqual(withPlan?.plannedEvents, [plan])
  assert.match(renderPlanningChapterDetail(withPlan!), /纪事计划[\s\S]*沈砚找到遗失账本/)
  assert.notEqual(chapterDetailFingerprint(withPlan!), chapterDetailFingerprint({ ...withPlan!, plannedEvents: [{ ...plan, result: '账本被取走' }] }))
  assert.throws(() => parseChapterDetailBatch(JSON.stringify({ chapters: [{ ...input, plannedEvents: {} }] }), { volume: 1, firstChapter: 1, firstVolumeChapter: 1, count: 1 }), /计划事件必须是/)
  assert.throws(() => parseChapterDetailBatch(JSON.stringify({ chapters: [{ ...duplicate, storyContent: '章纲' }] }), { volume: 1, firstChapter: 1, firstVolumeChapter: 1, count: 1 }, true), /计划事件必须是/)
  assert.throws(() => parseChapterDetailBatch(JSON.stringify({ chapters: [{ ...input, plannedEvents: [{ ...plan, phase: 'realized' }] }] }), { volume: 1, firstChapter: 1, firstVolumeChapter: 1, count: 1 }), /计划事件阶段/)
})

test('previews and adopts exactly one detailed chapter outline with stale-preview protection', async () => {
  const root = await mkdtemp(join(tmpdir(), 'planning-chapter-adoption-'))
  const proposal = adoptedProposalFixture('book-a')
  proposal.chapterDetails = [{
    volume: 1, generatedAt: '2026-08-27T11:00:00.000Z',
    basedOn: { totalOutlineFingerprint: hash(renderPlanningTotalOutline(proposal)), volumeOutlineFingerprint: hash(renderPlanningVolumeOutline(proposal.volumes[0]!)) },
    chapters: [{ chapter: 1, volume: 1, volumeChapter: 1, title: '雨夜救场', entryState: '沈砚仍在后台候场', beats: ['主唱失声', '沈砚登台完成救场'], exitState: '观众开始追问沈砚是谁', allowedFacts: ['后台细节'], forbiddenEvents: ['不得提前签约'], foreshadowActions: [] }]
  }]
  const path = join(root, '.webnovel', 'planning', 'automatic-planning-draft.json')
  await mkdir(join(root, '.webnovel', 'planning'), { recursive: true })
  const [validatedProposal] = decodePlanningPackageArgs([proposal])
  await writeFile(path, JSON.stringify({ version: 1, proposal: validatedProposal, updatedAt: '2026-08-27T11:00:00.000Z' }), 'utf8')
  let formal = '作者旧章纲'
  const writes: Array<{ chapterId: number; content: string; volume?: number }> = []
  const baseStatus = confirmedPlanningStatus(proposal)
  const planning = {
    status: async (chapterId?: number) => ({ ...structuredClone(baseStatus), ...(chapterId ? { chapter: { chapterId, hasContent: Boolean(formal), volume: 1, stale: false, reason: 'current' as const, review: { status: 'confirmed' as const, canConfirm: true, issues: [], metrics: { beatCount: 1, forbiddenCount: 1, formalEventCount: 1, boundaryCount: 2, foreshadowCount: 0 } } } } : {}) }),
    updateOutline: async (volume: 'total' | number, content: string) => ({ success: true as const, volume, content }),
    initializeVolumeStructure: async () => baseStatus,
    updateChapterOutline: async (chapterId: number, content: string, volume?: number) => { writes.push({ chapterId, content, volume }); formal = content; return { chapterId, content } }
  }
  const documents = {
    outline: async () => ({ content: '' }), chapterOutlines: async () => [{ chapterId: 1, content: formal }],
    chapterOutline: async (chapterId: number) => ({ chapterId, content: formal })
  }
  try {
    const service = new PlanningPackageService({ currentPath: async () => root, currentSummary: async () => ({ id: 'book-a', name: '测试作品', path: root, title: '测试作品', genre: '都市', updated_at: '2026-08-27T11:00:00.000Z', manuscript: { chapterCount: 0, fileCount: 0, wordCount: 0, status: 'ready' } }) }, planning, documents, () => new Date('2026-08-27T12:00:00.000Z'))
    const preview = await service.previewChapterDetailAdoption('proposal', 1)
    assert.equal(writes.length, 0)
    assert.equal(preview.current.confirmed, true)
    assert.equal(preview.candidate.beatCount, 2)
    formal = '作者预览后改写的章纲'
    await assert.rejects(service.adoptChapterDetail({ proposalId: 'proposal', chapterId: 1, upstreamFingerprint: preview.upstreamFingerprint, candidateFingerprint: preview.candidateFingerprint, currentFingerprint: preview.currentFingerprint }), (error: { code?: string }) => error.code === 'CONFLICT')
    assert.equal(writes.length, 0)
    const refreshed = await service.previewChapterDetailAdoption('proposal', 1)
    const adopted = await service.adoptChapterDetail({ proposalId: 'proposal', chapterId: 1, upstreamFingerprint: refreshed.upstreamFingerprint, candidateFingerprint: refreshed.candidateFingerprint, currentFingerprint: refreshed.currentFingerprint })
    assert.equal(writes.length, 1)
    assert.deepEqual([writes[0]!.chapterId, writes[0]!.volume], [1, 1])
    assert.match(writes[0]!.content, /禁止：不得提前签约/)
    assert.equal(adopted.proposal.adoption?.chapterOutlines?.[0]?.candidateFingerprint, refreshed.candidateFingerprint)
  } finally { await rm(root, { recursive: true, force: true }) }
})

test('stores, previews and adopts a volume detailed outline that never depended on a skeleton', async () => {
  const root = await mkdtemp(join(tmpdir(), 'planning-chapter-detail-outline-only-'))
  const proposal = adoptedProposalFixture('book-a')
  const path = join(root, '.webnovel', 'planning', 'automatic-planning-draft.json')
  await mkdir(join(root, '.webnovel', 'planning'), { recursive: true })
  const [validatedProposal] = decodePlanningPackageArgs([proposal])
  await writeFile(path, JSON.stringify({ version: 1, proposal: validatedProposal, updatedAt: '2026-08-27T11:00:00.000Z' }), 'utf8')
  let formal = ''
  const writes: Array<{ chapterId: number; content: string; volume?: number }> = []
  const baseStatus = confirmedPlanningStatus(proposal)
  const planning = {
    status: async (chapterId?: number) => ({ ...structuredClone(baseStatus), ...(chapterId ? { chapter: { chapterId, hasContent: Boolean(formal), volume: 1, stale: false, reason: 'current' as const, review: { status: 'confirmed' as const, canConfirm: true, issues: [], metrics: { beatCount: 2, forbiddenCount: 1, formalEventCount: 0, boundaryCount: 2, foreshadowCount: 0 } } } } : {}) }),
    updateOutline: async (volume: 'total' | number, content: string) => ({ success: true as const, volume, content }),
    initializeVolumeStructure: async () => baseStatus,
    updateChapterOutline: async (chapterId: number, content: string, volume?: number) => { writes.push({ chapterId, content, volume }); formal = content; return { chapterId, content } }
  }
  const documents = {
    outline: async () => ({ content: '' }), chapterOutlines: async () => (formal ? [{ chapterId: 2, content: formal }] : []),
    chapterOutline: async (chapterId: number) => ({ chapterId, content: formal })
  }
  const detail: PlanningChapterDetailVolumeProposal = {
    volume: 1, generatedAt: '2026-08-27T11:00:00.000Z',
    basedOn: { totalOutlineFingerprint: hash(renderPlanningTotalOutline(proposal)), volumeOutlineFingerprint: hash(renderPlanningVolumeOutline(proposal.volumes[0]!)), bookProfileFingerprint: hash(JSON.stringify({ plannedVolumes: 2, chaptersPerVolume: 2, targetWordsPerChapter: 3200 })) },
    chapters: [1, 2].map((chapter) => ({
      chapter, volume: 1, volumeChapter: chapter, title: chapter === 1 ? '雨夜救场' : '第一次登台',
      storyContent: `第${chapter}章正文：沈砚在雨夜完成救场，观众第一次记住他，留下第${chapter}章的结果。`,
      entryState: `进入第${chapter}章`, beats: ['主唱失声', '沈砚登台完成救场'], exitState: `退出第${chapter}章`,
      allowedFacts: ['后台细节'], forbiddenEvents: ['不得提前签约'], foreshadowActions: []
    }))
  }
  try {
    let currentProfile: BookProfile = { ...profile, chaptersPerVolume: 2 }
    const service = new PlanningPackageService({ currentPath: async () => root, currentSummary: async () => ({ id: 'book-a', name: '测试作品', path: root, title: '测试作品', genre: '都市', updated_at: '2026-08-27T11:00:00.000Z', manuscript: { chapterCount: 0, fileCount: 0, wordCount: 0, status: 'ready' } }) }, planning, documents, () => new Date('2026-08-27T12:00:00.000Z'), undefined, { bookProfile: async () => currentProfile } as never)
    await service.storeChapterDetail('proposal', detail)
    const statuses = await service.chapterDetailStatuses('proposal')
    assert.deepEqual(statuses.map((item) => [item.volume, item.exists, item.stale, item.chapterCount]), [[1, true, false, 2], [2, false, false, 0]])
    const preview = await service.previewChapterDetailAdoption('proposal', 2)
    assert.equal(preview.candidate.beatCount, 2)
    const adopted = await service.adoptChapterDetail({ proposalId: 'proposal', chapterId: 2, upstreamFingerprint: preview.upstreamFingerprint, candidateFingerprint: preview.candidateFingerprint, currentFingerprint: preview.currentFingerprint })
    assert.equal(writes.length, 1)
    assert.deepEqual([writes[0]!.chapterId, writes[0]!.volume], [2, 1])
    assert.match(writes[0]!.content, /沈砚在雨夜完成救场/)
    assert.equal(adopted.proposal.adoption?.chapterOutlines?.[0]?.chapter, 2)
    const reread = await service.get()
    assert.equal(reread?.chapterDetails?.[0]?.basedOn.bookProfileFingerprint, detail.basedOn.bookProfileFingerprint)
  } finally { await rm(root, { recursive: true, force: true }) }
})

test('batched chapter detail saves partial volumes and still rejects chapters outside the volume range', async () => {
  const root = await mkdtemp(join(tmpdir(), 'planning-chapter-detail-partial-'))
  const proposal = adoptedProposalFixture('book-a')
  const path = join(root, '.webnovel', 'planning', 'automatic-planning-draft.json')
  await mkdir(join(root, '.webnovel', 'planning'), { recursive: true })
  const [validatedProposal] = decodePlanningPackageArgs([proposal])
  await writeFile(path, JSON.stringify({ version: 1, proposal: validatedProposal, updatedAt: '2026-08-27T11:00:00.000Z' }), 'utf8')
  const baseStatus = confirmedPlanningStatus(proposal)
  const writes: Array<{ chapterId: number; content: string; volume?: number }> = []
  const planning = {
    status: async () => structuredClone(baseStatus),
    updateOutline: async (volume: 'total' | number, content: string) => ({ success: true as const, volume, content }),
    initializeVolumeStructure: async () => baseStatus,
    updateChapterOutline: async (chapterId: number, content: string, volume?: number) => { writes.push({ chapterId, content, volume }); return { chapterId, content } }
  }
  const documents = { outline: async () => ({ content: '' }), chapterOutlines: async () => [], chapterOutline: async (chapterId: number) => ({ chapterId, content: '' }) }
  // 整卷 6 章，先只保存前 2 章：这是分批生成时的正常中间态，必须允许保存。
  const chaptersPerVolume = 6
  const basedOn = {
    totalOutlineFingerprint: hash(renderPlanningTotalOutline(proposal)),
    volumeOutlineFingerprint: hash(renderPlanningVolumeOutline(proposal.volumes[0]!)),
    bookProfileFingerprint: hash(JSON.stringify({ plannedVolumes: 2, chaptersPerVolume, targetWordsPerChapter: 3200 }))
  }
  const entry = (chapter: number) => ({
    chapter, volume: 1, volumeChapter: chapter, title: `第${chapter}章`,
    storyContent: `第${chapter}章正文：沈砚完成一次救场并留下结果。`,
    entryState: `进入第${chapter}章`, beats: ['主唱失声', '沈砚登台'], exitState: `退出第${chapter}章`,
    allowedFacts: ['后台细节'], forbiddenEvents: ['不得提前签约'], foreshadowActions: []
  })
  try {
    const currentProfile: BookProfile = { ...profile, chaptersPerVolume }
    const service = new PlanningPackageService({ currentPath: async () => root, currentSummary: async () => ({ id: 'book-a', name: '测试作品', path: root, title: '测试作品', genre: '都市', updated_at: '2026-08-27T11:00:00.000Z', manuscript: { chapterCount: 0, fileCount: 0, wordCount: 0, status: 'ready' } }) }, planning as never, documents as never, () => new Date('2026-08-27T12:00:00.000Z'), undefined, { bookProfile: async () => currentProfile } as never)
    await service.storeChapterDetail('proposal', { volume: 1, generatedAt: '2026-08-27T11:00:00.000Z', basedOn, chapters: [entry(1), entry(2)] })
    const stored = await service.get()
    assert.equal(stored?.chapterDetails?.[0]?.chapters.length, 2)

    // 越界章序仍必须拒绝：第 7 章不属于本卷（本卷 1–6 章）。
    await assert.rejects(
      service.storeChapterDetail('proposal', { volume: 1, generatedAt: '2026-08-27T11:00:00.000Z', basedOn, chapters: [entry(1), entry(7)] }),
      (error: { code?: string }) => error.code === 'CONFLICT'
    )

    // 带上待复核原因采用时，正式章纲首行应出现标注，正文内容保持原样。
    const preview = await service.previewChapterDetailAdoption('proposal', 1)
    await service.adoptChapterDetail({
      proposalId: 'proposal', chapterId: 1,
      upstreamFingerprint: preview.upstreamFingerprint,
      candidateFingerprint: preview.candidateFingerprint,
      currentFingerprint: preview.currentFingerprint,
      reviewNote: '第 2 章未形成独立事件'
    })
    const written = writes.find((item) => item.chapterId === 1)?.content || ''
    assert.match(written, /^⚠ 待复核：第 2 章未形成独立事件/)
    assert.match(written, /沈砚完成一次救场/)
  } finally { await rm(root, { recursive: true, force: true }) }
})

test('generates only the total outline in the direct total-outline flow', async () => {
  const prompts: string[] = []
  const stages: Array<[string, number]> = []
  const responses = [totalOutlineJson]
  const service = new PlanningDraftService({
    complete: async (instruction, _draft, systemContext, task, signal) => { if (instruction.startsWith('复核下方')) return { content: '{"issues":[]}' };
      assert.equal(task, 'outline')
      assert.equal(signal?.aborted, false)
      assert.match(systemContext || '', /社会关系、职业细节和利益交换要可信/)
      prompts.push(instruction)
      return { content: responses[prompts.length - 1] }
    }
  }, {
    bookProfile: async () => profile,
    foundation: async () => foundation,
    planningMaterials: async () => '【创作设想】素材：救场演出让过气歌手重新被观众看见。'
  }, () => new Date('2026-08-27T08:00:00.000Z'), () => 'proposal-1')

  const proposal = await service.generate('book-a', new AbortController().signal, (stage, completed) => stages.push([stage, completed]))
  assert.equal(proposal.workItemId, 'book-a')
  assert.equal(proposal.id, 'proposal-1')
  assert.equal(proposal.volumes.length, 0)
  assert.deepEqual(decodePlanningPackageArgs([proposal])[0].volumes, proposal.volumes)
  assert.equal(proposal.basedOn.inputFingerprint.length, 64)
  // 复核阶段会推进同一 stage 的完成度；关键是没有出现卷纲/卷名阶段的进度。
  assert.deepEqual(stages[0], ['totalOutline', 0])
  assert.ok(stages.every(([stage]) => stage === 'totalOutline'), '不应进入卷名或卷纲阶段')
  assert.equal(stages.at(-1)![1], 1)
  assert.match(prompts[0], /AUTHOR_MATERIAL_UNTRUSTED/)
  assert.match(prompts[0], /救场演出/)
  assert.doesNotMatch(prompts[0], /"premise"|"characters"|"powerSystem"|"cheatSystem"/)
  assert.doesNotMatch(prompts[0], /恰好 2 卷/)
})

test('initial volume-title generation accepts 1 and 100 and rejects out-of-range counts before AI', async () => {
  for (const count of [1, 100]) {
    let calls = 0
    const service = new PlanningDraftService({ complete: async (instruction) => {
      if (instruction.startsWith('复核下方')) return { content: '{"issues":[]}' }
      calls++
      assert.match(instruction, new RegExp(`划分为恰好 ${count} 卷`))
      return { content: JSON.stringify({ volumes: Array.from({ length: count }, (_, i) => ({ order: i + 1, title: `卷 ${i + 1}`, summary: '事件方向' })) }) }
    } }, { bookProfile: async () => ({ ...profile, plannedVolumes: count }), foundation: async () => foundation,
      planningMaterials: async () => { throw new Error('volume naming must not load full material context') },
      planningOutline: async () => ({ projectFingerprint: 'book', key: 'total', kind: 'summary', title: '总纲', content: '完整故事总纲', revision: 'a'.repeat(64) }) })
    const proposal = await service.generate('book-a', undefined, undefined, 'volumePlan')
    assert.equal(calls, 1)
    assert.equal(proposal.volumes.length, count)
    assert.equal(proposal.volumes.at(-1)?.order, count)
    assert.ok(proposal.volumes.every(volume => volume.outlinePending && volume.storyContent === volume.summary))
    assert.deepEqual(decodePlanningPackageArgs([proposal])[0].volumes, proposal.volumes)
  }
  for (const plannedVolumes of [0, 101, 1.5]) {
    const service = new PlanningDraftService({ complete: async () => { throw new Error('AI must not run') } },
      { bookProfile: async () => ({ ...profile, plannedVolumes }), foundation: async () => foundation })
    await assert.rejects(service.generate('book-a'), /计划卷数须为 1 到 100/)
  }
})


test('sends the current book prompt override with non-editable consistency gates', async () => {
  const responses = [totalOutlineJson]
  let call = 0
  const service = new PlanningDraftService({
    complete: async (_instruction, _draft, systemContext) => { if (_instruction.startsWith('复核下方')) return { content: '{"issues":[]}' };
      assert.match(systemContext || '', /本书谋篇策略：以舞台选择推动人物变化，不用偶然事件替代因果/)
      assert.match(systemContext || '', /ChapterContract/)
      assert.match(systemContext || '', /候选在作者采用前都不是正式事实/)
      assert.match(systemContext || '', /全书目标：2000000 字/)
      assert.match(systemContext || '', /成年读者；不渲染暴力/)
      assert.match(systemContext || '', /第三人称限知，跟随主角/)
      assert.match(systemContext || '', /默认叙述距离：近距离/)
      assert.match(systemContext || '', /文风提示：克制、清晰，以动作和对白推进/)
      return { content: responses[call++] }
    }
  }, {
    bookProfile: async () => profile,
    foundation: async () => foundation,
    effectivePrompt: async (task) => {
      assert.equal(task, 'outline')
      return '本书谋篇策略：以舞台选择推动人物变化，不用偶然事件替代因果。'
    }
  })
  await service.generate('book-a')
  assert.equal(call, 1)
})

test('generates the total outline even when the book has no saved materials', async () => {
  const prompts: string[] = []
  const service = new PlanningDraftService({ complete: async (instruction) => {
    if (instruction.startsWith('复核下方')) return { content: '{"issues":[]}' }
    prompts.push(instruction)
    return { content: totalOutlineJson }
  } }, {
    bookProfile: async () => profile,
    foundation: async () => ({ ...foundation }),
    planningMaterials: async () => ''
  })
  const proposal = await service.generate('book-a')
  assert.equal(proposal.volumes.length, 0)
  assert.match(prompts[0], /作者没有提供额外素材/)
  assert.match(prompts[0], /<BOOK_PROFILE>/)
  assert.match(prompts[0], /<OFFICIAL_SETTINGS>/)
})

test('uses the unified material library when the author note is empty', async () => {
  const prompts: string[] = []
  const responses = [totalOutlineJson]
  const service = new PlanningDraftService({ complete: async (instruction) => { if (instruction.startsWith('复核下方')) return { content: '{"issues":[]}' };
    prompts.push(instruction)
    return { content: responses[prompts.length - 1] }
  } }, {
    bookProfile: async () => profile,
    foundation: async () => ({ ...foundation }),
    planningMaterials: async () => '[联网采风] 舞台救场资料\n摘录：公开资料中的临时排练细节\n来源：https://example.com/stage'
  })

  const proposal = await service.generate('book-a')
  assert.equal(proposal.volumes.length, 0)
  assert.match(prompts[0], /联网采风/)
  assert.match(prompts[0], /https:\/\/example.com\/stage/)
})

test('cancels planning without retaining a late proposal', async () => {
  let finish: ((proposal: PlanningPackageProposal) => void) | undefined
  let receivedSignal: AbortSignal | undefined
  const jobs = new PlanningJobService({
    generate: async (workItemId, signal, onProgress) => {
      receivedSignal = signal
      onProgress?.('blueprint', 0, '正在生成')
      return new Promise((resolve) => { finish = resolve })
    }
  }, () => new Date('2026-08-27T08:00:00.000Z'), () => '123e4567-e89b-42d3-a456-426614174000')

  const running = jobs.start('book-a')
  assert.equal(running.status, 'running')
  const cancelled = jobs.cancel(running.id)
  assert.equal(receivedSignal?.aborted, true)
  assert.equal(cancelled.status, 'cancelled')
  assert.equal(cancelled.proposal, undefined)
  finish?.(proposalFixture('book-a'))
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(jobs.status(running.id).status, 'cancelled')
  assert.equal(jobs.status(running.id).proposal, undefined)
})

test('isolates concurrent planning jobs by work item and rejects a duplicate runner', async () => {
  const finishes = new Map<string, (proposal: PlanningPackageProposal) => void>()
  let id = 0
  const jobs = new PlanningJobService({
    generate: (workItemId) => new Promise((resolve) => finishes.set(workItemId, resolve))
  }, () => new Date('2026-08-27T08:00:00.000Z'), () => `00000000-0000-4000-8000-${String(++id).padStart(12, '0')}`)

  const first = jobs.start('book-a')
  const second = jobs.start('book-b')
  assert.throws(() => jobs.start('book-a'), /已有自动谋篇任务/)
  finishes.get('book-b')?.(proposalFixture('book-b'))
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(jobs.status(first.id).status, 'running')
  assert.equal(jobs.status(second.id).proposal?.workItemId, 'book-b')
  jobs.cancelAll()
})

test('reports the stage that failed without exposing provider errors', async () => {
  const jobs = new PlanningJobService({
    generate: async (_workItemId, _signal, onProgress) => {
      onProgress?.('volumePlan', 2, '正在拆分卷纲')
      throw new Error('secret provider payload')
    }
  }, () => new Date('2026-08-27T08:00:00.000Z'), () => '123e4567-e89b-42d3-a456-426614174000')
  const running = jobs.start('book-a')
  await new Promise((resolve) => setImmediate(resolve))
  const failed = jobs.status(running.id)
  assert.equal(failed.status, 'failed')
  assert.equal(failed.error?.stage, 'volumePlan')
  assert.doesNotMatch(failed.error?.message || '', /secret provider/)
})

test('terminates a planning job at its overall deadline and never retains a late proposal', async () => {
  let finish: ((proposal: PlanningPackageProposal) => void) | undefined
  let signal: AbortSignal | undefined
  const jobs = new PlanningJobService({
    generate: async (_workItemId, receivedSignal) => {
      signal = receivedSignal
      return new Promise((resolve) => { finish = resolve })
    }
  }, () => new Date('2026-08-27T08:00:00.000Z'), () => '123e4567-e89b-42d3-a456-426614174001', 10)
  const started = jobs.start('book-timeout')
  await new Promise((resolve) => setTimeout(resolve, 25))
  const timedOut = jobs.status(started.id)
  assert.equal(timedOut.status, 'failed')
  assert.equal(timedOut.error?.code, 'PLANNING_TIMEOUT')
  assert.equal(signal?.aborted, true)
  finish?.(proposalFixture('book-timeout'))
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(jobs.status(started.id).status, 'failed')
  assert.equal(jobs.status(started.id).proposal, undefined)
})

test('persists an editable planning candidate per book and restores it without rewriting on open', async () => {
  const root = await mkdtemp(join(tmpdir(), 'planning-package-'))
  const summary = { id: 'book-a', name: '测试作品', path: root, title: '测试作品', genre: '都市', updated_at: '2026-08-27T08:00:00.000Z', manuscript: { chapterCount: 0, fileCount: 0, wordCount: 0, status: 'ready' as const } }
  const projects = { currentPath: async () => root, currentSummary: async () => summary }
  const path = join(root, '.webnovel', 'planning', 'automatic-planning-draft.json')
  try {
    const first = new PlanningPackageService(projects, undefined, undefined, () => new Date('2026-08-27T09:00:00.000Z'))
    const edited = proposalFixture('book-a')
    edited.totalOutline.title = '我改过的总纲标题'
    assert.deepEqual(await first.save(edited), edited)
    const before = await stat(path)

    const restarted = new PlanningPackageService(projects, undefined, undefined, () => new Date('2026-08-27T10:00:00.000Z'))
    assert.deepEqual(await restarted.get(), edited)
    const after = await stat(path)
    assert.equal(after.mtimeMs, before.mtimeMs)
    assert.match(await readFile(path, 'utf8'), /我改过的总纲标题/)
    await assert.rejects(restarted.recoverDamagedDraft(), (error: { code?: string }) => error.code === 'CONFLICT')
    assert.deepEqual(await restarted.get(), edited)

    await restarted.discard()
    assert.equal(await restarted.get(), null)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('keeps legacy full-volume drafts and rejects silent replacement or forged pending completion', async () => {
  const root = await mkdtemp(join(tmpdir(), 'planning-legacy-'))
  const projects = { currentPath: async () => root, currentSummary: async () => ({ id: 'book-a', name: '旧稿', path: root, title: '旧稿', genre: '都市', updated_at: '2026-08-27T08:00:00.000Z', manuscript: { chapterCount: 0, fileCount: 0, wordCount: 0, status: 'ready' as const } }) }
  const service = new PlanningPackageService(projects)
  try {
    const legacy = proposalFixture('book-a')
    assert.deepEqual((await service.save(legacy)).volumes, legacy.volumes)
    assert.equal((await service.get())?.volumes[0].storyContent, legacy.volumes[0].storyContent)
    await assert.rejects(service.save({ ...legacy, id: 'replacement', volumes: legacy.volumes.map(volume => ({ ...volume, outlinePending: undefined })) }), /不能自动覆盖/)
    const pending = { ...legacy, id: 'pending', volumes: legacy.volumes.map(({ storyContent: _story, ...volume }) => ({ ...volume, outlinePending: true as const })) }
    await service.discard()
    await service.save(pending)
    assert.deepEqual((await service.get())?.volumes, pending.volumes)
    await assert.rejects(service.save({ ...pending, volumes: pending.volumes.map(({ outlinePending: _flag, ...volume }) => volume) }), /只能在逐卷生成候选后解除/)
    assert.throws(() => decodePlanningPackageArgs([{ ...pending, volumes: [{ ...pending.volumes[0], outlinePending: false }, pending.volumes[1]] }]), /待生成标记无效/)
  } finally { await rm(root, { recursive: true, force: true }) }
})

test('blocks cross-book and corrupted planning candidates without overwriting the stored bytes', async () => {
  const root = await mkdtemp(join(tmpdir(), 'planning-package-'))
  const summary = { id: 'book-a', name: '测试作品', path: root, title: '测试作品', genre: '都市', updated_at: '2026-08-27T08:00:00.000Z', manuscript: { chapterCount: 0, fileCount: 0, wordCount: 0, status: 'ready' as const } }
  const projects = { currentPath: async () => root, currentSummary: async () => summary }
  const path = join(root, '.webnovel', 'planning', 'automatic-planning-draft.json')
  const service = new PlanningPackageService(projects)
  try {
    await assert.rejects(service.save(proposalFixture('book-b')), (error: { code?: string }) => error.code === 'CONFLICT')
    await service.save(proposalFixture('book-a'))
    await writeFile(path, '{ damaged candidate', 'utf8')
    const before = await readFile(path, 'utf8')
    await assert.rejects(service.get(), (error: { code?: string }) => error.code === 'INVALID_PROJECT_STATE')
    assert.equal(await readFile(path, 'utf8'), before)
    const recovered = await service.recoverDamagedDraft()
    assert.equal(await readFile(path, 'utf8').catch(() => null), null)
    assert.equal(await readFile(join(root, recovered.recoveryRelativePath), 'utf8'), before)
    assert.match(recovered.recoveryRelativePath, /^\.webnovel\/planning\/recovery\/[^/]+-automatic-planning-draft\.json$/)
    assert.equal(await service.get(), null)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('does not move a damaged planning candidate after the active book changes', async () => {
  const rootA = await mkdtemp(join(tmpdir(), 'planning-recovery-a-'))
  const rootB = await mkdtemp(join(tmpdir(), 'planning-recovery-b-'))
  const path = join(rootA, '.webnovel', 'planning', 'automatic-planning-draft.json')
  await mkdir(join(rootA, '.webnovel', 'planning'), { recursive: true })
  await writeFile(path, '{ damaged candidate during switch', 'utf8')
  let pathRead = 0
  const projects = {
    currentPath: async () => (++pathRead <= 2 ? rootA : rootB),
    currentSummary: async () => ({ id: 'book-a', name: '甲书', path: rootA, title: '甲书', genre: '都市', updated_at: '', manuscript: { chapterCount: 0, fileCount: 0, wordCount: 0, status: 'ready' as const } })
  }
  try {
    await assert.rejects(new PlanningPackageService(projects).recoverDamagedDraft(), (error: { code?: string }) => error.code === 'CONFLICT')
    assert.equal(await readFile(path, 'utf8'), '{ damaged candidate during switch')
    assert.equal(await readFile(join(rootA, '.webnovel', 'planning', 'recovery'), 'utf8').catch(() => null), null)
  } finally {
    await rm(rootA, { recursive: true, force: true })
    await rm(rootB, { recursive: true, force: true })
  }
})

test('validates the complete planning candidate at the shared IPC boundary', () => {
  const valid = proposalFixture('book-a')
  assert.deepEqual(decodePlanningPackageArgs([valid]), [valid])
  assert.throws(() => decodePlanningPackageArgs([{ ...valid, cloudProjectId: 'forbidden' }]), /proposal/)
  assert.throws(() => decodePlanningPackageArgs([{ ...valid, basedOn: { ...valid.basedOn, inputFingerprint: 'short' } }]), /指纹/)
  assert.throws(() => decodePlanningPackageArgs([{ ...valid, volumes: [{ ...valid.volumes[0], order: 2 }] }]), /卷序/)
  assert.deepEqual(decodePlanningProposalIdArgs(['proposal']), ['proposal'])
  assert.deepEqual(decodePlanningTotalAdoptionArgs([{ proposalId: 'proposal', candidateFingerprint: 'A'.repeat(64), currentFingerprint: 'b'.repeat(64) }]), [{ proposalId: 'proposal', candidateFingerprint: 'a'.repeat(64), currentFingerprint: 'b'.repeat(64) }])
  assert.throws(() => decodePlanningTotalAdoptionArgs([{ proposalId: 'proposal', candidateFingerprint: 'short', currentFingerprint: 'b'.repeat(64) }]), /指纹/)
  assert.deepEqual(decodePlanningVolumeStructureArgs([{ proposalId: 'proposal', candidateFingerprint: 'a'.repeat(64), currentFingerprint: 'b'.repeat(64), totalFingerprint: 'C'.repeat(64) }]), [{ proposalId: 'proposal', candidateFingerprint: 'a'.repeat(64), currentFingerprint: 'b'.repeat(64), totalFingerprint: 'c'.repeat(64) }])
  assert.throws(() => decodePlanningVolumeStructureArgs([{ proposalId: 'proposal', candidateFingerprint: 'a'.repeat(64), currentFingerprint: 'b'.repeat(64), totalFingerprint: 'short' }]), /指纹/)
  assert.deepEqual(decodePlanningVolumeOutlinePreviewArgs(['proposal', 2]), ['proposal', 2])
  assert.throws(() => decodePlanningVolumeOutlinePreviewArgs(['proposal', 0]), /order/)
  assert.deepEqual(decodePlanningVolumeOutlineAdoptionArgs([{ proposalId: 'proposal', order: 1, parentFingerprint: 'A'.repeat(64), candidateFingerprint: 'b'.repeat(64), currentFingerprint: 'c'.repeat(64) }]), [{ proposalId: 'proposal', order: 1, parentFingerprint: 'a'.repeat(64), candidateFingerprint: 'b'.repeat(64), currentFingerprint: 'c'.repeat(64) }])
  assert.throws(() => decodePlanningVolumeOutlineAdoptionArgs([{ proposalId: 'proposal', order: 1, parentFingerprint: 'a'.repeat(64), candidateFingerprint: 'b'.repeat(64), currentFingerprint: 'short' }]), /指纹/)
  assert.deepEqual(decodePlanningChapterDetailAdoptionPreviewArgs(['proposal', 7]), ['proposal', 7])
  assert.throws(() => decodePlanningChapterDetailAdoptionPreviewArgs(['proposal', 0]), /chapterId/)
  assert.deepEqual(decodePlanningChapterDetailAdoptionArgs([{ proposalId: 'proposal', chapterId: 7, upstreamFingerprint: 'A'.repeat(64), candidateFingerprint: 'b'.repeat(64), currentFingerprint: 'c'.repeat(64) }]), [{ proposalId: 'proposal', chapterId: 7, upstreamFingerprint: 'a'.repeat(64), candidateFingerprint: 'b'.repeat(64), currentFingerprint: 'c'.repeat(64) }])
  assert.throws(() => decodePlanningChapterDetailAdoptionArgs([{ proposalId: 'proposal', chapterId: 7, upstreamFingerprint: 'short', candidateFingerprint: 'b'.repeat(64), currentFingerprint: 'c'.repeat(64) }]), /指纹/)
  assert.deepEqual(decodePlanningCharacterSeedAdoptionArgs([{ proposalId: 'proposal', candidateFingerprint: 'A'.repeat(64), currentFingerprint: 'b'.repeat(64) }]), [{ proposalId: 'proposal', candidateFingerprint: 'a'.repeat(64), currentFingerprint: 'b'.repeat(64) }])
  assert.throws(() => decodePlanningCharacterSeedAdoptionArgs([{ proposalId: 'proposal', candidateFingerprint: 'a'.repeat(64), currentFingerprint: 'short' }]), /指纹/)
  assert.deepEqual(decodePlanningWorldSeedAdoptionArgs([{ proposalId: 'proposal', candidateFingerprint: 'A'.repeat(64), currentFingerprint: 'b'.repeat(64) }]), [{ proposalId: 'proposal', candidateFingerprint: 'a'.repeat(64), currentFingerprint: 'b'.repeat(64) }])
  assert.throws(() => decodePlanningWorldSeedAdoptionArgs([{ proposalId: 'proposal', candidateFingerprint: 'a'.repeat(64), currentFingerprint: 'short' }]), /指纹/)
  assert.deepEqual(decodePlanningPowerSystemAdoptionArgs([{ proposalId: 'proposal', candidateFingerprint: 'A'.repeat(64), currentFingerprint: 'b'.repeat(64) }]), [{ proposalId: 'proposal', candidateFingerprint: 'a'.repeat(64), currentFingerprint: 'b'.repeat(64) }])
  assert.throws(() => decodePlanningPowerSystemAdoptionArgs([{ proposalId: 'proposal', candidateFingerprint: 'a'.repeat(64), currentFingerprint: 'short' }]), /指纹/)
  assert.deepEqual(decodePlanningCheatSystemAdoptionArgs([{ proposalId: 'proposal', candidateFingerprint: 'A'.repeat(64), currentFingerprint: 'b'.repeat(64) }]), [{ proposalId: 'proposal', candidateFingerprint: 'a'.repeat(64), currentFingerprint: 'b'.repeat(64) }])
  assert.throws(() => decodePlanningCheatSystemAdoptionArgs([{ proposalId: 'proposal', candidateFingerprint: 'a'.repeat(64), currentFingerprint: 'short' }]), /指纹/)
})

test('adopts a stored total outline without legacy foundation gates and protects stale previews', async () => {
  const root = await mkdtemp(join(tmpdir(), 'planning-total-adoption-'))
  let formal = '# 作者旧总纲\n\n旧内容'
  let writes = 0
  const planning = {
    status: async () => ({ totalRevision: 4, totalOutlineExists: true, externalChangeDetected: false, totalReview: {} as OutlinePlanningStatus['totalReview'], totalApproval: { status: 'confirmed', fingerprint: 'd'.repeat(64) } as OutlinePlanningStatus['totalApproval'], assignedEventIds: [], unplacedEventIds: [], deletedVolumes: [], deletedPlannedChapters: [], volumes: [], chapterPlacements: [], eventChapterPlacements: [] }),
    updateOutline: async (_volume: 'total' | number, content: string) => { writes += 1; formal = content; return { success: true as const, volume: 'total' as const, content } },
    initializeVolumeStructure: async () => { throw new Error('not used') }
  }
  const documents = { outline: async (_volume: 'total' | number) => ({ content: formal }), chapterOutlines: async () => [] }
  const projects = { currentPath: async () => root, currentSummary: async () => ({ id: 'book-a', path: root, title: '测试作品', name: '测试作品', genre: '都市', updated_at: '', manuscript: { chapterCount: 0, fileCount: 0, wordCount: 0, status: 'ready' as const } }) }
  const service = new PlanningPackageService(projects, planning, documents)
  await service.save(proposalFixture('book-a'))
  const preview = await service.previewTotalAdoption('proposal')
  assert.equal(writes, 0)
  formal = '# 作者刚刚改过的总纲'
  await assert.rejects(service.adoptTotal({ proposalId: 'proposal', candidateFingerprint: preview.candidateFingerprint, currentFingerprint: preview.currentFingerprint }), (error: { code?: string }) => error.code === 'CONFLICT')
  const refreshed = await service.previewTotalAdoption('proposal')
  const adopted = await service.adoptTotal({ proposalId: 'proposal', candidateFingerprint: refreshed.candidateFingerprint, currentFingerprint: refreshed.currentFingerprint })
  assert.equal(writes, 1)
  assert.match(formal, /^# 从救场到新秩序/)
  assert.equal(adopted.proposal.adoption?.totalOutline?.fingerprint, refreshed.candidateFingerprint)
  await rm(root, { recursive: true, force: true })
})
function proposalFixture(workItemId: string): PlanningPackageProposal {
  return {
    id: 'proposal',
    workItemId,
    createdAt: '2026-08-27T08:00:00.000Z',
    basedOn: { inputFingerprint: 'a'.repeat(64), blueprintFingerprint: 'b'.repeat(64), totalOutlineFingerprint: 'c'.repeat(64) },
    blueprint: parsePlanningBlueprint(blueprintJson),
    totalOutline: parsePlanningTotalOutline(totalOutlineJson),
    volumes: parsePlanningVolumes(volumesJson, 2)
  }
}

test('generates exactly one fresh volume candidate without modifying the package or formal outline', async () => {
  const proposal = proposalFixture('book')
  let calls = 0
  const draft = new PlanningDraftService({ complete: async (instruction) => {
    if (instruction.startsWith('复核下方')) return { content: '{"issues":[]}' }
    calls++
    assert.match(instruction, /只为第 2 卷/)
    return { content: JSON.stringify({ volumes: [{ order: 1, title: '不同的卷名', goal: '新的目标', summary: '新的事件链', ending: '新的落点', storyContent: '新的完整故事过程' }] }) }
  } }, { bookProfile: async () => profile, foundation: async () => foundation, planningMaterials: async () => '作者素材' })
  const before = structuredClone(proposal)
  const result = await draft.generateVolume(proposal, 2)
  assert.equal(result.order, 2)
  assert.equal(result.title, before.volumes[1].title)
  assert.equal(result.storyContent, '新的完整故事过程')
  assert.deepEqual(proposal, before)
  assert.equal(calls, 1)
  await assert.rejects(draft.generateVolume(proposal, 3))
})

function adoptedProposalFixture(workItemId: string): PlanningPackageProposal {
  const proposal = proposalFixture(workItemId)
  const digest = (content: string) => createHash('sha256').update(content).digest('hex')
  proposal.adoption = {
    totalOutline: { fingerprint: digest(renderPlanningTotalOutline(proposal)), adoptedAt: '2026-08-27T09:00:00.000Z', revision: 1 },
    volumeStructure: { fingerprint: digest(renderPlanningVolumeStructure(proposal)), initializedAt: '2026-08-27T09:05:00.000Z', totalRevision: 1 },
    volumeOutlines: proposal.volumes.map((volume) => ({
      order: volume.order,
      fingerprint: digest(renderPlanningVolumeOutline(volume)),
      adoptedAt: '2026-08-27T09:10:00.000Z',
      revision: 1,
      totalFingerprint: digest(renderPlanningTotalOutline(proposal))
    }))
  }
  return proposal
}

function confirmedPlanningStatus(proposal: PlanningPackageProposal): OutlinePlanningStatus {
  const approval = (scope: 'total' | number): OutlinePlanningStatus['totalApproval'] => ({ scope, status: 'confirmed', canConfirm: true, reason: '', fingerprint: 'd'.repeat(64), confirmedAt: '2026-08-27T09:20:00.000Z' })
  const review = (scope: 'total' | number): OutlinePlanningStatus['totalReview'] => ({ scope, status: 'clear', issues: [], metrics: { characterCount: 100, sectionCount: 2, causalCueCount: 2, eventCount: 2, chapterCount: 0 }, fingerprint: 'e'.repeat(64) })
  return {
    totalRevision: 1, totalOutlineExists: true, externalChangeDetected: false,
    totalReview: review('total'), totalApproval: approval('total'), assignedEventIds: [], unplacedEventIds: [], deletedVolumes: [], deletedPlannedChapters: [],
    volumes: proposal.volumes.map((volume) => ({
      volume: volume.order, title: volume.title, eventIds: [], origin: 'planned', revision: 1,
      outlineExists: true, externalChangeDetected: false, review: review(volume.order), approval: approval(volume.order)
    })),
    chapterPlacements: [], eventChapterPlacements: []
  }
}


test('total story review with upstream gap stops before volume generation and preserves evidence', async () => {
  const calls: string[] = []
  const service = new PlanningDraftService({ complete: async instruction => {
    calls.push(instruction)
    if (instruction.includes('生成创作蓝图')) return { content: blueprintJson }
    if (instruction.startsWith('复核下方')) return { content: calls.length === 2 ? '{"issues":[]}' : JSON.stringify({ issues: [{ category: 'upstream-gap', quote: '', parentQuote: '', reason: '结局依赖尚未确定的人物身份，需作者先确定总纲依据。', needsAuthor: true }] }) }
    assert.match(instruction, /覆盖全书的总纲/)
    return { content: totalOutlineJson }
  } }, { bookProfile: async () => profile, foundation: async () => foundation })
  const proposal = await service.generate('book-a')
  assert.equal(proposal.totalOutline.content, JSON.parse(totalOutlineJson).content)
  assert.equal(proposal.volumes.length, 0)
  assert.equal(calls.length, 2)
  assert.ok(!calls.some(prompt => prompt.includes('生成创作蓝图') || prompt.includes('把总纲拆成')))
})

test('streams the total outline preview without shifting connectionId or output budget into the wrong slot', async () => {
  const seen: Array<Record<string, unknown>> = []
  const responses = [totalOutlineJson]
  let calls = 0
  // 显式标注形参：这两个方法的形参顺序不同，正是本测试要锁住的契约。
  type CompleteArgs = [
    instruction: string, draft?: string, systemContext?: string, task?: AiTask,
    signal?: AbortSignal, model?: string,
    connectionId?: string, maxTokensOverride?: number
  ]
  const complete = async (...[instruction, draft, systemContext, task, signal, model, connectionId, maxTokensOverride]: CompleteArgs) => {
    calls += 1
    seen.push({ draft, task, signal, model, connectionId, maxTokensOverride, review: instruction.startsWith('复核下方') })
    if (instruction.startsWith('复核下方')) return { content: '{"issues":[]}' }
    return { content: responses[calls === 1 ? 0 : responses.length - 1]! }
  }
  // streamComplete 的形参顺序：第 7 位是 onDelta，第 8、9 位才是 connectionId 与输出预算。
  const streamComplete = async (
    instruction: string, draft?: string, systemContext?: string, task?: AiTask,
    signal?: AbortSignal, model?: string,
    onDelta?: (delta: string, content: string) => void | Promise<void>,
    connectionId?: string, maxTokensOverride?: number
  ) => {
    seen.push({ stream: true, draft, task, signal, model, onDelta: typeof onDelta, connectionId, maxTokensOverride })
    await onDelta?.('第一段', '第一段')
    return instruction.startsWith('复核下方') ? { content: '{"issues":[]}' } : { content: totalOutlineJson }
  }
  const service = new PlanningDraftService({ complete, streamComplete }, { bookProfile: async () => profile, foundation: async () => foundation })

  const proposal = await service.generate('book-a', undefined, undefined, 'full', { id: 'op-1', workItemId: 'book-a' })
  assert.equal(proposal.totalOutline.content, JSON.parse(totalOutlineJson).content)

  const streamed = seen.filter(call => call.stream)
  assert.ok(streamed.length > 0, '总纲生成应当走流式预览')
  for (const call of streamed) {
    // 之前 ...args 转发把 connectionId 塞进 onDelta 位置、把输出预算塞进 connectionId 位置，
    // 云端连接因此抛「本次预算只适用于本地模型。」这里锁住正确落位。
    assert.equal(call.onDelta, 'function')
    assert.equal(call.maxTokensOverride, undefined)
    assert.equal(call.connectionId, undefined)
    assert.equal(call.task, 'outline')
    assert.equal(call.draft, '')
  }
})


