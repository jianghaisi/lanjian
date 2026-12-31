import assert from 'node:assert/strict'
import test from 'node:test'
import { ref } from 'vue'
import { decodeFoundationSectionArgs } from '../../../src/contracts/worldbuilding/ipc'
// @ts-expect-error Renderer composable is JavaScript and has no declaration emit.
import { createWorldbuildingFoundationActions } from '../../../src/renderer/features/worldbuilding/composables/create-foundation-actions.js'

const candidate = { section: 'characters', rationale: '开篇人物', characters: [{ id: 'c1', name: '楚小菲', introduction: '主动决定下一步' }] }
const oldCharacter = { id: 'old', name: '李远明', introduction: '旧简介' }

function setup(save: (value: unknown) => Promise<unknown>, generated: any = candidate, pending?: () => Promise<unknown>) {
  const foundation = ref<{ worldView?: string, characters: Array<{ id: string, name: string, introduction: string }> }>({ characters: [] })
  const foundationSectionDraft = ref<any>(null)
  const foundationSectionProgressVisible = ref(false)
  const foundationSectionRunning = ref('')
  const foundationSectionError = ref('')
  const messages: string[] = []
  const modes: Array<string | undefined> = []
  const current = ref({ id: 'book-a' })
  const actions = createWorldbuildingFoundationActions({
    current, foundation, foundationSectionDraft, foundationSectionProgressVisible, foundationSectionRunning, foundationSectionError,
    foundationGenerationPreview: ref(null),
    desktop: { workspace: {
      generateFoundationSection: async (_section: string, mode?: string) => {
        modes.push(mode)
        await pending?.()
        return generated
      },
      cancelFoundationSection: async () => true,
      getFoundationGenerationPreview: async () => null,
      saveFoundation: save
    } },
    plainDto: (value: unknown) => JSON.parse(JSON.stringify(value)),
    guard: async (action: () => Promise<unknown>) => action(),
    refreshWorkflow: async () => {},
    notice: (message: string) => messages.push(message)
  })
  return { actions, current, foundation, foundationSectionDraft, foundationSectionProgressVisible, foundationSectionError, messages, modes }
}

test('空列表直接生成人物，保存后显示，删除成功才提示', async () => {
  const saved: unknown[] = []
  const view = setup(async (value) => { saved.push(value); return value })
  await view.actions.generateFoundationSection('characters', 'append')
  assert.deepEqual(view.modes, ['append'])
  assert.deepEqual(view.foundation.value.characters, candidate.characters)
  assert.deepEqual(saved, [{ characters: candidate.characters }])
  assert.equal(view.foundationSectionDraft.value, null)
  assert.equal(view.foundationSectionProgressVisible.value, true)
  assert.match(view.messages.at(-1)!, /已新增并保存 1 位人物/u)

  assert.equal(await view.actions.removeCharacter('c1'), true)
  assert.deepEqual(view.foundation.value.characters, [])
  assert.equal(view.messages.at(-1), '已删除人物「楚小菲」')
  assert.equal(await view.actions.removeCharacter('c1'), false)
  assert.equal(view.messages.filter((message: string) => message.includes('已删除人物')).length, 1)
})

test('保留模式只新增不同姓名的人物，旧人物资料保持不变', async () => {
  const generated = { ...candidate, characters: [
    { id: 'duplicate', name: '李远明', introduction: '模型改写的简介' },
    candidate.characters[0]
  ] }
  const saved: unknown[] = []
  const view = setup(async (value) => { saved.push(value); return value }, generated)
  view.foundation.value.characters = [oldCharacter]
  await view.actions.generateFoundationSection('characters', 'append')
  assert.deepEqual(view.modes, ['append'])
  assert.deepEqual(view.foundation.value.characters, [oldCharacter, candidate.characters[0]])
  assert.deepEqual(saved, [{ characters: [oldCharacter, candidate.characters[0]] }])
})

test('覆盖模式用新人物替换旧列表，保存失败则保留旧人物', async () => {
  const saved: unknown[] = []
  const view = setup(async (value) => { saved.push(value); return value })
  view.foundation.value.characters = [oldCharacter]
  await view.actions.generateFoundationSection('characters', 'replace')
  assert.deepEqual(view.modes, ['replace'])
  assert.deepEqual(view.foundation.value.characters, candidate.characters)
  assert.deepEqual(saved, [{ characters: candidate.characters }])
  assert.match(view.messages.at(-1)!, /已重新生成并保存 1 位人物/u)

  const failed = setup(async () => { throw new Error('磁盘写入失败') })
  failed.foundation.value.characters = [oldCharacter]
  await failed.actions.generateFoundationSection('characters', 'replace')
  assert.deepEqual(failed.foundation.value.characters, [oldCharacter])
  assert.equal(failed.foundationSectionError.value, '磁盘写入失败')
  assert.equal(failed.foundationSectionProgressVisible.value, true)
})

test('IPC 接受人物和世界观的生成模式，其他分块保持一参数调用', () => {
  assert.deepEqual(decodeFoundationSectionArgs(['characters', 'replace']), ['characters', 'replace'])
  assert.deepEqual(decodeFoundationSectionArgs(['characters', 'append']), ['characters', 'append'])
  assert.deepEqual(decodeFoundationSectionArgs(['worldView']), ['worldView', undefined])
  assert.deepEqual(decodeFoundationSectionArgs(['worldView', 'replace']), ['worldView', 'replace'])
  assert.deepEqual(decodeFoundationSectionArgs(['worldView', 'append']), ['worldView', 'append'])
  assert.throws(() => decodeFoundationSectionArgs(['characters', 'other']))
  assert.throws(() => decodeFoundationSectionArgs(['realms', 'append']))
})

test('空白世界观直接写入；已有内容按选择传递生成模式', async () => {
  const draft = { section: 'worldView', worldView: '新世界规则', rationale: '依核心设想整理' }
  const view = setup(async value => value, draft)
  await view.actions.generateFoundationSection('worldView', 'replace')
  assert.equal(view.foundation.value.worldView, '新世界规则')
  assert.equal(view.foundationSectionProgressVisible.value, true)
  assert.equal(view.foundationSectionDraft.value, null)
  view.foundation.value.worldView = '作者原有世界'
  await view.actions.generateFoundationSection('worldView', 'append')
  assert.deepEqual(view.modes, ['replace', 'append'])
  assert.equal(view.foundation.value.worldView, '新世界规则')
})

test('生成期间改写世界观时保留作者内容，候选等待审阅', async () => {
  let release!: () => void
  const blocked = new Promise<void>(resolve => { release = resolve })
  const draft = { section: 'worldView', worldView: 'AI 世界观', rationale: '改写' }
  const view = setup(async value => value, draft, () => blocked)
  view.foundation.value.worldView = '旧世界观'
  const generating = view.actions.generateFoundationSection('worldView', 'append')
  view.foundation.value.worldView = '作者新修改'
  release()
  await generating
  assert.equal(view.foundation.value.worldView, '作者新修改')
  assert.equal(view.foundationSectionDraft.value?.worldView, 'AI 世界观')
  assert.equal(view.foundationSectionProgressVisible.value, true)
})

test('关闭起草会取消请求，迟到结果不写入作品', async () => {
  let release!: () => void
  const pending = new Promise<void>(resolve => { release = resolve })
  const view = setup(async value => value, { section: 'worldView', worldView: '迟到的模型结果', rationale: '起草' }, () => pending)
  view.foundation.value.worldView = '作者现有设定'
  const generating = view.actions.generateFoundationSection('worldView', 'replace')
  await view.actions.cancelFoundationSection()
  release()
  await generating
  assert.equal(view.foundation.value.worldView, '作者现有设定')
  assert.equal(view.foundationSectionProgressVisible.value, false)
  assert.equal(view.foundationSectionDraft.value, null)
})
test('切换作品后不把旧作品的世界观生成结果写入新作品', async () => {
  let release!: () => void
  const blocked = new Promise<void>(resolve => { release = resolve })
  const view = setup(async value => value, { section: 'worldView', worldView: '旧作品结果', rationale: '起草' }, () => blocked)
  const generating = view.actions.generateFoundationSection('worldView', 'replace')
  view.current.value = { id: 'book-b' }
  view.foundation.value.worldView = '新作品内容'
  release()
  await generating
  assert.equal(view.foundation.value.worldView, '新作品内容')
  assert.equal(view.foundationSectionDraft.value, null)
})

test('切换作品后不把旧作品的生成人物写入新作品', async () => {
  let release!: () => void
  const pending = new Promise<void>(resolve => { release = resolve })
  const saved: unknown[] = []
  const view = setup(async value => { saved.push(value); return value }, candidate, () => pending)
  const generating = view.actions.generateFoundationSection('characters', 'append')
  view.current.value = { id: 'book-b' }
  view.foundation.value.characters = [oldCharacter]
  release()
  await generating
  assert.deepEqual(view.foundation.value.characters, [oldCharacter])
  assert.deepEqual(saved, [])
})

test('人物开始保存后，关闭不能伪称已取消', async () => {
  let release!: () => void
  let started!: () => void
  const saving = new Promise<void>(resolve => { release = resolve })
  const begun = new Promise<void>(resolve => { started = resolve })
  const view = setup(async value => { started(); await saving; return value })
  const generating = view.actions.generateFoundationSection('characters', 'append')
  await begun
  await view.actions.cancelFoundationSection()
  assert.equal(view.foundationSectionProgressVisible.value, true)
  assert.match(view.messages.at(-1)!, /正在保存人物/u)
  release()
  await generating
  assert.deepEqual(view.foundation.value.characters, candidate.characters)
})

const manualCharacter = { id: 'manual', name: '林静君', introduction: '生成期间作者手动新增' }

for (const mode of ['replace', 'append'] as const) {
  test(`生成期间手动新增的人物不会被${mode === 'replace' ? '覆盖' : '丢弃'}，AI 人物追加在其后`, async () => {
    const saved: Array<{ characters: Array<{ id: string, name: string }> }> = []
    let release!: () => void
    const blocked = new Promise<void>((resolve) => { release = resolve })
    const view = setup(async (value) => { saved.push(value as { characters: Array<{ id: string, name: string }> }); return value }, candidate, () => blocked)
    view.foundation.value.characters = [oldCharacter]
    const generating = view.actions.generateFoundationSection('characters', mode)
    await Promise.resolve()
    // 模型尚未返回时作者手动新增一位人物。
    view.foundation.value.characters = [...view.foundation.value.characters, manualCharacter]
    release()
    await generating
    // 覆盖替换旧人物，保留模式留下旧人物；两种模式都保留生成期间新增者，AI 人物追加在最后。
    const expected = mode === 'replace'
      ? [manualCharacter, candidate.characters[0]]
      : [oldCharacter, manualCharacter, candidate.characters[0]]
    assert.deepEqual(view.foundation.value.characters, expected)
    assert.deepEqual(saved.at(-1)?.characters.map((item) => item.id), expected.map((item) => item.id))
    assert.match(view.messages.at(-1)!, /保留了生成期间新增的 1 位人物/u)
  })
}

test('生成期间新增的人物若与 AI 同名，不会重复添加', async () => {
  let release!: () => void
  const blocked = new Promise<void>((resolve) => { release = resolve })
  const view = setup(async (value) => value, candidate, () => blocked)
  const generating = view.actions.generateFoundationSection('characters', 'replace')
  await Promise.resolve()
  view.foundation.value.characters = [{ id: 'manual', name: '楚小菲', introduction: '作者先写了同名人物' }]
  release()
  await generating
  assert.equal(view.foundation.value.characters.length, 1)
  assert.equal(view.foundation.value.characters[0].introduction, '作者先写了同名人物')
})
