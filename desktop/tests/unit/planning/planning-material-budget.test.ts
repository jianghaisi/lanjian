import assert from 'node:assert/strict'
import test from 'node:test'
import { estimatePlanningTokens, fitMaterialsIntoBudget, splitMaterialSegments } from '../../../src/main/modules/planning/domain/planning-context'
import { isAppError } from '../../../src/contracts/core/app-error'

const profile = {
  genre: '轻小说', subgenre: '恋爱喜剧', coreIdea: '被我欺负的女孩找上门',
  plannedVolumes: 20, chaptersPerVolume: 40, targetWordsPerChapter: 2000, targetWords: 1_600_000
} as any
const settings = {
  foundation: { creationPath: 'materials', worldView: '学园都市，规则清晰', useRealms: false, useSystem: false, characters: [] },
  powerSystem: { overview: '' }, cheatSystem: { overview: '' }, realms: { levels: [] }, systemTemplate: { template: '' }
} as any
const fixedBlock = '<BOOK_PROFILE>{}</BOOK_PROFILE>'

function fakeAi() {
  const calls: string[] = []
  return {
    calls,
    complete: async (instruction: string) => {
      calls.push(instruction)
      return { content: '压缩摘要：女主与男主对峙，冲突升级。' }
    }
  } as any
}

test('预算充足时素材原样全量放入，不触发压缩', async () => {
  const ai = fakeAi()
  const materials = '【自备资料｜A】短资料\n\n【灵感便签｜B】另一条短资料'
  const block = await fitMaterialsIntoBudget({ ai, profile, settings, fixedBlock, materials, include: ['worldView'], budgetTokens: 120_000 })
  assert.ok(block.includes(materials))
  assert.equal(ai.calls.length, 0)
})

test('超出预算时压缩超长资料，但不丢弃任何一条', async () => {
  const ai = fakeAi()
  const long = '长'.repeat(120_000)
  const materials = `【自备资料｜长文】${long}\n\n【灵感便签｜短文】保持原样`
  const block = await fitMaterialsIntoBudget({ ai, profile, settings, fixedBlock, materials, include: ['worldView'], budgetTokens: 20_000 })
  assert.ok(ai.calls.length >= 1, '应调用模型压缩超长资料')
  assert.ok(block.includes('压缩摘要'))
  assert.ok(block.includes('【灵感便签｜短文】保持原样'), '短条目应原样保留')
  assert.ok(estimatePlanningTokens(block) <= 20_000 + 2_000, '压缩后应回到预算内')
})

test('定义与设定本身超出预算时报错，而不是静默截断', async () => {
  const ai = fakeAi()
  await assert.rejects(
    fitMaterialsIntoBudget({ ai, profile, settings, fixedBlock, materials: '【自备资料｜A】x', include: ['worldView'], budgetTokens: 1_000 }),
    /上下文预算/
  )
})

test('预算超限是可读的业务错误，不会被上层误报成模型连接问题', async () => {
  const ai = fakeAi()
  const error = await fitMaterialsIntoBudget({
    ai, profile, settings, fixedBlock, materials: '【自备资料｜A】x', include: ['worldView'], budgetTokens: 1_000
  }).then(() => null, (thrown: unknown) => thrown)
  assert.ok(isAppError(error), '预算超限应是应用错误，才能把真实原因交给作者')
  assert.match((error as Error).message, /上下文预算/)
  assert.doesNotMatch((error as Error).message, /模型连接/)
})

test('资料按资料卡分隔符切分', () => {
  const parts = splitMaterialSegments('【自备资料｜A】一\n\n【联网采风｜B】二')
  assert.equal(parts.length, 2)
})
test('世界观与总纲共用装配：包含境界与力量体系，并排除正在生成的那一块', async () => {
  const { planningFixedBlock } = await import('../../../src/main/modules/planning/domain/planning-context')
  const settingsWithRealms = {
    ...settings,
    foundation: { ...settings.foundation, useRealms: true },
    realms: { levels: [{ name: '一阶', description: '初入门槛' }] },
    powerSystem: { overview: '灵力来自契约' }
  }

  const all = ['worldView', 'characters', 'realms', 'powerSystem', 'cheatSystem', 'systemTemplate'] as const

  const total = planningFixedBlock({ profile, settings: settingsWithRealms, include: all })
  assert.ok(total.includes('一阶'), '总纲应带境界')
  assert.ok(total.includes('灵力来自契约'), '总纲应带力量体系')
  assert.ok(total.includes('世界观'), '总纲应带世界观')

  const worldView = planningFixedBlock({ profile, settings: settingsWithRealms, include: all, exclude: 'worldView' })
  assert.ok(!worldView.includes('世界观：'), '世界观生成时应排除自身')
  assert.ok(worldView.includes('一阶'), '世界观生成时应带境界')
  assert.ok(worldView.includes('灵力来自契约'), '世界观生成时应带力量体系')
})
test('卷纲资料挑选区分“没有挑选”和“明确不发送素材”', async () => {
  const { decodeVolumeGenerationArgs } = await import('../../../src/contracts/planning/ipc')
  const base = { proposalId: 'proposal-1', orders: [1], blankOnly: true }
  const [, , , notPicked] = decodeVolumeGenerationArgs([base])
  const [, , , pickedNone] = decodeVolumeGenerationArgs([{ ...base, materialIds: [] }])
  const [, , , pickedOne] = decodeVolumeGenerationArgs([{ ...base, materialIds: ['idea:7'] }])
  assert.equal(notPicked, null, '没有挑选时应按默认策略放入全部资料')
  assert.deepEqual(pickedNone, [], '明确不选时应只发送零条资料')
  assert.deepEqual(pickedOne, ['idea:7'])
})
