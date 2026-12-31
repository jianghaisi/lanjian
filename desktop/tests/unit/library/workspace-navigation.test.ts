import assert from 'node:assert/strict'
import test from 'node:test'
import {
  workspaceListForLeaf,
  groupForLocation,
  leafForLocation,
  parentForLeaf,
  targetForLeaf,
  workspaceCreationNavigation,
  workspaceNavigationLeaves,
  workspaceNavigationTree
} from '../../../src/renderer/features/library/services/workspace-navigation'

test('declares one ordered V3 creation hierarchy without multi-persona group chat and keeps settings separate', () => {
  assert.deepEqual(workspaceCreationNavigation.map((group) => group.id), [
    'definition', 'materials', 'foundation', 'planning', 'chronicle', 'manuscript'
  ])
  assert.deepEqual(workspaceCreationNavigation.map((group) => group.sequence), ['01', '02', '03', '04', '05', '06'])
  assert.equal(workspaceNavigationTree.at(-1)?.id, 'settings')
  assert.equal(workspaceNavigationTree.at(-1)?.sequence, 'SYS')
  assert.ok(!workspaceCreationNavigation.some((group) => group.id === 'preparation'))
  assert.ok(!workspaceNavigationTree.some((group) => group.id === 'group'))
})

test('unknown locations fall back cleanly to definition after group chat retirement', () => {
  assert.equal(groupForLocation({ active: 'group' }).id, 'definition')
  assert.equal(leafForLocation({ active: 'group' }), undefined)
  assert.equal(groupForLocation({ active: 'unknown' }).id, 'definition')
})

test('planning owns all outline documents and their supporting views without a second total-outline parent', () => {
  for (const id of ['total-outline', 'volume-outline', 'chapter-outline']) {
    assert.equal(parentForLeaf(id)?.id, 'planning')
  }
  assert.equal(parentForLeaf('preparation'), undefined)
  assert.equal(workspaceNavigationTree.some(group => group.id === 'master-outline'), false)
  assert.equal(workspaceNavigationLeaves.some(leaf => leaf.id === 'chapter-skeleton'), false)
  assert.equal(groupForLocation({ active: 'outline', outlineMode: 'total' }).id, 'planning')
})

test('assigns every leaf to exactly one parent with no duplicate identifiers', () => {
  const parentIds = workspaceNavigationTree.map((group) => group.id)
  const leafIds = workspaceNavigationLeaves.map((leaf) => leaf.id)
  assert.equal(new Set(parentIds).size, parentIds.length)
  assert.equal(new Set(leafIds).size, leafIds.length)

  for (const leaf of workspaceNavigationLeaves) {
    const owners = workspaceNavigationTree.filter((group) => group.children.some((candidate) => candidate.id === leaf.id))
    assert.equal(owners.length, 1, `${leaf.id} must have one parent`)
    assert.equal(parentForLeaf(leaf.id)?.id, owners[0].id)
    assert.deepEqual(targetForLeaf(leaf.id), leaf.target)
  }
})

test('resolves every canonical target back to its leaf and parent', () => {
  for (const leaf of workspaceNavigationLeaves) {
    const location = {
      active: leaf.target.active,
      materialSection: leaf.target.materialSection,
      timelineMode: leaf.target.timelineMode,
      outlineMode: leaf.target.outlineMode,
      preparationMode: leaf.target.preparationMode,
      settingsSection: leaf.target.settingsSection
    }
    assert.equal(leafForLocation(location)?.id, leaf.id, `${leaf.id} must round-trip`)
    assert.equal(groupForLocation(location).id, parentForLeaf(leaf.id)?.id)
  }
})

test('archives live under chronicle while application settings remain separate', () => {
  assert.equal(groupForLocation({ active: 'timeline', timelineMode: 'archive' }).id, 'chronicle')
  assert.equal(leafForLocation({ active: 'timeline', timelineMode: 'archive' })?.id, 'characters')
  assert.equal(groupForLocation({ active: 'settings', settingsSection: 'story' }).id, 'settings')
  assert.equal(leafForLocation({ active: 'settings', settingsSection: 'story' }), undefined)
  assert.equal(groupForLocation({ active: 'settings', settingsSection: 'appearance' }).id, 'settings')
  assert.equal(leafForLocation({ active: 'settings', settingsSection: 'appearance' }), undefined)
})

test('maps existing subordinate modes to their nearest canonical page', () => {
  assert.equal(leafForLocation({ active: 'outline', outlineMode: 'recovery' })?.id, 'chapter-outline')
  assert.equal(leafForLocation({ active: 'preparation', preparationMode: 'continuation' }), undefined)
  assert.equal(leafForLocation({ active: 'preparation', preparationMode: 'skeleton' })?.id, 'chapter-outline')
})

test('chronicle follows planning and places the map last without an old status page', () => {
  const chronicle = workspaceNavigationTree.find(group => group.id === 'chronicle')!
  assert.deepEqual(chronicle.children.filter(item => !item.auxiliary).map(item => item.id), ['event-timeline', 'characters', 'chapter-panel', 'world-map'])
  assert.deepEqual(chronicle.children.filter(item => item.auxiliary).map(item => item.label), ['伏笔备忘'])
  assert.equal(chronicle.children.at(-1)?.id, 'world-map')
  assert.equal(workspaceNavigationLeaves.some(item => item.id === 'character-lines'), false)
})

test('primary planning order is total, volume, chapter; supporting views retain their routes and list scope', () => {
 const planning=workspaceCreationNavigation.find(group=>group.id==='planning')!
 assert.deepEqual(planning.children.map(leaf=>leaf.id),['total-outline','volume-outline','chapter-outline'])
 assert.equal(workspaceListForLeaf('volume-outline'),'volume')
 for(const leaf of ['chapter-outline']) assert.equal(workspaceListForLeaf(leaf),'chapter')
 assert.equal(workspaceListForLeaf('chapters'),'manuscript')
 assert.equal(workspaceListForLeaf('preparation'),'')
 assert.equal(workspaceListForLeaf('total-outline'),'')
})

test('chronicle exposes exactly one 截至第 N 章 panel entry right after the archive', () => {
  const chronicle = workspaceNavigationTree.find(group => group.id === 'chronicle')!
  const ids = chronicle.children.map(item => item.id)
  assert.deepEqual(ids.slice(0, 4), ['event-timeline', 'characters', 'chapter-panel', 'foreshadows'])
  assert.equal(ids.at(-1), 'world-map')
  // 现有档案馆入口保留，且面板是唯一的新入口。
  assert.equal(workspaceNavigationLeaves.filter(item => item.id === 'characters').length, 1)
  assert.equal(workspaceNavigationLeaves.filter(item => item.target.timelineMode === 'panel').length, 1)
  const panel = workspaceNavigationLeaves.find(item => item.id === 'chapter-panel')!
  assert.equal(panel.auxiliary, undefined)
  assert.deepEqual(targetForLeaf('chapter-panel'), { active: 'timeline', timelineMode: 'panel' })
  assert.equal(leafForLocation({ active: 'timeline', timelineMode: 'panel' })?.id, 'chapter-panel')
  assert.equal(groupForLocation({ active: 'timeline', timelineMode: 'panel' }).id, 'chronicle')
  // 面板不是第二个档案页：档案路由与账本入口仍只属于 characters。
  assert.equal(leafForLocation({ active: 'timeline', timelineMode: 'archive' })?.id, 'characters')
})

test('foundation shows an independent character tab above world view', () => {
  const foundation = workspaceNavigationTree.find(group => group.id === 'foundation')!
  assert.deepEqual(foundation.children.slice(0, 2).map(leaf => leaf.id), ['characters-foundation', 'world'])
  assert.deepEqual(targetForLeaf('characters-foundation'), { active: 'characters' })
  assert.equal(leafForLocation({ active: 'characters' })?.id, 'characters-foundation')
  assert.equal(parentForLeaf('characters-foundation')?.id, 'foundation')
})
