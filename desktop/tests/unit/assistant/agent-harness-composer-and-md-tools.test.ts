import assert from 'node:assert/strict'
import test from 'node:test'
import { createHash } from 'node:crypto'
import {
  compileHarnessOutgoingMessage,
  parseHarnessDisplayTurn,
  parseHarnessModeFromMessage
} from '../../../src/contracts/assistant/agent-harness-protocol'
import {
  decodeAssistantConversationRequest,
  type AiToolStep,
  type AssistantConversationRequest
} from '../../../src/contracts/assistant/assistant-conversation-contracts'
import {
  detectAtMentionQuery,
  detectSlashSkillQuery,
  filterHarnessDocuments,
  filterHarnessSlashSkills,
  splitToolTraceSegments,
  stripAtMentionToken
} from '../../../src/renderer/features/assistant/services/agent-harness-composer'
import {
  AssistantConversationService,
  type AssistantConversationPorts
} from '../../../src/main/modules/assistant/application/assistant-conversation-service'
import { createBuiltinRegistry } from '../../../src/main/modules/writing-plugins/adapters/builtin'
import { fieldCapabilities } from '../../../src/main/modules/writing-plugins/adapters/builtin/fields'
import {
  domainCapabilities,
  type MarkdownWorkspaceDocument,
  type MarkdownWorkspacePort,
  type WritingDomainPorts
} from '../../../src/main/modules/writing-plugins/adapters/builtin/domain-ports'

const sha = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex')

test('harness protocol compiles mode, active .md, selection, and @file references within 12000-char IPC budget and strips cleanly for display', () => {
  // Plain default prompt stays untouched for 1:1 backward compatibility
  assert.equal(
    compileHarnessOutgoingMessage({ prompt: '先聊聊主角性格', mode: 'agent' }),
    '先聊聊主角性格'
  )

  const hugeBody = '北境星图残卷细节。'.repeat(1800)
  const compiled = compileHarnessOutgoingMessage({
    prompt: '请核对这两份设定有没有时间线冲突',
    mode: 'ask',
    activeDoc: { relativePath: '设定/世界观.md', snippet: hugeBody },
    selectedText: '天枢元年冬，观星台崩塌。',
    attachedDocs: [
      { relativePath: '设定/伏笔与关系.md', label: '伏笔与关系.md', content: hugeBody },
      { relativePath: '总纲.md', label: '总纲.md', content: hugeBody }
    ]
  })

  assert.ok(compiled.length <= 12000, `compiled prompt must fit IPC 12000-char limit, got ${compiled.length}`)
  assert.equal(parseHarnessModeFromMessage(compiled), 'ask')

  // Must pass strict IPC contract validation
  const req = decodeAssistantConversationRequest({
    operationId: 'op-harness-1',
    workItemId: 'book-1',
    page: 'world',
    message: compiled,
    targets: [],
    chapterId: null,
    selectedCharacters: 12,
    history: []
  })
  assert.equal(req.message, compiled)

  const parsed = parseHarnessDisplayTurn(compiled)
  assert.equal(parsed.mode, 'ask')
  assert.equal(parsed.activePath, '设定/世界观.md')
  assert.deepEqual(parsed.attachedPaths, ['设定/伏笔与关系.md', '总纲.md'])
  assert.equal(parsed.cleanText, '请核对这两份设定有没有时间线冲突')
})

test('composer helpers detect @mentions, /slash skills, and clickable .md paths in tool traces', () => {
  const draft = '请对照 @伏笔 梳理第三章线索'
  const cursor = draft.indexOf('@伏笔') + 3
  const detected = detectAtMentionQuery(draft, cursor)
  assert.deepEqual(detected, { start: 4, end: 7, query: '伏笔' })
  assert.equal(stripAtMentionToken(draft, detected!), '请对照 梳理第三章线索')

  assert.equal(detectSlashSkillQuery('/续'), '续')
  assert.equal(detectSlashSkillQuery('普通句子 /续写'), null)
  assert.equal(filterHarnessSlashSkills('伏笔')[0]?.command, '/伏笔')

  const docs = [
    { key: '1', label: '总纲.md', relativePath: '总纲.md', badge: '总纲', readContent: async () => '', open: () => {} },
    { key: '2', label: '伏笔与关系.md', relativePath: '设定/伏笔与关系.md', badge: '设定', readContent: async () => '', open: () => {} }
  ]
  assert.equal(filterHarnessDocuments(docs, '伏笔').length, 1)
  assert.equal(filterHarnessDocuments(docs, '伏笔')[0]?.relativePath, '设定/伏笔与关系.md')

  const traceSegs = splitToolTraceSegments('更新 设定/伏笔与关系.md')
  assert.deepEqual(traceSegs, [
    { text: '更新 ' },
    { text: '设定/伏笔与关系.md', mdPath: '设定/伏笔与关系.md' }
  ])
})

function createMemoryMarkdownPort(seed: Record<string, string>): {
  port: MarkdownWorkspacePort
  docs: Map<string, string>
} {
  const docs = new Map<string, string>(Object.entries(seed))
  const buildDoc = (relativePath: string): MarkdownWorkspaceDocument => {
    const content = docs.get(relativePath) ?? ''
    return {
      uri: `lanjian://markdown/${encodeURIComponent(relativePath)}`,
      relativePath,
      kind: relativePath.startsWith('设定/') ? 'setting-md' : 'total-outline',
      title: relativePath.split('/').at(-1) || relativePath,
      content,
      revision: sha(content),
      characterCount: content.length,
      isEmpty: content.trim().length === 0
    }
  }
  return {
    docs,
    port: {
      async listTree() {
        return [...docs.keys()].map(p => {
          const { content: _c, ...node } = buildDoc(p)
          return node
        })
      },
      async readDocument(target: string) {
        const match = [...docs.keys()].find(k => k === target || k.endsWith(`/${target}`) || k.includes(target))
        if (!match) throw new Error(`not found: ${target}`)
        return buildDoc(match)
      },
      async search(query: string) {
        const hits = []
        for (const [path, content] of docs.entries()) {
          const idx = content.indexOf(query)
          if (idx >= 0) {
            hits.push({
              relativePath: path,
              kind: 'setting-md',
              revision: sha(content),
              line: 1,
              excerpt: content.slice(0, 80)
            })
          }
        }
        return hits
      },
      async writeDocument(target: string, nextContent: string, expectedRevision?: string) {
        const current = await this.readDocument(target)
        if (expectedRevision && expectedRevision !== current.revision) {
          throw new Error('revision conflict')
        }
        docs.set(current.relativePath, nextContent)
        return buildDoc(current.relativePath)
      }
    }
  }
}

test('backend .md workspace tools execute read/search/write in Agent mode and enforce read-only gating in Plan/Ask modes', async () => {
  const mem = createMemoryMarkdownPort({
    '总纲.md': '',
    '设定/伏笔与关系.md': '# 伏笔追踪\n## 寒潭断剑（待回收）'
  })
  const mutatedPaths: string[] = []
  const seenToolLists: string[][] = []

  const makeService = (replies: AiToolStep[]) => {
    const ports: AssistantConversationPorts = {
      async assertScope() {},
      async context() {
        return '背景'
      },
      async prepare() {
        return {
          async step(_messages, tools) {
            seenToolLists.push(tools.map(t => t.function.name))
            return replies.shift()!
          }
        }
      },
      async startField(input) {
        return { id: input.operationId, target: input.target, status: 'running', createdAt: '', updatedAt: '' }
      },
      async cancelField() {}
    }

    const minimalDomains = {
      projects: { runBookTask: async (_l: string, start: () => Promise<unknown>) => start() },
      workspace: {
        bookProfile: async () => ({}),
        foundation: async () => ({}),
        realms: async () => ({ levels: [] }),
        powerSystem: async () => ({ overview: '' }),
        cheatSystem: async () => ({ overview: '' }),
        systemTemplate: async () => ({ template: '' }),
        planningOutline: async () => null
      },
      research: { listSources: async () => ({ sources: [] }) },
      documents: { chapter: async () => ({ id: 1, title: '第一章', content: '', position: 1, word_count: 0 }) },
      planning: { start: async () => ({}), status: async () => ({}), cancel: () => {} },
      expansion: { start: async () => ({}), status: async () => ({}), cancel: async () => {} },
      writing: { start: async () => ({}), status: async () => ({}), cancel: async () => {} },
      review: { prepare: async () => ({}), run: async () => ({}) },
      markdownTree: mem.port,
      notifyMarkdownMutated: (rel: string) => mutatedPaths.push(rel)
    } as unknown as WritingDomainPorts

    return new AssistantConversationService(
      ports,
      input => createBuiltinRegistry(ports, input, minimalDomains),
      new Set([...fieldCapabilities, ...domainCapabilities])
    )
  }

  const baseReq = (message: string): AssistantConversationRequest => ({
    operationId: `op-${Math.random()}`,
    workItemId: 'book-1',
    page: 'world',
    message,
    targets: [],
    chapterId: null,
    selectedCharacters: 0,
    history: []
  })

  const call = (name: string, args: unknown) => ({
    content: '',
    toolCalls: [{ id: `c-${name}`, type: 'function' as const, function: { name, arguments: JSON.stringify(args) } }]
  })

  // 1. Agent mode: can write empty 总纲.md directly, read + update non-empty 设定/伏笔与关系.md, and fire notifyMarkdownMutated
  const agentService = makeService([
    call('list_book_markdown', {}),
    call('write_book_markdown', { path: '总纲.md', content: '# 全书总纲\n主线开启。' }),
    call('read_book_markdown', { path: '设定/伏笔与关系.md' }),
    call('write_book_markdown', {
      path: '设定/伏笔与关系.md',
      content: '# 伏笔追踪\n## 寒潭断剑（第3章已回收）'
    }),
    { content: '已更新总纲与伏笔关系文档。', toolCalls: [] }
  ])

  const agentRes = await agentService.run(baseReq('帮我起草总纲并更新寒潭断剑伏笔状态'))
  assert.equal(agentRes.message, '已更新总纲与伏笔关系文档。')
  assert.equal(mem.docs.get('总纲.md'), '# 全书总纲\n主线开启。')
  assert.equal(mem.docs.get('设定/伏笔与关系.md'), '# 伏笔追踪\n## 寒潭断剑（第3章已回收）')
  assert.deepEqual(mutatedPaths, ['总纲.md', '设定/伏笔与关系.md'])
  assert.deepEqual(agentRes.tools, [
    '列出全书 .md 目录',
    '更新 总纲.md',
    '读取 设定/伏笔与关系.md',
    '更新 设定/伏笔与关系.md'
  ])

  // 2. Ask / Plan read-only modes: mutating tools are stripped from exposed definitions AND rejected if forged
  seenToolLists.length = 0
  const askService = makeService([
    call('search_book_markdown', { query: '寒潭断剑' }),
    { content: '寒潭断剑在第 3 章已回收。', toolCalls: [] }
  ])
  const askRes = await askService.run(baseReq('[HARNESS_MODE: ask]\n寒潭断剑目前是什么状态？'))
  assert.equal(askRes.message, '寒潭断剑在第 3 章已回收。')
  assert.ok(seenToolLists[0]?.includes('read_book_markdown'))
  assert.ok(seenToolLists[0]?.includes('search_book_markdown'))
  assert.ok(!seenToolLists[0]?.includes('write_book_markdown'), 'Ask mode must not expose write_book_markdown')
  assert.ok(!seenToolLists[0]?.includes('edit_field'), 'Ask mode must not expose edit_field')

  // Forged write_book_markdown call in Plan mode is rejected by dispatcher
  const forgedPlanService = makeService([
    call('write_book_markdown', { path: '总纲.md', content: '非法改写' })
  ])
  await assert.rejects(() => forgedPlanService.run(baseReq('[HARNESS_MODE: plan]\n只做章纲规划')))
  assert.equal(mem.docs.get('总纲.md'), '# 全书总纲\n主线开启。')
})

test('conversationTitle strips harness mode header and context envelope, and activeDoc deduplicates with attachedDocs', async () => {
  const { conversationTitle } = await import(
    '../../../src/renderer/features/assistant/services/assistant-conversation'
  )

  const compiled = compileHarnessOutgoingMessage({
    prompt: '请推进寒潭断剑伏笔并补充苏清寒护道关系',
    mode: 'agent',
    activeDoc: {
      relativePath: '设定/伏笔与关系.md',
      snippet: '# 伏笔追踪\n重复正文测试'
    },
    attachedDocs: [
      {
        relativePath: '设定/伏笔与关系.md',
        label: '伏笔与关系.md',
        content: '# 伏笔追踪\n重复正文测试'
      }
    ]
  })

  // Active doc uses self-closing tag instead of duplicating snippet text when already attached
  assert.ok(compiled.includes('<active_md path="设定/伏笔与关系.md" />'))
  assert.equal(compiled.split('重复正文测试').length - 1, 1)

  const autoTitle = conversationTitle([{ role: 'user', content: compiled }])
  assert.ok(!autoTitle.includes('HARNESS_MODE'))
  assert.ok(autoTitle.startsWith('请推进寒潭断剑伏笔'))
})
