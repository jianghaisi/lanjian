import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import {
  parseCharactersMd,
  parseIdeasMd,
  parseRealmsMd,
  parseSourcesMd,
  parseSystemMd,
  serializeCharactersMd,
  serializeIdeasMd,
  serializeRealmsMd,
  serializeSourcesMd,
  serializeSystemMd
} from '../../../src/renderer/app/services/markdown-structured-adapters'

const rendererRoot = new URL('../../../src/renderer/', import.meta.url)
const readRenderer = (rel: string) => readFile(new URL(rel, rendererRoot), 'utf8')

test('characters, realms, system template, ideas, and sources round-trip losslessly through pure Markdown', () => {
  // 1. Characters round-trip & stable ID preservation
  assert.equal(serializeCharactersMd([]), '', 'empty character list serializes to clean empty string')
  const existingChars = [
    { id: 'char-1', name: '陆知微', introduction: '旧简介' },
    { id: 'char-2', name: '沈骁', introduction: '北境统帅' }
  ]
  const parsedChars = parseCharactersMd(
    `## 陆知微\n天枢阁第七代观星人，性格克制。\n\n## 沈骁\n北境统帅\n\n## 顾清寒\n隐世剑修`,
    existingChars,
    () => 'char-new'
  )
  assert.equal(parsedChars.length, 3)
  assert.equal(parsedChars[0]?.id, 'char-1', 'matched character preserves existing ID')
  assert.equal(parsedChars[0]?.introduction, '天枢阁第七代观星人，性格克制。')
  assert.equal(parsedChars[2]?.id, 'char-new')
  assert.match(serializeCharactersMd(parsedChars), /## 顾清寒\n隐世剑修/)

  // 2. Power System & Realms round-trip
  const parsedRealms = parseRealmsMd(
    `# 力量体系总述\n引星辉入脉，逆天改命。\n\n# 境界等级\n## 1. 观星境\n初识星轨，可御罗盘。\n\n## 2. 璇玑境`,
    [{ id: 'r-1', name: '观星境', description: '旧描述' }],
    () => 'r-2'
  )
  assert.equal(parsedRealms.overview, '引星辉入脉，逆天改命。')
  assert.equal(parsedRealms.useRealms, true)
  assert.equal(parsedRealms.realms.length, 2)
  assert.equal(parsedRealms.realms[0]?.id, 'r-1')
  assert.equal(parsedRealms.realms[1]?.name, '璇玑境')
  assert.equal(parsedRealms.realms[1]?.description, '待补充', 'heading-only realm receives IPC-safe fallback description')
  const serializedRealms = serializeRealmsMd(parsedRealms)
  assert.match(serializedRealms, /# 力量体系总述/)
  assert.match(serializedRealms, /## 1\. 观星境/)

  // 3. Cheat System & System UI Template round-trip (fenced code block unwrapped cleanly)
  const parsedSys = parseSystemMd(
    `# 金手指与特殊优势\n青铜星盘可回溯三息天机，代价是消耗寿元。\n\n# 系统界面固定模板\n\`\`\`text\n【星盘推演：{目标}】\n反噬代价：{代价}\n\`\`\``
  )
  assert.equal(parsedSys.useSystem, true)
  assert.equal(parsedSys.overview, '青铜星盘可回溯三息天机，代价是消耗寿元。')
  assert.equal(parsedSys.systemTemplate, '【星盘推演：{目标}】\n反噬代价：{代价}')
  assert.match(serializeSystemMd(parsedSys), /```text\n【星盘推演：\{目标\}】/)

  // 4. Ideas round-trip (including freeform text without ## heading)
  const freeformIdeas = parseIdeasMd('雨夜青铜罗盘忽然逆转半寸')
  assert.equal(freeformIdeas.length, 1)
  assert.equal(freeformIdeas[0]?.title, '灵感便签')
  assert.equal(freeformIdeas[0]?.content, '雨夜青铜罗盘忽然逆转半寸')

  const existingIdea = {
    id: '11111111-1111-4111-8111-111111111111',
    title: '皇陵暗格',
    content: '旧内容',
    targetType: 'event' as const,
    createdAt: '2026-12-29T00:00:00Z',
    updatedAt: '2026-12-29T00:00:00Z'
  }
  const parsedIdeas = parseIdeasMd(`## 皇陵暗格\n罗盘底层刻有大燕皇陵水脉图。`, [existingIdea])
  assert.equal(parsedIdeas[0]?.id, existingIdea.id)
  assert.equal(parsedIdeas[0]?.targetType, 'event')
  assert.match(serializeIdeasMd([existingIdea]), /## 皇陵暗格/)

  // 5. Manual & Web Sources round-trip (extracts URLs or provides web-safe fallback reference)
  const parsedWeb = parseSourcesMd(
    `## 浑天仪考据\n唐代一行与梁令瓒铸浑天铜仪。\n\n- [中国古代天文仪器](https://example.com/astro)`,
    [],
    'web'
  )
  assert.equal(parsedWeb.length, 1)
  assert.equal(parsedWeb[0]?.references?.[0]?.url, 'https://example.com/astro')
  const serializedSources = serializeSourcesMd([
    {
      id: 'src-1',
      provider: 'web',
      sourceType: 'web',
      title: '浑天仪考据',
      capturedAt: '2026-12-29T00:00:00Z',
      excerpt: '唐代一行与梁令瓒铸浑天铜仪。',
      userNotes: '第一卷天枢阁器物原型',
      references: [{ title: '中国古代天文仪器', url: 'https://example.com/astro' }],
      contentHash: 'h1'
    }
  ])
  assert.match(serializedSources, /> 笔记：第一卷天枢阁器物原型/)
  assert.match(serializedSources, /\[中国古代天文仪器\]\(https:\/\/example\.com\/astro\)/)
})

test('editor views eliminate legacy tutorial banners, chronicle boxes, handover bars, and !planningDraft deadlocks', async () => {
  const [editorArea, outlineWorkspace, plannedEditor, explorer] = await Promise.all([
    readRenderer('app/components/WorkbenchEditorArea.vue'),
    readRenderer('features/planning/components/OutlineWorkspace.vue'),
    readRenderer('features/planning/components/PlannedChapterEditor.vue'),
    readRenderer('app/components/NovelFolderExplorer.vue')
  ])

  // Zero tutorial & clutter wrappers in editor views
  assert.doesNotMatch(editorArea, /vsc-chapter-plan-strip|vsc-breadcrumb-loader-tag|无需额外结算/)
  assert.doesNotMatch(outlineWorkspace, /PlanningWritingHelp|ExternalOutlineRecovery/)
  assert.doesNotMatch(plannedEditor, /PlanningWritingHelp|planned-toolbar|尚未开始正文/)

  // Zero !planningDraft or !foundationReady button deadlocks
  assert.doesNotMatch(outlineWorkspace, /\|\|\s*!planningDraft\b|\|\|\s*!foundationReady\b/)
  assert.doesNotMatch(explorer, /\|\|\s*!planningDraft\b/)

  // Unified pure .md editor mounted for settings & materials
  assert.match(editorArea, /<UnifiedMarkdownDocEditor\b/)
  assert.match(editorArea, /data-testid="toolbar-ai-assist"/)
  assert.match(editorArea, /data-testid="chapter-outline-open-prose"/)
  assert.match(editorArea, /data-testid="prose-open-chapter-outline"/)
})
