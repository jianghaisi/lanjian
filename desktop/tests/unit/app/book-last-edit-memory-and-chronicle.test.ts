import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import {
  normalizeBookSessionKey,
  readBookLastEdit,
  writeBookLastEdit
} from '../../../src/renderer/app/services/book-last-edit-memory'
import { preferredChapterForOpen } from '../../../src/contracts/manuscript/chapter-tree-window'

const renderer = (path: string) => readFileSync(new URL(`../../../src/renderer/${path}`, import.meta.url), 'utf8')

function createMemoryStorage(seed?: string) {
  const map = new Map<string, string>()
  if (seed !== undefined) map.set('lanjian.bookLastEdit.v1', seed)
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value)
    }
  }
}

test('book-last-edit-memory normalizes Windows paths, merges cursor views, and isolates per-book tabs', () => {
  const storage = createMemoryStorage()
  assert.equal(
    normalizeBookSessionKey('G:/Project/Novels/彩礼越贵我越强/'),
    normalizeBookSessionKey('g:\\project\\novels\\彩礼越贵我越强')
  )

  writeBookLastEdit(
    'G:/Project/Novels/彩礼越贵我越强/',
    {
      chapterId: 18,
      chapterPosition: 18,
      chapterTitle: '当场退婚',
      active: 'desk',
      activeTabUri: 'doc:manuscript:18',
      activeTabLabel: '第18章-当场退婚.md',
      openTabs: [
        {
          uri: 'doc:manuscript:18',
          kind: 'manuscript-prose-md',
          label: '第18章-当场退婚.md',
          relativePath: '正文/第01卷/第18章-当场退婚.md',
          icon: 'file-text',
          closable: true,
          payload: { chapterId: 18 }
        }
      ],
      editorViews: {
        'chapter:18': { anchor: 420, head: 420, top: 680, left: 0 }
      }
    },
    storage
  )

  // Subsequent surface switch preserves existing editorViews while updating active surface
  writeBookLastEdit(
    'g:\\project\\novels\\彩礼越贵我越强',
    {
      active: 'timeline',
      timelineMode: 'foreshadows',
      editorViews: {
        'chapter:19': { anchor: 88, head: 96, top: 120, left: 0 }
      }
    },
    storage
  )

  const restored = readBookLastEdit('G:\\Project\\Novels\\彩礼越贵我越强', storage)
  assert.ok(restored)
  assert.equal(restored.chapterId, 18)
  assert.equal(restored.active, 'timeline')
  assert.equal(restored.timelineMode, 'foreshadows')
  assert.equal(restored.openTabs?.length, 1)
  assert.deepEqual(restored.editorViews?.['chapter:18'], { anchor: 420, head: 420, top: 680, left: 0 })
  assert.deepEqual(restored.editorViews?.['chapter:19'], { anchor: 88, head: 96, top: 120, left: 0 })

  // Malformed storage fails gracefully without throwing
  const broken = createMemoryStorage('{not-valid-json')
  assert.equal(readBookLastEdit('G:/Project/Novels/Any', broken), null)
})

test('preferredChapterForOpen honors explicit lastEditedChapterId and falls back to latest chapter instead of chapter 1', () => {
  const chapters = [
    { id: 1, title: '第一章', position: 1 },
    { id: 2, title: '第二章', position: 2 },
    { id: 3, title: '第三章', position: 3 }
  ]
  assert.equal(preferredChapterForOpen(chapters as never, 2)?.id, 2)
  assert.equal(preferredChapterForOpen(chapters as never, null)?.id, 3)
})

test('editor canvas and split reference pane omit redundant file-path breadcrumb strip', () => {
  const editorArea = renderer('app/components/WorkbenchEditorArea.vue')
  const splitPane = renderer('app/components/WorkbenchReferenceSplitPane.vue')

  assert.ok(!editorArea.includes('vsc-breadcrumb-bar'), 'WorkbenchEditorArea must not render redundant breadcrumb bar')
  assert.ok(!splitPane.includes('vsc-breadcrumb-bar'), 'WorkbenchReferenceSplitPane must not render redundant breadcrumb bar')
})

test('sound preferences removes retired splash/pet remnants and uses VS Code pill switches', () => {
  const sound = renderer('app/components/SoundPreferences.vue')
  const css = renderer('assets/astryx-vscode-workbench.css')

  for (const retired of ['开场与品牌播报', '试听 Lanjian', '角色语音单独设置']) {
    assert.ok(!sound.includes(retired), `retired phrase must be removed: ${retired}`)
  }
  assert.ok(sound.includes('data-testid="sound-enabled"'))
  assert.ok(sound.includes('data-testid="sound-volume"'))
  assert.ok(css.includes('.sound-toggle-wrap'))
})

test('book model routing exposes local inference directly in source dropdown and default-template shortcut', () => {
  const routingForm = renderer('features/models/components/ModelRoutingForm.vue')
  const connectionsSettings = renderer('features/models/components/ModelConnectionsSettings.vue')

  assert.ok(
    connectionsSettings.includes("value: 'local', label: '本地推理（模型商店）") &&
      routingForm.includes("if (nextVal === 'local')"),
    'ModelConnectionsSettings and ModelRoutingForm must expose local inference directly in source dropdown'
  )
  assert.ok(connectionsSettings.includes('套用新书默认模型'), 'Book model page must offer 1-click apply from default book routing')
})

test('explorer flattens top-level book folders, retires 5-tab chronicle UI, and exposes pure Markdown 伏笔与关系.md + 25-genre prompt switcher', async () => {
  const explorer = renderer('app/components/NovelFolderExplorer.vue')
  const contributions = renderer('app/registry/builtin-workbench-contributions.ts')
  const routing = renderer('app/services/folder-markdown-routing.ts')
  const editorArea = renderer('app/components/WorkbenchEditorArea.vue')
  const settingsWorkbench = renderer('app/components/SettingsWorkbench.vue')
  const {
    FORESHADOW_RELATIONS_PROVIDER,
    seedForeshadowRelationsMd,
    serializeForeshadowRelationsCard,
    splitForeshadowRelationsToCardFields
  } = await import('../../../src/contracts/markdown/markdown-structured-adapters')

  assert.ok(!explorer.includes('vsc-tree-root-row'), 'Explorer must not wrap folders in redundant outer book-title collapsible row')
  assert.ok(!explorer.includes('vsc-explorer-bottom-sections'), 'Explorer must retire bottom chronicle drawer')
  assert.ok(!contributions.includes('activity-chronicle'), 'Activity Bar must retire legacy 5-tab chronicle entry')
  assert.ok(!editorArea.includes('chronicle-workbench-loader'), 'Editor canvas must stay pure .md + 作品定义')
  assert.ok(routing.includes("fileName: '伏笔与关系.md'"), 'Setting markdown routing must expose 设定/伏笔与关系.md')

  // Lossless legacy foreshadow + entity relation seeding & long verbatim round-trip
  const seeded = seedForeshadowRelationsMd({
    foreshadows: [
      {
        id: 'f1',
        title: '寒潭青铜断剑',
        normalizedTitle: '寒潭青铜断剑',
        status: 'open',
        plantedChapterId: 1,
        payoffChapterId: null,
        dataJson: '{}',
        createdAt: '2026-12-30',
        updatedAt: '2026-12-30'
      }
    ],
    actions: [
      {
        id: 'a1',
        operationKey: 'op1',
        foreshadowId: 'f1',
        foreshadowTitle: '寒潭青铜断剑',
        chapterId: 1,
        action: 'plant',
        description: '剑脊浮现北境古星图',
        evidence: '',
        sourceType: 'manual',
        createdAt: '2026-12-30'
      }
    ],
    entities: [
      { id: 'e1', entityType: 'character', canonicalName: '陆知微', profileJson: '{}', status: 'approved', createdAt: '', updatedAt: '' },
      { id: 'e2', entityType: 'organization', canonicalName: '天枢阁', profileJson: '{}', status: 'approved', createdAt: '', updatedAt: '' }
    ],
    relations: [
      { id: 'r1', subjectEntityId: 'e1', predicate: '暗中调查', objectEntityId: 'e2', notes: '追查失踪星官', createdAt: '', updatedAt: '' }
    ]
  })
  assert.match(seeded, /# 伏笔追踪/)
  assert.match(seeded, /寒潭青铜断剑（待回收 · 第 1 章埋设）/)
  assert.match(seeded, /# 人物与势力关系/)
  assert.match(seeded, /\*\*陆知微\*\* → 暗中调查 → \*\*天枢阁\*\*：追查失踪星官/)

  const longDoc = `${seeded}\n\n${'补充线索段落。\n'.repeat(2800)}`
  const fields = splitForeshadowRelationsToCardFields(longDoc)
  assert.ok(fields)
  assert.equal(FORESHADOW_RELATIONS_PROVIDER, 'foreshadow-relations-md')
  assert.equal(serializeForeshadowRelationsCard(fields), longDoc)
  assert.equal(splitForeshadowRelationsToCardFields('   \n  '), null)

  // In-page 25-genre Qidian switcher inside 写作 / 题材提示词
  assert.ok(settingsWorkbench.includes('data-testid="prompt-workshop-genre-switcher"'))
  assert.ok(settingsWorkbench.includes('data-testid="prompt-genre-select"'))
  assert.ok(settingsWorkbench.includes('data-testid="prompt-subgenre-select"'))
})
