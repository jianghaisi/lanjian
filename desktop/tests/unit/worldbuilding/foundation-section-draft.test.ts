import assert from 'node:assert/strict'
import test from 'node:test'
import { parseFoundationSectionDraft } from '../../../src/main/modules/planning/application/foundation-draft-service'

test('世界观分块只解析该块内容，其余字段保持空白', () => {
  const draft = parseFoundationSectionDraft(JSON.stringify({
    worldView: '灵气稀薄，宗门把持灵脉；越级使用力量会反噬经脉。',
    rationale: '为“以弱胜强”留出代价空间。'
  }), 'worldView')
  assert.equal(draft.section, 'worldView')
  assert.match(draft.worldView, /灵气稀薄/u)
  assert.equal(draft.rationale, '为“以弱胜强”留出代价空间。')
  assert.deepEqual(draft.realms, [])
  assert.equal(draft.useRealms, false)
  assert.equal(draft.systemTemplate, '')
})

test('境界分块要求每层都有名称与能力边界', () => {
  const draft = parseFoundationSectionDraft(JSON.stringify({
    useRealms: true,
    realms: [
      { name: '炼气', description: '能引气入体，不能外放。' },
      { name: '筑基', description: '可短暂御器，代价是三日虚弱。' }
    ],
    rationale: '两层足够支撑第一卷的实力差。'
  }), 'realms')
  assert.equal(draft.useRealms, true)
  assert.equal(draft.realms.length, 2)
  assert.equal(draft.realms[1].name, '筑基')
  assert.ok(draft.realms.every((level) => level.id.length > 0))

  assert.throws(() => parseFoundationSectionDraft(JSON.stringify({
    useRealms: true,
    realms: [{ name: '炼气', description: '' }],
    rationale: '缺少能力边界'
  }), 'realms'), /能力边界/u)

  assert.throws(() => parseFoundationSectionDraft(JSON.stringify({
    useRealms: true,
    realms: [],
    rationale: '启用却没有层级'
  }), 'realms'), /没有返回境界层级/u)
})

test('系统模板分块要求启用时必须有固定模板', () => {
  const draft = parseFoundationSectionDraft(JSON.stringify({
    useSystem: true,
    systemTemplate: '【系统】\n目标：{{目标}}\n代价：{{代价}}',
    rationale: '固定三行，正文不得改排列。'
  }), 'systemTemplate')
  assert.equal(draft.useSystem, true)
  assert.match(draft.systemTemplate, /【系统】/u)

  assert.throws(() => parseFoundationSectionDraft(JSON.stringify({
    useSystem: true,
    systemTemplate: '   ',
    rationale: '空模板'
  }), 'systemTemplate'), /没有返回固定模板/u)
})

test('缺少采用理由或不是 JSON 时给出可重试的错误', () => {
  assert.throws(() => parseFoundationSectionDraft(JSON.stringify({ worldView: '内容' }), 'worldView'), /采用理由/u)
  assert.throws(() => parseFoundationSectionDraft('这不是 JSON', 'worldView'), /不是有效 JSON/u)
})

test('代码块包裹的 JSON 也能解析', () => {
  const draft = parseFoundationSectionDraft('```json\n{"worldView":"城邦林立。","rationale":"服务群像。"}\n```', 'worldView')
  assert.equal(draft.worldView, '城邦林立。')
})
