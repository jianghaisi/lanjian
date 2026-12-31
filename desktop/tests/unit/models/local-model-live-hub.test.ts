import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { LocalModelCatalogFeedService } from '../../../src/main/modules/models/application/local-model-catalog-feed-service'
import { LocalModelService } from '../../../src/main/modules/models/application/local-model-service'
import type { ModelManifest } from '../../../src/main/modules/models/domain/local-models'

const builtinModel: ModelManifest = {
  id: 'qwen3-1.7b-q8_0',
  name: 'Qwen3 · 1.7B',
  family: 'Qwen',
  quantization: 'Q8_0',
  description: 'Builtin baseline',
  revision: 'rev-builtin',
  license: 'Apache-2.0',
  licenseUrl: 'https://huggingface.co/Qwen/Qwen3-1.7B-GGUF',
  runtimeId: 'llama-cpp-python',
  promptProfile: 'qwen3',
  capabilities: ['text', 'stream', 'structured', 'tool-step'],
  contextTokens: 8192,
  systemReserveTokens: 512,
  maxOutputTokens: 4096,
  recommendedOutputTokens: 2048,
  publisher: 'Qwen',
  publisherKind: 'official',
  developmentStatus: 'tested',
  files: [
    {
      relativePath: 'models/llm/Qwen3-1.7B-Q8_0.gguf',
      bytes: 1_834_426_016,
      sha256: '1'.repeat(64),
      url: 'https://huggingface.co/Qwen/Qwen3-1.7B-GGUF/resolve/rev-builtin/Qwen3-1.7B-Q8_0.gguf'
    }
  ]
}

test('LocalModelCatalogFeedService automatically discovers live GGUF models & quantizations from website Hub API and supports live search', async () => {
  const root = await mkdtemp(join(tmpdir(), 'lanjian-live-hub-'))
  try {
    const modelService = new LocalModelService(
      [builtinModel],
      {
        discover: async () => false,
        prepare: async () => {
          throw new Error('unused')
        },
        installationInfo: async m => ({
          canDownload: true,
          downloadBytes: m.files[0]!.bytes,
          requiredDiskBytes: m.files[0]!.bytes
        })
      },
      {
        run: async () => ({ content: 'ok', finishReason: 'stop', promptTokens: 4, completionTokens: 2, seconds: 0.01 }),
        stop: () => {}
      },
      { read: async () => [], save: async () => {} }
    )

    const requestedUrls: string[] = []
    const feedService = new LocalModelCatalogFeedService(root, [builtinModel], modelService, async url => {
      requestedUrls.push(url)
      if (url.includes('/api/models?')) {
        const parsed = new URL(url)
        const search = (parsed.searchParams.get('search') || '').toLowerCase()
        const repos = [
          {
            id: 'neuphonic/neutts-mini-gguf',
            pipeline_tag: 'text-to-speech',
            tags: ['gguf', 'tts'],
            downloads: 99999
          },
          {
            id: 'deepseek-ai/DeepSeek-R1-Distill-Qwen-7B-GGUF',
            pipeline_tag: 'text-generation',
            tags: ['gguf', 'conversational'],
            lastModified: '2026-12-20T00:00:00.000Z',
            downloads: 528_000,
            likes: 1240
          },
          {
            id: 'zai-org/GLM-4-9B-0414-GGUF',
            pipeline_tag: 'text-generation',
            tags: ['gguf'],
            lastModified: '2026-12-25T00:00:00.000Z',
            downloads: 184_200,
            likes: 430
          }
        ].filter(r => !search || r.id.toLowerCase().includes(search))
        return { ok: true, status: 200, text: async () => JSON.stringify(repos) }
      }
      if (url.includes('/api/models/deepseek-ai/DeepSeek-R1-Distill-Qwen-7B-GGUF?blobs=true')) {
        return {
          ok: true,
          status: 200,
          text: async () =>
            JSON.stringify({
              id: 'deepseek-ai/DeepSeek-R1-Distill-Qwen-7B-GGUF',
              sha: 'abcdef1234567890abcdef1234567890abcdef12',
              downloads: 528_000,
              likes: 1240,
              cardData: { license: 'MIT' },
              siblings: [
                {
                  rfilename: 'DeepSeek-R1-Distill-Qwen-7B-Q4_K_M.gguf',
                  size: 4_680_000_000,
                  lfs: { sha256: 'd'.repeat(64), size: 4_680_000_000 }
                },
                {
                  rfilename: 'DeepSeek-R1-Distill-Qwen-7B-Q8_0.gguf',
                  size: 8_100_000_000,
                  lfs: { sha256: 'e'.repeat(64), size: 8_100_000_000 }
                },
                {
                  rfilename: 'mmproj-model-f16.gguf',
                  size: 600_000_000,
                  lfs: { sha256: 'f'.repeat(64), size: 600_000_000 }
                }
              ]
            })
        }
      }
      if (url.includes('/api/models/zai-org/GLM-4-9B-0414-GGUF?blobs=true')) {
        return {
          ok: true,
          status: 200,
          text: async () =>
            JSON.stringify({
              id: 'zai-org/GLM-4-9B-0414-GGUF',
              sha: '9876543210fedcba9876543210fedcba98765432',
              downloads: 184_200,
              likes: 430,
              cardData: { license: 'Apache-2.0' },
              siblings: [
                {
                  rfilename: 'GLM-4-9B-0414-Q4_K_M.gguf',
                  size: 5_820_000_000,
                  lfs: { oid: 'c'.repeat(64), size: 5_820_000_000 }
                }
              ]
            })
        }
      }
      return { ok: false, status: 404, text: async () => 'not found' }
    })

    // Default config uses hf-mirror with empty feedUrl -> automatically syncs live website GGUF models!
    const initial = await feedService.refreshFeed()
    assert.equal(initial.feed.mirror, 'hf-mirror')
    assert.equal(initial.feed.source, 'live-feed')
    assert.equal(initial.feed.remoteModelCount, 3, '2 DeepSeek quants + 1 GLM quant, TTS repo filtered out')
    assert.ok(requestedUrls[0]?.startsWith('https://hf-mirror.com/api/models?'))

    const deepseekQ4 = initial.models.find(m => m.id.includes('deepseek') && m.quantization === 'Q4_K_M')
    assert.ok(deepseekQ4, 'DeepSeek Q4_K_M discovered from live website')
    assert.equal(deepseekQ4.family, 'DeepSeek')
    assert.equal(deepseekQ4.downloads, 528_000)
    assert.equal(deepseekQ4.canDownload, true)

    const glmQ4 = initial.models.find(m => m.id.includes('glm-4'))
    assert.ok(glmQ4, 'GLM-4 Q4_K_M discovered with lfs.oid fallback')
    assert.equal(glmQ4.family, 'GLM')

    // Live website keyword search works and hits search=<query>
    const searched = await feedService.searchHub({ query: 'GLM', sort: 'downloads', limit: 10 })
    assert.ok(requestedUrls.some(u => u.includes('search=GLM') && u.includes('sort=downloads')))
    assert.ok(searched.models.some(m => m.family === 'GLM'))
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
