import assert from 'node:assert/strict'
import test from 'node:test'
import { emptyWorldbookEntry, readWorldbookProfile, writeWorldbookProfile } from '../../../src/contracts/characters/worldbook'
import { decodeStoryEntityArgs } from '../../../src/contracts/characters/ipc'
import { selectWorldbookContext, worldbookContextVersion, worldbookFingerprint, type WorldbookEntity } from '../../../src/main/modules/characters/domain/worldbook-context'
import { compileContext } from '../../../src/main/modules/assistant/domain/context-compiler'

const chapters = [{ id: 30, position: 1 }, { id: 10, position: 2 }, { id: 20, position: 3 }]
const profile = () => ({ worldbook: { ...emptyWorldbookEntry(), description: '师父在旧城教书。', authorNotes: '作者私记不要发送' }, extension: { hidden: '未知字段不要发送' } })
const entities: WorldbookEntity[] = [
  { id: 'master', type: 'character', name: '白衡', profile: profile() },
  { id: 'place', type: 'location', name: '旧城', profile: { worldbook: { ...emptyWorldbookEntry(), description: '城门夜间关闭' } } },
  { id: 'other', type: 'character', name: '陆远', profile: { worldbook: { ...emptyWorldbookEntry(), description: '远方的人' } } },
  { id: 'rule', type: 'world_rule', name: '禁飞', profile: { worldbook: { ...emptyWorldbookEntry(), description: '城内无法飞行' } } }
]
const select = (chapterId?: number, overrides: Partial<Parameters<typeof selectWorldbookContext>[0]> = {}) => selectWorldbookContext({ entities, chapters, chapterId, relations: [], focus: '白衡留在旧城', ...overrides })
const text = (items: ReturnType<typeof select>) => items.map(item => item.content).join('\n\n')

test('explicit worldbook upgrade preserves unknown legacy data and rejects unsupported/malformed extensions', () => {
  const legacy = '{"occupation":"老师","unknown":{"nested":[1,2]}}'
  assert.equal(readWorldbookProfile(JSON.parse(legacy)), null)
  const written = JSON.parse(writeWorldbookProfile(legacy, emptyWorldbookEntry()))
  assert.deepEqual(written.unknown, { nested: [1, 2] })
  assert.equal(written.occupation, '老师')
  assert.throws(() => writeWorldbookProfile('[1,2]', emptyWorldbookEntry()))
  for (const change of [{ version: 2 }, { extra: true }, { aliases: ['同名', '同名'] }, { chapterIds: [0] }, { description: 'x'.repeat(30001) }]) {
    const invalid = { worldbook: { ...emptyWorldbookEntry(), ...change } }
    assert.throws(() => readWorldbookProfile(invalid))
    assert.throws(() => decodeStoryEntityArgs([{ entityType: 'character', canonicalName: '测试', profileJson: JSON.stringify(invalid) }]))
  }
})

test('the retired secrets model is neither readable, writable nor accepted through IPC', () => {
  // 秘密/揭晓章节/知情人物已整体下线：任何携带 worldbook.secrets 的档案都不再被解析。
  const withSecrets = { worldbook: { ...emptyWorldbookEntry(), description: '公开设定', secrets: [
    { id: 'reveal', text: '师父是失踪的城主', revealChapterId: 10, knownBy: ['master'] }
  ] } }
  assert.throws(() => readWorldbookProfile(withSecrets), /世界书格式无效/)
  assert.throws(() => decodeStoryEntityArgs([{ entityType: 'character', canonicalName: '测试', profileJson: JSON.stringify(withSecrets) }]))
  const entry = emptyWorldbookEntry()
  assert.deepEqual(Object.keys(entry).sort(), ['alwaysInclude', 'authorNotes', 'chapterIds', 'description', 'version'])
  assert.equal('secrets' in entry, false)
  assert.throws(() => writeWorldbookProfile('{}', { ...emptyWorldbookEntry(), secrets: [] } as never))
  const written = JSON.parse(writeWorldbookProfile('{"worldbook":{"version":1,"description":"旧","authorNotes":"","alwaysInclude":false,"chapterIds":[],"secrets":[{"id":"x"}]}}', emptyWorldbookEntry()))
  assert.equal('secrets' in written.worldbook, false, '重写档案不会保留秘密字段')
})

test('selects entity names, location, explicit bindings and constant rules with reasons, never the whole library', () => {
  const selected = select(30)
  assert.deepEqual(selected.map(item => item.sourceId), ['master', 'place', 'rule', 'worldbook-state'])
  assert.ok(selected.every(item => item.relevanceReasons!.length > 0 && item.truncationPolicy === 'never'))
  assert.match(text(selected), /师父在旧城教书/)
  assert.doesNotMatch(text(selected), /作者私记不要发送|未知字段不要发送/)
  const bound = { id: 'bound', type: 'item', name: '信', profile: { worldbook: { ...emptyWorldbookEntry(), chapterIds: [30] } } }
  assert.ok(select(30, { entities: [bound], focus: '' }).some(item => item.sourceId === 'bound'))
  assert.ok(!select(10, { entities: [bound], focus: '' }).some(item => item.sourceId === 'bound'))
})

test('generation prompts carry the public description only; notes, unknown fields and relations stay private', () => {
  for (const chapterId of [30, 10, 20]) {
    const prompt = text(select(chapterId))
    assert.match(prompt, /师父在旧城教书/)
    assert.doesNotMatch(prompt, /作者私记不要发送|未知字段不要发送|secrets|revealChapterId|knownBy/)
  }
  const relation = { subjectEntityId: 'master', objectEntityId: 'place', predicate: '隐藏身份关系', notes: '关系备注不要发送' }
  assert.doesNotMatch(text(select(30, { relations: [relation] })), /隐藏身份关系|关系备注不要发送/)
})

test('unclassified legacy profiles remain identified without leaking raw fields; required lore is not truncated for budget', () => {
  const legacy = { id: 'old', type: 'world_rule', name: '旧规则', profile: { unknown: '旧内容' } }
  assert.match(text(select(30, { entities: [legacy] })), /原始资料不进入生成提示/)
  assert.doesNotMatch(text(select(30, { entities: [legacy] })), /旧内容/)
  const compiled = compileContext({ task: 'prose', candidates: select(30), modelContextLimit: 50, outputReserveTokens: 10, systemReserveTokens: 10 })
  assert.equal(compiled.status, 'blocked')
  assert.equal(compiled.included.length, 0)
})
test('approved legacy world-rule statement stays public without exporting unclassified private fields', () => {
  const rule = { id: 'rule-legacy', type: 'world_rule', name: '雨夜法则', profile: {
    statement: '雨夜回声只能重复已说过的话', authorNotes: '作者私记不要发送', secrets: [{ text: '秘密正文不要发送' }]
  } }
  const prompt = text(select(30, { entities: [rule] }))
  assert.match(prompt, /雨夜回声只能重复已说过的话/)
  assert.doesNotMatch(prompt, /作者私记不要发送|秘密正文不要发送/)
})

test('source version is stable across enumeration but changes for edits, chapter order and relations', () => {
  const initial = worldbookFingerprint(entities, chapters)
  assert.equal(initial, worldbookFingerprint([...entities].reverse(), [...chapters].reverse()))
  assert.equal(worldbookContextVersion(text(select(30))), initial)
  assert.notEqual(initial, worldbookFingerprint(entities, chapters.slice(1)))
  assert.notEqual(initial, worldbookFingerprint(entities.slice(1), chapters))
  assert.notEqual(initial, worldbookFingerprint(entities, chapters.map(item => ({ ...item, position: item.position + 1 }))))
})

test('chapter entity references select entries by id, so a renamed entity still hits without any text carrying its name', () => {
  const renamed = entities.map(item => item.id === 'master' ? { ...item, name: '白衡改' } : item)
  const selected = selectWorldbookContext({ entities: renamed, chapters, chapterId: 30, relations: [], focus: '白衡留在旧城', entityRefIds: ['master'] })
  const referenced = selected.find(item => item.sourceId === 'master')!
  assert.ok(referenced.relevanceReasons!.includes('本章实体引用命中'))
  assert.match(referenced.content, /"name":"白衡改"/)
  assert.doesNotMatch(referenced.content, /"name":"白衡"/)
  assert.deepEqual(selected.find(item => item.sourceId === 'place')!.relevanceReasons, ['本章名称命中'])
  // 引用命中只作用于被引用对象：未引用的同名以外对象不会被带进来。
  assert.ok(!selected.some(item => item.sourceId === 'other'))
  assert.ok(!select(30, { entityRefIds: [] }).some(item => item.sourceId === 'other'))
})
