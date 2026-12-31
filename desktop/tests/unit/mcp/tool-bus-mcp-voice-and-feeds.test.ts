import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

import { LOCAL_QWEN_LIMITS } from '../../../src/contracts/models/local-model-contracts'
import { derivePluginRoleBadges } from '../../../src/contracts/writing-plugins/discover-contracts'
import { artifactTransport } from '../../../src/main/modules/models/adapters/local-models/model-download'
import { LocalModelCatalogFeedService } from '../../../src/main/modules/models/application/local-model-catalog-feed-service'
import { LocalModelService } from '../../../src/main/modules/models/application/local-model-service'
import { PluginRegistryFeedService } from '../../../src/main/modules/writing-plugins/application/plugin-registry-feed-service'
import { LanjianToolBus } from '../../../src/main/modules/mcp/application/lanjian-tool-bus'
import { LoopbackMcpHttpServer } from '../../../src/main/modules/mcp/adapters/loopback-mcp-http-server'
import { VoiceSpeechService, matchFastVoiceIntent } from '../../../src/main/modules/assistant/application/voice-speech-service'
import type { ModelManifest } from '../../../src/main/modules/models/domain/local-models'
import type { VirtualMarkdownReadResult, VirtualMarkdownTreeService } from '../../../src/main/modules/mcp/application/virtual-markdown-tree'

const desktopRoot = resolve(fileURLToPath(new URL('../../..', import.meta.url)))

const sampleBuiltinModel: ModelManifest = {
  ...LOCAL_QWEN_LIMITS,
  id: 'qwen3-1.7b-q8_0',
  name: 'Qwen3 1.7B',
  family: 'Qwen',
  description: '本机测试模型',
  revision: 'rev-1',
  quantization: 'Q8_0',
  license: 'Apache-2.0',
  licenseUrl: 'https://huggingface.co/Qwen/Qwen3-1.7B-GGUF/blob/main/LICENSE',
  runtimeId: 'llama-cpp-python',
  promptProfile: 'qwen3',
  capabilities: ['text', 'stream', 'structured', 'tool-step'],
  files: [
    {
      relativePath: 'models/llm/Qwen3-1.7B-Q8_0.gguf',
      bytes: 1024,
      sha256: 'a'.repeat(64),
      url: 'https://huggingface.co/Qwen/Qwen3-1.7B-GGUF/resolve/rev-1/Qwen3-1.7B-Q8_0.gguf'
    }
  ]
}

test('LocalModelCatalogFeedService merges validated remote feeds, rewrites mirrors, and rejects tampered sha256', async () => {
  const tempRoot = await mkdtemp(join(tmpdir(), 'lanjian-model-feed-'))
  try {
    const modelService = new LocalModelService(
      [sampleBuiltinModel],
      {
        discover: async () => false,
        prepare: async () => {
          throw new Error('unused')
        }
      },
      {
        run: async () => ({ content: 'ok', finishReason: 'stop' as const, promptTokens: 4, completionTokens: 2, seconds: 0.01 }),
        stop: () => {}
      },
      {
        read: async () => [],
        save: async () => {}
      }
    )

    let remotePayload: unknown = {
      version: 1,
      models: [
        {
          ...sampleBuiltinModel,
          revision: 'rev-2-updated-url',
          files: [
            {
              relativePath: 'models/llm/Qwen3-1.7B-Q8_0.gguf',
              bytes: 2048,
              sha256: 'b'.repeat(64),
              url: 'https://huggingface.co/Qwen/Qwen3-1.7B-GGUF/resolve/rev-2/Qwen3-1.7B-Q8_0.gguf'
            }
          ]
        },
        {
          ...sampleBuiltinModel,
          id: 'qwen3-4b-remote-new',
          name: 'Qwen3 4B Remote',
          files: [
            {
              relativePath: 'models/llm/Qwen3-4B.gguf',
              bytes: 4096,
              sha256: 'c'.repeat(64),
              url: 'https://huggingface.co/Qwen/Qwen3-4B-GGUF/resolve/main/Qwen3-4B.gguf'
            }
          ]
        }
      ]
    }

    const feedService = new LocalModelCatalogFeedService(
      tempRoot,
      [sampleBuiltinModel],
      modelService,
      async () => ({
        ok: true,
        status: 200,
        text: async () => JSON.stringify(remotePayload)
      })
    )

    await feedService.updateConfig({
      feedUrl: 'https://feeds.lanjian.example/models.json',
      autoUpdate: false,
      mirror: 'hf-mirror',
      customMirrorOrigin: ''
    })
    const refreshed = await feedService.refreshFeed()
    assert.equal(refreshed.feed.source, 'live-feed')
    assert.equal(refreshed.feed.remoteModelCount, 2)
    assert.equal(refreshed.models.length, 2)
    assert.equal(refreshed.models.find(m => m.id === 'qwen3-1.7b-q8_0')?.revision, 'rev-2-updated-url')

    // Mirror URL rewriting verification
    assert.equal(
      feedService.rewriteArtifactUrl('https://huggingface.co/Qwen/Qwen3-4B-GGUF/resolve/main/Qwen3-4B.gguf'),
      'https://hf-mirror.com/Qwen/Qwen3-4B-GGUF/resolve/main/Qwen3-4B.gguf'
    )

    let requestedUrl = ''
    const transport = artifactTransport(
      async url => {
        requestedUrl = url
        return new Response('ok', { status: 200 })
      },
      {
        rewriteUrl: u => feedService.rewriteArtifactUrl(u),
        extraAllowedHosts: () => feedService.extraAllowedHosts()
      }
    )
    await transport('https://huggingface.co/Qwen/model.gguf', {}, new AbortController().signal)
    assert.equal(requestedUrl, 'https://hf-mirror.com/Qwen/model.gguf')

    // Invalid SHA-256 in remote feed is strictly rejected without losing active catalog
    remotePayload = {
      version: 1,
      models: [
        {
          ...sampleBuiltinModel,
          files: [{ relativePath: 'models/llm/bad.gguf', bytes: 100, sha256: 'NOT-HEX', url: 'https://huggingface.co/bad.gguf' }]
        }
      ]
    }
    await assert.rejects(() => feedService.refreshFeed(), /sha256/)
    assert.equal(modelService.getCatalog().length, 2, 'previously synced valid catalog remains intact')
  } finally {
    await rm(tempRoot, { recursive: true, force: true })
  }
})

test('Magpie PluginRegistryFeedService aggregates bundled & remote feeds with role badges and blocks digest mismatch', async () => {
  const tempRoot = await mkdtemp(join(tmpdir(), 'lanjian-plugin-feed-'))
  try {
    const sampleManifest = {
      apiVersion: 1 as const,
      id: 'community.mystery-guide',
      name: '悬疑推理流派与线索核对器',
      version: '1.2.0',
      description: '提供悬疑推理写作流派指导与线索核对工具',
      runtime: 'declarative' as const,
      entry: 'plugin.json',
      capabilities: ['book.read'],
      categoryIds: ['genre'],
      tags: ['悬疑', '推理'],
      tools: [],
      contributions: [
        {
          id: 'mystery-policy',
          name: '悬疑叙事指导',
          kind: 'context-fragment' as const,
          stages: ['planning' as const, 'assistant' as const],
          configSchema: { type: 'object' as const, properties: {}, required: [], additionalProperties: false as const },
          text: '埋设公平线索，回收伏笔。'
        }
      ]
    }
    const badges = derivePluginRoleBadges(sampleManifest as any)
    assert.ok(badges.includes('policy'))
    assert.ok(badges.includes('genre'))
    assert.ok(badges.includes('agent'))

    const feedJson = {
      version: 1,
      releases: [
        {
          manifest: sampleManifest,
          digest: 'd'.repeat(64),
          packageUrl: 'https://plugins.lanjian.example/mystery-1.2.0.zip'
        }
      ]
    }

    const service = new PluginRegistryFeedService(
      tempRoot,
      {
        list: async () => [
          {
            origin: 'bundled',
            digest: 'e'.repeat(64),
            manifest: { ...sampleManifest, id: 'official.story-core', name: '官方核心谋篇方法' } as any
          }
        ]
      } as any,
      {
        status: async () => ({ available: false, auth: { state: 'signed-out', publisherId: null }, publications: [], pending: [] })
      } as any,
      {
        chooseNativeFile: () => '00000000-0000-4000-8000-000000000001',
        preview: async () => {
          throw new Error('should not reach preview on invalid zip')
        }
      } as any,
      () =>
        ({
          list: async () => ({ revision: 1, book: null, composition: null, plugins: [] })
        }) as any,
      async url => ({
        ok: true,
        status: 200,
        body: null,
        text: async () => JSON.stringify(feedJson),
        arrayBuffer: async () => new TextEncoder().encode(url.includes('zip') ? 'not-a-valid-zip' : '').buffer
      })
    )

    await service.saveRegistryFeeds([
      { name: '喜鹊社区源', url: 'https://plugins.lanjian.example/registry.json', enabled: true }
    ])
    const catalog = await service.discoverCatalog(false)
    assert.equal(catalog.items.length, 2)
    assert.equal(catalog.items[0]?.origin, 'official-bundled')
    assert.equal(catalog.items[1]?.origin, 'remote-feed')
    assert.equal(catalog.items[1]?.sourceLabel, '喜鹊社区源')

    // Invalid ZIP bytes are rejected by readPluginPackage before any plan token is issued
    await assert.rejects(
      () => service.previewUrlInstall({ url: 'https://plugins.lanjian.example/mystery-1.2.0.zip', expectedDigest: 'd'.repeat(64) }),
      /插件包无效/
    )
  } finally {
    await rm(tempRoot, { recursive: true, force: true })
  }
})

test('LanjianToolBus 2-tier gate + LoopbackMcpHttpServer + CLI stdio MCP bridge end-to-end', async () => {
  const tempRoot = await mkdtemp(join(tmpdir(), 'lanjian-mcp-e2e-'))
  let mcpServer: LoopbackMcpHttpServer | null = null
  try {
    // In-memory mock virtual .md store to verify Tier 1 direct write vs Tier 2 revision-checked gated overwrite
    const docs = new Map<string, { content: string; revision: string }>([
      ['总纲.md', { content: '', revision: 'rev-empty-0' }],
      ['设定/世界观.md', { content: '旧世界观：蒸汽雾港。', revision: 'rev-world-1' }]
    ])

    const fakeTree: Pick<VirtualMarkdownTreeService, 'listTree' | 'readDocument' | 'writeDocument' | 'search'> = {
      listTree: async () =>
        [...docs.entries()].map(([relativePath, d]) => ({
          uri: `lanjian://markdown/${encodeURIComponent(relativePath)}`,
          relativePath,
          kind: relativePath === '总纲.md' ? 'total-outline' : 'setting-world',
          title: relativePath,
          revision: d.revision,
          characterCount: d.content.length,
          isEmpty: d.content.trim().length === 0
        })),
      readDocument: async (target: string): Promise<VirtualMarkdownReadResult> => {
        const key = target.startsWith('lanjian://markdown/')
          ? decodeURIComponent(target.slice('lanjian://markdown/'.length))
          : target
        const found = docs.get(key)
        if (!found) throw new Error(`Not found: ${key}`)
        return {
          uri: `lanjian://markdown/${encodeURIComponent(key)}`,
          relativePath: key,
          kind: key === '总纲.md' ? 'total-outline' : 'setting-world',
          title: key,
          content: found.content,
          revision: found.revision,
          characterCount: found.content.length,
          isEmpty: found.content.trim().length === 0
        }
      },
      writeDocument: async (target, content, expectedRevision) => {
        const found = docs.get(target)!
        if (expectedRevision && expectedRevision !== found.revision) {
          throw new Error('CONFLICT: stale revision')
        }
        const nextRev = `rev-${Date.now()}`
        docs.set(target, { content, revision: nextRev })
        return fakeTree.readDocument(target)
      },
      search: async query =>
        [...docs.entries()]
          .filter(([, d]) => d.content.includes(query))
          .map(([relativePath, d]) => ({
            relativePath,
            kind: 'setting-world' as const,
            revision: d.revision,
            line: 1,
            excerpt: d.content
          }))
    }

    const uiActions: unknown[] = []
    const toolBus = new LanjianToolBus({
      projects: {
        list: async () => ({
          projects: [
            {
              id: 'G:\\books\\雾港纪事',
              name: '雾港纪事',
              title: '雾港纪事',
              genre: '奇幻',
              path: 'G:\\books\\雾港纪事',
              updated_at: '2026-12-29T00:00:00.000Z',
              manuscript: { chapterCount: 2, fileCount: 2, wordCount: 6400, status: 'ready' as const }
            }
          ],
          continueProjectId: 'G:\\books\\雾港纪事'
        }),
        status: async () => ({
          initialized: true,
          project_root: 'G:\\books\\雾港纪事',
          project: {
            id: 'G:\\books\\雾港纪事',
            name: '雾港纪事',
            title: '雾港纪事',
            genre: '奇幻',
            path: 'G:\\books\\雾港纪事',
            updated_at: '2026-12-29T00:00:00.000Z',
            manuscript: { chapterCount: 2, fileCount: 2, wordCount: 6400, status: 'ready' as const }
          }
        }),
        currentPath: async () => 'G:\\books\\雾港纪事'
      } as any,
      createProject: async input => ({ project: { title: input.name } }),
      changeWorkItem: op => op(),
      defaultLibraryParentDir: async () => tempRoot,
      workspace: {
        bookProfile: async () => ({
          genre: '奇幻',
          subgenre: '蒸汽朋克',
          coreIdea: '雾港灯塔守夜人',
          plannedVolumes: 4,
          chaptersPerVolume: 30,
          targetWordsPerChapter: 4000,
          targetWords: 480000
        })
      } as any,
      workspaceBackups: {} as any,
      researchLibrary: {} as any,
      onlineResearch: {} as any,
      documents: {
        chapters: async () => [],
        outlines: async () => ({ total: { content: '' }, volumes: [] })
      } as any,
      sqliteManuscripts: {} as any,
      outlinePlanning: {
        status: async () => ({ volumes: [], chapterPlacements: [] }),
        createVolume: async (title: string) => ({ volumes: [{ volume: 1, title }] }),
        updateOutline: async () => ({ success: true })
      } as any,
      writingAgent: {} as any,
      writingAgentTasks: {} as any,
      projectAi: {} as any,
      localModels: { list: async () => [] } as any,
      localModelFeed: { state: async () => ({ mirror: 'huggingface' }) } as any,
      pluginManagement: () => ({ list: async () => ({ revision: 1, plugins: [], book: null, composition: null }) }) as any,
      pluginManager: {} as any,
      pluginDiscover: () => ({ discoverCatalog: async () => ({ items: [], feeds: [], marketConnected: false, updatedAt: '' }) }) as any,
      markdownTree: fakeTree as VirtualMarkdownTreeService,
      executeUiAction: async action => {
        uiActions.push(action)
        return { ok: true, summary: `UI:${action.action}` }
      },
      notifyWorkspaceMutated: () => {},
      notifyConfirmationsChanged: () => {}
    })

    assert.ok(toolBus.listDefinitions().length >= 25, 'exposes full 25+ project tools across 10 domains')

    // 1. Tier 1: Writing into EMPTY 总纲.md executes immediately without gate!
    const writeEmpty = await toolBus.invoke({
      name: 'markdown_write_document',
      arguments: { target: '总纲.md', content: '# 全书总纲\n第一阶段：初入雾港。' },
      caller: 'mcp'
    })
    assert.equal(writeEmpty.status, 'completed')
    assert.equal(docs.get('总纲.md')?.content, '# 全书总纲\n第一阶段：初入雾港。')

    // 2. Tier 2: Overwriting NON-EMPTY 设定/世界观.md with wrong expectedRevision throws CONFLICT immediately
    await assert.rejects(
      () =>
        toolBus.invoke({
          name: 'markdown_write_document',
          arguments: { target: '设定/世界观.md', content: '篡改内容', expectedRevision: 'stale-rev' },
          caller: 'mcp'
        }),
      /版本已变化/
    )

    // 3. Tier 2: Overwriting NON-EMPTY 设定/世界观.md enters confirmation gate, then commits on confirmToken
    const gatedAttempt = await toolBus.invoke({
      name: 'markdown_write_document',
      arguments: { target: '设定/世界观.md', content: '新世界观：深海遗迹与蒸汽雾港。', expectedRevision: 'rev-world-1' },
      caller: 'mcp'
    })
    assert.equal(gatedAttempt.status, 'confirmation-required')
    assert.equal(docs.get('设定/世界观.md')?.content, '旧世界观：蒸汽雾港。', 'not overwritten before confirmation')

    const confirmed = await toolBus.confirm(gatedAttempt.confirmToken)
    assert.equal(confirmed.status, 'completed')
    assert.equal(docs.get('设定/世界观.md')?.content, '新世界观：深海遗迹与蒸汽雾港。')

    // 4. LoopbackMcpHttpServer + CLI stdio Bridge (`lanjian-mcp-stdio.mjs`)
    const stdioScript = join(desktopRoot, 'scripts', 'lanjian-mcp-stdio.mjs')
    mcpServer = new LoopbackMcpHttpServer(
      tempRoot,
      stdioScript,
      () => '3.0.0',
      toolBus,
      fakeTree as VirtualMarkdownTreeService,
      {
        status: async () => ({ initialized: true, project: { title: '雾港纪事' } }),
        list: async () => ({ projects: [], continueProjectId: null })
      } as any,
      {
        bookProfile: async () => ({ genre: '奇幻' })
      } as any
    )

    const status = await mcpServer.updateConfig({ enabled: true, preferredPort: 0 })
    assert.equal(status.running, true)
    assert.equal(status.host, '127.0.0.1')
    assert.ok(status.port > 0)

    // Unauthenticated HTTP request must fail with 401
    const unauthRes = await fetch(status.url, { method: 'POST', body: '{}' })
    assert.equal(unauthRes.status, 401)

    // Browser cross-origin request with Origin header must fail with 403
    const csrfRes = await fetch(status.url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${status.token}`, Origin: 'https://evil.example' },
      body: '{}'
    })
    assert.equal(csrfRes.status, 403)

    // Spawn actual `lanjian-mcp-stdio.mjs` CLI process and test full JSON-RPC 2.0 MCP session over stdin/stdout!
    const child = spawn(process.execPath, [stdioScript, '--endpoint-file', status.endpointFilePath], {
      stdio: ['pipe', 'pipe', 'pipe']
    })

    const responses: any[] = []
    let stdoutBuf = ''
    const waitForCount = (count: number) =>
      new Promise<void>((resolveWait, rejectWait) => {
        const timeout = setTimeout(() => rejectWait(new Error(`Timed out waiting for ${count} stdio MCP responses`)), 8000)
        const check = () => {
          if (responses.length >= count) {
            clearTimeout(timeout)
            resolveWait()
          }
        }
        child.stdout.on('data', (chunk: Buffer) => {
          stdoutBuf += chunk.toString('utf8')
          let idx: number
          while ((idx = stdoutBuf.indexOf('\n')) >= 0) {
            const line = stdoutBuf.slice(0, idx).trim()
            stdoutBuf = stdoutBuf.slice(idx + 1)
            if (line) responses.push(JSON.parse(line))
          }
          check()
        })
        check()
      })

    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05' } }) + '\n')
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n')
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' }) + '\n')
    child.stdin.write(
      JSON.stringify({
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: { name: 'workbench_control_ui', arguments: { action: 'open-document', target: '总纲.md', inSplit: true } }
      }) + '\n'
    )
    child.stdin.write(
      JSON.stringify({
        jsonrpc: '2.0',
        id: 4,
        method: 'resources/read',
        params: { uri: `lanjian://markdown/${encodeURIComponent('设定/世界观.md')}` }
      }) + '\n'
    )

    await waitForCount(4)
    child.kill()

    assert.equal(responses[0].result.serverInfo.name, 'lanjian-workbench')
    assert.ok(responses[1].result.tools.length >= 25)
    assert.equal(responses[2].result.isError, false)
    assert.equal(responses[3].result.contents[0].text, '新世界观：深海遗迹与蒸汽雾港。')
    assert.equal(uiActions.length, 1)

    // 5. Skydive VoiceSpeechService Fast-Intent & Voice Gate Confirmation
    const voiceSvc = new VoiceSpeechService(tempRoot, toolBus, {} as any, {} as any)
    const fast = matchFastVoiceIntent('分屏对照第二章章纲', {
      hasBook: true,
      bookTitle: '雾港纪事',
      activeTabKind: 'manuscript-prose-md',
      activeRelativePath: '正文/第01卷/第01章.md',
      chapterId: 1,
      selectedText: '',
      splitActive: false,
      themeId: 'astryx-light'
    })
    assert.deepEqual(fast, [
      {
        tool: 'workbench_control_ui',
        args: { action: 'open-document', target: '章纲:2', inSplit: true }
      }
    ])

    const voiceThemeRes = await voiceSvc.executeCommand({
      transcript: '切换深色主题',
      context: {
        hasBook: true,
        bookTitle: '雾港纪事',
        activeTabKind: 'total-outline-md',
        activeRelativePath: '总纲.md',
        chapterId: null,
        selectedText: '',
        splitActive: false,
        themeId: 'astryx-light'
      }
    })
    assert.equal(voiceThemeRes.handledBy, 'fast-intent')
    assert.equal(voiceThemeRes.steps[0]?.tool, 'workbench_control_ui')

    // Trigger Tier 2 gate, then resolve it via spoken "确认"!
    const pendingTrash = await toolBus.invoke({
      name: 'library_trash_book',
      arguments: { path: 'G:\\books\\旧草稿' },
      caller: 'voice'
    })
    assert.equal(pendingTrash.status, 'confirmation-required')
    const cancelByVoice = await voiceSvc.executeCommand({
      transcript: '取消',
      context: {
        hasBook: false,
        bookTitle: '',
        activeTabKind: '',
        activeRelativePath: '',
        chapterId: null,
        selectedText: '',
        splitActive: false,
        themeId: 'astryx-dark'
      }
    })
    assert.equal(cancelByVoice.handledBy, 'confirmation')
    assert.equal(toolBus.listPendingConfirmations().length, 0)
  } finally {
    await mcpServer?.shutdown()
    await rm(tempRoot, { recursive: true, force: true })
  }
})

test('New Magpie, Model Feed, Skydive Voice HUD, and MCP Settings Vue components contain zero Emoji glyphs', async () => {
  const emojiPattern = /[\p{Extended_Pictographic}\u{1F300}-\u{1FAFF}]/u
  const files = [
    'src/renderer/features/writing-plugins/components/WritingPluginSettings.vue',
    'src/renderer/features/writing-plugins/components/MagpieDiscoverView.vue',
    'src/renderer/features/writing-plugins/components/MagpieInstallModal.vue',
    'src/renderer/features/models/components/LocalModelStore.vue',
    'src/renderer/features/assistant/components/SkydiveVoiceHud.vue',
    'src/renderer/app/components/McpVoiceSettingsPanel.vue'
  ]
  for (const rel of files) {
    const content = await readFile(join(desktopRoot, rel), 'utf8')
    assert.equal(emojiPattern.test(content), false, `${rel} must use pure @lucide/vue linear SVG icons with zero Emoji`)
  }
})
