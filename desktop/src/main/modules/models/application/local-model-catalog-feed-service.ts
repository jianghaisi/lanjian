import { mkdir } from 'node:fs/promises'
import { atomicJson, readSmallJson, safeRelative } from '../adapters/local-models/install-files'
import { localPromptProfiles, type LocalPromptProfile, type ModelManifest } from '../domain/local-models'
import type { LocalModelService } from './local-model-service'
import {
  LOCAL_QWEN_LIMITS,
  decodeLocalModelFeedConfigInput,
  decodeLocalModelHubSearchInput,
  modelCapabilities,
  type LocalModelFeedConfigInput,
  type LocalModelFeedRefreshResult,
  type LocalModelFeedState,
  type LocalModelHubSearchInput,
  type LocalModelHubSort,
  type ModelCapability
} from '../../../../contracts/models/local-model-contracts'
import { AppError } from '../../../core/errors/app-error'

export type FeedHttpFetch = (
  url: string,
  init: { method: 'GET'; headers: Record<string, string>; signal: AbortSignal }
) => Promise<{ ok: boolean; status: number; text(): Promise<string> }>

type CachedFeedPayload = {
  version: 1
  syncedAt: string
  feedUrl: string
  models: ModelManifest[]
}

type HubRepoSummary = {
  id?: unknown
  downloads?: unknown
  likes?: unknown
  lastModified?: unknown
  pipeline_tag?: unknown
  tags?: unknown
  private?: unknown
  gated?: unknown
}

type HubRepoSibling = {
  rfilename?: unknown
  size?: unknown
  lfs?: {
    sha256?: unknown
    oid?: unknown
    size?: unknown
  } | null
}

type HubRepoDetails = {
  id?: unknown
  sha?: unknown
  downloads?: unknown
  likes?: unknown
  lastModified?: unknown
  cardData?: { license?: unknown } | null
  tags?: unknown
  siblings?: unknown
}

const CONFIG_FILE = 'catalog-feed-config.json'
const CACHE_FILE = 'catalog-feed-cache.json'
const BLOB_CACHE_FILE = 'hub-repo-blobs-cache.json'

const DEFAULT_CONFIG: LocalModelFeedConfigInput = {
  feedUrl: '',
  autoUpdate: true,
  mirror: 'hf-mirror',
  customMirrorOrigin: ''
}

const EXCLUDED_NON_LLM_TAGS = new Set([
  'text-to-speech',
  'tts',
  'automatic-speech-recognition',
  'asr',
  'whisper',
  'audio-to-audio',
  'feature-extraction',
  'sentence-similarity',
  'embeddings',
  'embedding',
  'reranker',
  'text-to-image',
  'image-to-image',
  'image-classification',
  'object-detection',
  'stable-diffusion',
  'flux',
  'sdxl'
])

const OFFICIAL_PUBLISHERS = new Set([
  'qwen',
  'deepseek-ai',
  'zai-org',
  'thudm',
  'google',
  'meta-llama',
  'mistralai',
  'microsoft',
  '01-ai',
  'openbmb',
  'internlm',
  'baichuan-inc',
  'bartowski',
  'unsloth',
  'ggml-org'
])

const QUANT_PRIORITY = [
  'Q4_K_M',
  'Q5_K_M',
  'Q8_0',
  'Q4_K_S',
  'Q6_K',
  'Q5_K_S',
  'Q4_0',
  'IQ4_XS',
  'Q3_K_M',
  'BF16',
  'F16'
]

function slugifyIdPart(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-')
}

function inferModelFamilyAndProfile(repoId: string): { family: string; promptProfile: LocalPromptProfile } {
  const lower = repoId.toLowerCase()
  if (lower.includes('deepseek')) return { family: 'DeepSeek', promptProfile: 'deepseek-r1' }
  if (lower.includes('glm') || lower.includes('chatglm')) return { family: 'GLM', promptProfile: 'glm4' }
  if (lower.includes('mistral') || lower.includes('ministral') || lower.includes('mixtral')) {
    return { family: 'Mistral', promptProfile: 'mistral-instruct' }
  }
  if (lower.includes('phi-3') || lower.includes('phi-4') || lower.includes('/phi')) {
    return { family: 'Phi', promptProfile: 'phi3' }
  }
  if (lower.includes('qwen') || lower.includes('qwq')) return { family: 'Qwen', promptProfile: 'qwen3' }
  if (lower.includes('gemma')) return { family: 'Gemma', promptProfile: 'chatml' }
  if (lower.includes('llama')) return { family: 'Llama', promptProfile: 'chatml' }
  if (lower.includes('minicpm')) return { family: 'MiniCPM', promptProfile: 'chatml' }
  if (lower.includes('internlm')) return { family: 'InternLM', promptProfile: 'chatml' }
  if (lower.includes('yi-')) return { family: 'Yi', promptProfile: 'chatml' }
  const author = repoId.split('/')[0] || 'GGUF'
  return { family: author.slice(0, 32), promptProfile: 'chatml' }
}

function extractQuantizationTag(filename: string): string {
  const base = filename.replace(/\.gguf$/i, '')
  const match = /(?:^|[-_.])((?:IQ|TQ|Q)\d(?:_[A-Z0-9]+)*|BF16|F16|FP16|F32)$/i.exec(base)
  if (match) return match[1]!.toUpperCase()
  const anyMatch = /((?:IQ|Q)[2-8]_[A-Z0-9_]+|Q[458]_0|BF16|F16)/i.exec(base)
  return anyMatch ? anyMatch[1]!.toUpperCase() : 'GGUF'
}

function quantRank(quant: string): number {
  const idx = QUANT_PRIORITY.indexOf(quant.toUpperCase())
  return idx >= 0 ? idx : QUANT_PRIORITY.length + 10
}

function cleanRepoTitle(repoId: string): string {
  const [author, rawName] = repoId.split('/')
  const cleanName = (rawName || repoId)
    .replace(/[-_.]?GGUF$/i, '')
    .replace(/_/g, ' ')
    .trim()
  return cleanName || author || repoId
}

export class LocalModelCatalogFeedService {
  private config: LocalModelFeedConfigInput = { ...DEFAULT_CONFIG }
  private remoteModels: ModelManifest[] = []
  private blobManifestCache = new Map<string, { cacheKey: string; manifests: ModelManifest[] }>()
  private lastSyncedAt: string | null = null
  private lastError: string | null = null
  private source: LocalModelFeedState['source'] = 'builtin'
  private initialized?: Promise<void>
  private refreshing?: Promise<LocalModelFeedRefreshResult>

  constructor(
    private readonly rootDir: string,
    private readonly builtinCatalog: readonly ModelManifest[],
    private readonly modelService: LocalModelService,
    private readonly httpFetch: FeedHttpFetch = (url, init) => fetch(url, init),
    private readonly allowLoopbackForTest = false
  ) {}

  async initialize(): Promise<void> {
    return (this.initialized ??= this.loadFromDisk())
  }

  private async loadFromDisk(): Promise<void> {
    await mkdir(this.rootDir, { recursive: true })
    try {
      const rawConfig = await readSmallJson(`${this.rootDir}/${CONFIG_FILE}`)
      this.config = decodeLocalModelFeedConfigInput(rawConfig)
    } catch {
      this.config = { ...DEFAULT_CONFIG }
    }

    try {
      const rawBlobCache = (await readSmallJson(`${this.rootDir}/${BLOB_CACHE_FILE}`)) as Record<
        string,
        { cacheKey?: unknown; manifests?: unknown }
      >
      if (rawBlobCache && typeof rawBlobCache === 'object') {
        for (const [repoId, entry] of Object.entries(rawBlobCache)) {
          if (entry && typeof entry.cacheKey === 'string' && Array.isArray(entry.manifests)) {
            try {
              const valid = this.validateManifestArray(entry.manifests)
              if (valid.length > 0) this.blobManifestCache.set(repoId, { cacheKey: entry.cacheKey, manifests: valid })
            } catch {
              // Skip stale blob entry
            }
          }
        }
      }
    } catch {
      // Optional blob cache
    }

    try {
      const rawCache = (await readSmallJson(`${this.rootDir}/${CACHE_FILE}`)) as Record<string, unknown>
      if (rawCache && rawCache.version === 1 && Array.isArray(rawCache.models)) {
        const validated = this.validateManifestArray(rawCache.models)
        if (validated.length > 0) {
          this.remoteModels = validated
          this.lastSyncedAt = typeof rawCache.syncedAt === 'string' ? rawCache.syncedAt : null
          this.source = 'cached-feed'
          this.applyMergedCatalog()
        }
      }
    } catch {
      // Offline or absent cache safely falls back to builtin catalog
    }

    if (this.config.autoUpdate && this.config.feedUrl) {
      void this.refreshFeed().catch(() => {})
    }
  }

  private applyMergedCatalog(): void {
    const byId = new Map<string, ModelManifest>()
    const shaToBuiltinId = new Map<string, string>()

    for (const item of this.builtinCatalog) {
      const clone = structuredClone(item)
      byId.set(clone.id, clone)
      const firstSha = clone.files[0]?.sha256
      if (firstSha) shaToBuiltinId.set(firstSha, clone.id)
    }

    for (const remote of this.remoteModels) {
      const clone = structuredClone(remote)
      if (byId.has(clone.id)) {
        byId.set(clone.id, clone)
        continue
      }
      const firstSha = clone.files[0]?.sha256
      const existingBuiltinId = firstSha ? shaToBuiltinId.get(firstSha) : undefined
      if (existingBuiltinId) {
        const builtin = byId.get(existingBuiltinId)!
        byId.set(existingBuiltinId, {
          ...builtin,
          ...(clone.repoId ? { repoId: clone.repoId } : {}),
          ...(clone.downloads !== undefined ? { downloads: clone.downloads } : {}),
          ...(clone.likes !== undefined ? { likes: clone.likes } : {}),
          ...(clone.updatedAt ? { updatedAt: clone.updatedAt } : {})
        })
        continue
      }
      byId.set(clone.id, clone)
    }

    this.modelService.setCatalog([...byId.values()])
  }

  private activeHubOrigin(): string {
    if (this.config.mirror === 'hf-mirror') return 'https://hf-mirror.com'
    if (this.config.mirror === 'custom' && this.config.customMirrorOrigin) {
      return this.config.customMirrorOrigin.replace(/\/+$/, '')
    }
    return 'https://huggingface.co'
  }

  rewriteArtifactUrl(rawUrl: string): string {
    if (this.config.mirror === 'hf-mirror') {
      return rawUrl.replace(/^https:\/\/huggingface\.co(?=\/)/i, 'https://hf-mirror.com')
    }
    if (this.config.mirror === 'custom' && this.config.customMirrorOrigin) {
      const origin = this.config.customMirrorOrigin.replace(/\/+$/, '')
      return rawUrl.replace(/^https:\/\/huggingface\.co(?=\/)/i, origin)
    }
    return rawUrl
  }

  extraAllowedHosts(): ReadonlySet<string> {
    const hosts = new Set<string>(['hf-mirror.com', 'cdn-lfs.hf-mirror.com', 'cas-bridge.xethub.hf-mirror.com'])
    for (const candidate of [this.config.feedUrl, this.config.customMirrorOrigin]) {
      if (!candidate) continue
      try {
        const parsed = new URL(candidate)
        if (parsed.protocol === 'https:' || (this.allowLoopbackForTest && parsed.hostname === '127.0.0.1')) {
          hosts.add(parsed.hostname)
        }
      } catch {
        // Ignore malformed
      }
    }
    for (const model of this.remoteModels) {
      for (const file of model.files) {
        try {
          const parsed = new URL(file.url)
          if (parsed.protocol === 'https:' || (this.allowLoopbackForTest && parsed.hostname === '127.0.0.1')) {
            hosts.add(parsed.hostname)
          }
        } catch {
          // Ignore malformed
        }
      }
    }
    return hosts
  }

  allowLoopbackHttp(): boolean {
    return this.allowLoopbackForTest
  }

  async state(): Promise<LocalModelFeedState> {
    await this.initialize()
    return this.snapshotState()
  }

  private snapshotState(): LocalModelFeedState {
    return {
      feedUrl: this.config.feedUrl,
      autoUpdate: this.config.autoUpdate,
      mirror: this.config.mirror,
      customMirrorOrigin: this.config.customMirrorOrigin,
      lastSyncedAt: this.lastSyncedAt,
      lastError: this.lastError,
      remoteModelCount: this.remoteModels.length,
      totalModelCount: this.modelService.getCatalog().length,
      source: this.remoteModels.length > 0 ? this.source : 'builtin'
    }
  }

  async updateConfig(input: LocalModelFeedConfigInput): Promise<LocalModelFeedState> {
    await this.initialize()
    const validated = decodeLocalModelFeedConfigInput(input)
    const feedChanged = validated.feedUrl !== this.config.feedUrl
    const mirrorChanged =
      validated.mirror !== this.config.mirror || validated.customMirrorOrigin !== this.config.customMirrorOrigin
    this.config = validated
    this.lastError = null
    await atomicJson(this.rootDir, CONFIG_FILE, this.config)
    if (this.config.feedUrl) {
      if (feedChanged && this.config.autoUpdate) {
        await this.refreshFeed().catch(() => {})
      }
    } else if ((feedChanged || mirrorChanged) && this.config.autoUpdate) {
      void this.refreshFeed().catch(() => {})
    }
    return this.snapshotState()
  }

  async refreshFeed(): Promise<LocalModelFeedRefreshResult> {
    await this.initialize()
    if (this.refreshing) return this.refreshing
    const work = (this.config.feedUrl ? this.doCustomFeedRefresh() : this.discoverFromLiveHub({ query: '', sort: 'trending', limit: 16 })).finally(
      () => {
        this.refreshing = undefined
      }
    )
    this.refreshing = work
    return work
  }

  async searchHub(rawInput?: LocalModelHubSearchInput): Promise<LocalModelFeedRefreshResult> {
    await this.initialize()
    const input = decodeLocalModelHubSearchInput(rawInput)
    return this.discoverFromLiveHub(input)
  }

  private async discoverFromLiveHub(input: {
    query: string
    sort: LocalModelHubSort
    limit: number
  }): Promise<LocalModelFeedRefreshResult> {
    const hubOrigin = this.activeHubOrigin()
    const sortField =
      input.sort === 'downloads' ? 'downloads' : input.sort === 'recent' ? 'lastModified' : 'trendingScore'
    const searchQuery = input.query.trim()
    const listUrl = new URL(`${hubOrigin}/api/models`)
    listUrl.searchParams.set('filter', 'gguf')
    listUrl.searchParams.set('sort', sortField)
    listUrl.searchParams.set('direction', '-1')
    listUrl.searchParams.set('limit', String(Math.min(36, Math.max(8, input.limit * 2))))
    if (searchQuery) {
      listUrl.searchParams.set('search', searchQuery)
    }

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 12_000)
    try {
      const listRes = await this.httpFetch(listUrl.toString(), {
        method: 'GET',
        headers: { Accept: 'application/json', 'Cache-Control': 'no-cache' },
        signal: controller.signal
      })
      if (!listRes.ok) {
        throw new AppError(
          'FEATURE_UNAVAILABLE',
          `在线模型网站响应异常（HTTP ${listRes.status}），可切换国内镜像或稍后重试。`,
          { recoverable: true }
        )
      }
      const rawText = await listRes.text()
      if (rawText.length > 3 * 1024 * 1024) {
        throw new AppError('VALIDATION_ERROR', '在线模型目录返回体积超出上限。', { recoverable: true })
      }
      const parsed = JSON.parse(rawText) as unknown
      if (!Array.isArray(parsed)) {
        throw new AppError('VALIDATION_ERROR', '在线模型网站返回格式不符合预期。', { recoverable: true })
      }

      const candidateRepos: Array<{ repoId: string; lastModified: string }> = []
      for (const item of parsed as HubRepoSummary[]) {
        if (!item || typeof item.id !== 'string' || !item.id.includes('/')) continue
        if (item.private === true || item.gated === true || item.gated === 'manual' || item.gated === 'auto') continue
        const pipeline = typeof item.pipeline_tag === 'string' ? item.pipeline_tag.toLowerCase() : ''
        if (pipeline && EXCLUDED_NON_LLM_TAGS.has(pipeline)) continue
        const tags = Array.isArray(item.tags)
          ? item.tags.filter((t): t is string => typeof t === 'string').map(t => t.toLowerCase())
          : []
        if (tags.some(t => EXCLUDED_NON_LLM_TAGS.has(t))) continue
        candidateRepos.push({
          repoId: item.id,
          lastModified: typeof item.lastModified === 'string' ? item.lastModified : ''
        })
        if (candidateRepos.length >= Math.min(14, input.limit)) break
      }

      // Inspect candidate repos with bounded concurrency (4 workers)
      const discovered: ModelManifest[] = []
      let cursor = 0
      const workers = Array.from({ length: Math.min(4, Math.max(1, candidateRepos.length)) }, async () => {
        while (cursor < candidateRepos.length) {
          const current = candidateRepos[cursor++]!
          const manifests = await this.inspectHubRepository(hubOrigin, current.repoId, current.lastModified, controller.signal)
          discovered.push(...manifests)
        }
      })
      await Promise.all(workers)

      // Merge newly discovered models with previously discovered models (keeping freshest first, bounded to 120)
      const mergedById = new Map<string, ModelManifest>()
      for (const m of discovered) {
        if (!mergedById.has(m.id)) mergedById.set(m.id, m)
      }
      for (const existing of this.remoteModels) {
        if (!mergedById.has(existing.id) && mergedById.size < 120) {
          mergedById.set(existing.id, existing)
        }
      }

      const nextRemote = [...mergedById.values()].slice(0, 120)
      const now = new Date().toISOString()
      this.remoteModels = nextRemote
      this.lastSyncedAt = now
      this.lastError = null
      this.source = 'live-feed'

      await this.persistBlobCache().catch(() => {})
      const cacheRecord: CachedFeedPayload = {
        version: 1,
        syncedAt: now,
        feedUrl: hubOrigin,
        models: nextRemote
      }
      await atomicJson(this.rootDir, CACHE_FILE, cacheRecord).catch(() => {})
      this.applyMergedCatalog()
      const models = await this.modelService.list()
      return { feed: this.snapshotState(), models }
    } catch (cause) {
      const appErr =
        cause instanceof AppError
          ? cause
          : new AppError('FEATURE_UNAVAILABLE', '无法连接在线模型网站，已回退本机缓存目录；可在顶部切换 HF-Mirror 国内源。', {
              recoverable: true,
              cause
            })
      this.lastError = appErr.message
      throw appErr
    } finally {
      clearTimeout(timer)
    }
  }

  private async inspectHubRepository(
    hubOrigin: string,
    repoId: string,
    lastModifiedHint: string,
    signal: AbortSignal
  ): Promise<ModelManifest[]> {
    const cacheKey = `${repoId}@${lastModifiedHint}`
    const cached = this.blobManifestCache.get(repoId)
    if (cached && cached.cacheKey === cacheKey && cached.manifests.length > 0) {
      return cached.manifests
    }

    const [author, repoName] = repoId.split('/')
    if (!author || !repoName) return []
    const detailUrl = `${hubOrigin}/api/models/${encodeURIComponent(author)}/${encodeURIComponent(repoName)}?blobs=true`

    try {
      const res = await this.httpFetch(detailUrl, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal
      })
      if (!res.ok) return cached?.manifests ?? []
      const text = await res.text()
      if (text.length > 2 * 1024 * 1024) return []
      const detail = JSON.parse(text) as HubRepoDetails
      const sha = typeof detail.sha === 'string' && /^[a-f0-9]{7,64}$/i.test(detail.sha) ? detail.sha : ''
      if (!sha || !Array.isArray(detail.siblings)) return []

      const ggufCandidates: Array<{ filename: string; quant: string; bytes: number; sha256: string }> = []
      for (const rawSibling of detail.siblings as HubRepoSibling[]) {
        if (!rawSibling || typeof rawSibling.rfilename !== 'string') continue
        const rfilename = rawSibling.rfilename
        const lowerFile = rfilename.toLowerCase()
        if (!lowerFile.endsWith('.gguf')) continue
        // Skip multi-part split shards, vision projectors, or imatrix metadata blobs
        if (/-\d{5}-of-\d{5}\.gguf$/i.test(rfilename)) continue
        if (lowerFile.includes('mmproj') || lowerFile.includes('imatrix') || lowerFile.includes('ggml-vocab')) continue
        const lfs = rawSibling.lfs
        const rawDigest = typeof lfs?.sha256 === 'string' ? lfs.sha256 : typeof lfs?.oid === 'string' ? lfs.oid : ''
        const sha256 = rawDigest.toLowerCase()
        const bytes = typeof lfs?.size === 'number' ? lfs.size : typeof rawSibling.size === 'number' ? rawSibling.size : 0
        if (!/^[a-f0-9]{64}$/.test(sha256) || !Number.isSafeInteger(bytes) || bytes < 40_000_000) continue
        ggufCandidates.push({
          filename: rfilename,
          quant: extractQuantizationTag(rfilename),
          bytes,
          sha256
        })
      }

      if (!ggufCandidates.length) return []
      ggufCandidates.sort((a, b) => quantRank(a.quant) - quantRank(b.quant) || a.bytes - b.bytes)

      // Pick up to 2 best distinct quantizations per repo so the store stays clean and rich
      const selectedFiles: typeof ggufCandidates = []
      const seenQuants = new Set<string>()
      for (const cand of ggufCandidates) {
        if (seenQuants.has(cand.quant)) continue
        seenQuants.add(cand.quant)
        selectedFiles.push(cand)
        if (selectedFiles.length >= 2) break
      }

      const { family, promptProfile } = inferModelFamilyAndProfile(repoId)
      const baseTitle = cleanRepoTitle(repoId)
      const downloads =
        typeof detail.downloads === 'number' && Number.isSafeInteger(detail.downloads) && detail.downloads >= 0
          ? detail.downloads
          : undefined
      const likes =
        typeof detail.likes === 'number' && Number.isSafeInteger(detail.likes) && detail.likes >= 0
          ? detail.likes
          : undefined
      const updatedAt = typeof detail.lastModified === 'string' ? detail.lastModified.slice(0, 64) : undefined
      const rawLicense =
        typeof detail.cardData?.license === 'string' && detail.cardData.license.trim()
          ? detail.cardData.license.trim().slice(0, 60)
          : 'Open Weights'
      const isOfficial = OFFICIAL_PUBLISHERS.has(author.toLowerCase())

      const manifests: ModelManifest[] = []
      for (const file of selectedFiles) {
        const rawId = `hub-${slugifyIdPart(author)}-${slugifyIdPart(repoName.replace(/[-_.]?gguf$/i, ''))}-${slugifyIdPart(file.quant)}`
        const id = rawId.slice(0, 96).replace(/-+$/g, '')
        if (!/^[a-z0-9][a-z0-9._-]{0,99}$/.test(id)) continue
        const safeBaseName = file.filename.split('/').pop()!.replace(/[^a-zA-Z0-9._-]/g, '_')
        const encodedPath = file.filename
          .split('/')
          .map(seg => encodeURIComponent(seg))
          .join('/')
        const canonicalUrl = `https://huggingface.co/${author}/${repoName}/resolve/${sha}/${encodedPath}`

        manifests.push({
          ...LOCAL_QWEN_LIMITS,
          id,
          name: `${baseTitle} · ${file.quant}`.slice(0, 100),
          family,
          quantization: file.quant.slice(0, 30),
          description: `来自在线模型站 ${repoId} 的 GGUF 权重（自动同步 SHA-256 校验，可离线用于构思、大纲、正文与审校）。`.slice(
            0,
            500
          ),
          revision: sha,
          license: rawLicense,
          licenseUrl: `https://huggingface.co/${repoId}`,
          runtimeId: 'llama-cpp-python',
          promptProfile,
          capabilities: ['text', 'stream', 'structured', 'tool-step'],
          publisher: author.slice(0, 100),
          publisherKind: isOfficial ? 'official' : 'community',
          developmentStatus: 'unverified',
          repoId: repoId.slice(0, 160),
          ...(downloads !== undefined ? { downloads } : {}),
          ...(likes !== undefined ? { likes } : {}),
          ...(updatedAt ? { updatedAt } : {}),
          files: [
            {
              relativePath: `models/llm/${id}-${safeBaseName}`.slice(0, 240),
              bytes: file.bytes,
              sha256: file.sha256,
              url: canonicalUrl
            }
          ]
        })
      }

      if (manifests.length > 0) {
        this.blobManifestCache.set(repoId, {
          cacheKey: `${repoId}@${updatedAt || lastModifiedHint}`,
          manifests
        })
      }
      return manifests
    } catch {
      return cached?.manifests ?? []
    }
  }

  private async persistBlobCache(): Promise<void> {
    const serializable: Record<string, { cacheKey: string; manifests: ModelManifest[] }> = {}
    const entries = [...this.blobManifestCache.entries()].slice(-60)
    for (const [key, val] of entries) {
      serializable[key] = val
    }
    await atomicJson(this.rootDir, BLOB_CACHE_FILE, serializable)
  }

  private async doCustomFeedRefresh(): Promise<LocalModelFeedRefreshResult> {
    let parsedUrl: URL
    try {
      parsedUrl = new URL(this.config.feedUrl)
    } catch {
      throw new AppError('VALIDATION_ERROR', '远程模型清单地址格式无效。', { recoverable: true })
    }
    const isLoopback = this.allowLoopbackForTest && parsedUrl.protocol === 'http:' && parsedUrl.hostname === '127.0.0.1'
    if ((parsedUrl.protocol !== 'https:' && !isLoopback) || parsedUrl.username || parsedUrl.password) {
      throw new AppError('VALIDATION_ERROR', '远程模型清单仅支持安全的 HTTPS 地址。', { recoverable: true })
    }

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 10_000)
    try {
      const response = await this.httpFetch(parsedUrl.toString(), {
        method: 'GET',
        headers: { Accept: 'application/json', 'Cache-Control': 'no-cache' },
        signal: controller.signal
      })
      if (!response.ok) {
        throw new AppError('FEATURE_UNAVAILABLE', `远程模型源响应异常（HTTP ${response.status}），已保留现有清单。`, {
          recoverable: true
        })
      }
      const text = await response.text()
      if (text.length > 2 * 1024 * 1024) {
        throw new AppError('VALIDATION_ERROR', '远程模型清单体积超出安全上限，已拒绝载入。', { recoverable: true })
      }
      let json: unknown
      try {
        json = JSON.parse(text)
      } catch {
        throw new AppError('VALIDATION_ERROR', '远程模型清单不是有效的 JSON，已保留现有清单。', { recoverable: true })
      }
      const payload = json && typeof json === 'object' && !Array.isArray(json) ? (json as Record<string, unknown>) : null
      if (!payload || (payload.version !== undefined && payload.version !== 1) || !Array.isArray(payload.models)) {
        throw new AppError('VALIDATION_ERROR', '远程模型清单结构不符合 version=1 规范。', { recoverable: true })
      }
      const validated = this.validateManifestArray(payload.models)
      const now = new Date().toISOString()
      this.remoteModels = validated
      this.lastSyncedAt = now
      this.lastError = null
      this.source = 'live-feed'
      const cacheRecord: CachedFeedPayload = {
        version: 1,
        syncedAt: now,
        feedUrl: this.config.feedUrl,
        models: validated
      }
      await atomicJson(this.rootDir, CACHE_FILE, cacheRecord)
      this.applyMergedCatalog()
      const models = await this.modelService.list()
      return { feed: this.snapshotState(), models }
    } catch (cause) {
      const appErr =
        cause instanceof AppError
          ? cause
          : new AppError('FEATURE_UNAVAILABLE', '无法连接远程模型清单源，已自动回退本地清单。', {
              recoverable: true,
              cause
            })
      this.lastError = appErr.message
      throw appErr
    } finally {
      clearTimeout(timer)
    }
  }

  private validateManifestArray(items: unknown[]): ModelManifest[] {
    if (items.length > 150) {
      throw new AppError('VALIDATION_ERROR', '远程模型清单条目过多（上限 150 个）。', { recoverable: true })
    }
    const seen = new Set<string>()
    return items.map((item, idx) => {
      const m = this.validateSingleManifest(item, idx)
      if (seen.has(m.id)) {
        throw new AppError('VALIDATION_ERROR', `远程模型清单存在重复标识：${m.id}。`, { recoverable: true })
      }
      seen.add(m.id)
      return m
    })
  }

  private validateSingleManifest(raw: unknown, index: number): ModelManifest {
    const fail = (msg: string): never => {
      throw new AppError('VALIDATION_ERROR', `远程模型清单第 ${index + 1} 项无效：${msg}`, { recoverable: true })
    }
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) fail('必须是对象')
    const r = raw as Record<string, unknown>
    const str = (v: unknown, max: number, name: string): string => {
      if (typeof v !== 'string' || !v.trim() || v.length > max) return fail(`${name} 格式无效`)
      return v.trim()
    }
    const id = str(r.id, 100, 'id')
    if (!/^[a-z0-9][a-z0-9._-]{0,99}$/.test(id)) fail('id 含非法字符')
    const runtimeId = str(r.runtimeId ?? 'llama-cpp-python', 64, 'runtimeId')
    if (runtimeId !== 'llama-cpp-python') fail('仅支持 llama-cpp-python 运行时')

    const promptProfileRaw = r.promptProfile === undefined ? 'qwen3' : str(r.promptProfile, 32, 'promptProfile')
    if (!localPromptProfiles.includes(promptProfileRaw as LocalPromptProfile)) fail('promptProfile 不受支持')

    const capsRaw = Array.isArray(r.capabilities) ? r.capabilities : ['text', 'stream', 'structured', 'tool-step']
    if (!capsRaw.length || capsRaw.length > 7) fail('capabilities 数量无效')
    const capabilities: ModelCapability[] = capsRaw.map(c => {
      if (typeof c !== 'string' || !modelCapabilities.includes(c as ModelCapability)) fail('capability 不受支持')
      return c as ModelCapability
    })

    if (!Array.isArray(r.files) || r.files.length < 1 || r.files.length > 4) return fail('files 数量无效')
    const rawFiles: unknown[] = r.files
    const files = rawFiles.map((f: unknown) => {
      if (!f || typeof f !== 'object' || Array.isArray(f)) return fail('file 必须是对象')
      const fr = f as Record<string, unknown>
      const relativePath = str(fr.relativePath, 256, 'relativePath')
      try {
        safeRelative(relativePath)
      } catch {
        return fail('relativePath 非法')
      }
      if (typeof fr.bytes !== 'number' || !Number.isSafeInteger(fr.bytes) || fr.bytes < 1) return fail('bytes 必须是正整数')
      const sha256 = str(fr.sha256, 64, 'sha256')
      if (!/^[a-f0-9]{64}$/.test(sha256)) return fail('sha256 必须是 64 位小写十六进制摘要')
      const fileUrl = str(fr.url, 2048, 'url')
      let parsed: URL
      try {
        parsed = new URL(fileUrl)
      } catch {
        return fail('下载 url 格式无效')
      }
      const isLoopback = this.allowLoopbackForTest && parsed.protocol === 'http:' && parsed.hostname === '127.0.0.1'
      if ((parsed.protocol !== 'https:' && !isLoopback) || parsed.username || parsed.password) {
        return fail('下载 url 必须使用 HTTPS')
      }
      return { relativePath, bytes: fr.bytes, sha256, url: parsed.toString() }
    })

    const licenseUrl = str(r.licenseUrl ?? 'https://huggingface.co', 2048, 'licenseUrl')
    if (!/^https?:\/\//i.test(licenseUrl)) return fail('licenseUrl 无效')

    const intOr = (v: unknown, fallback: number, min: number, max: number): number => {
      if (v === undefined) return fallback
      if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < min || v > max) return fail('token 预算参数越界')
      return v
    }

    let samplingDefaults: ModelManifest['samplingDefaults']
    if (r.samplingDefaults && typeof r.samplingDefaults === 'object' && !Array.isArray(r.samplingDefaults)) {
      const sd = r.samplingDefaults as Record<string, unknown>
      const temperature = typeof sd.temperature === 'number' && sd.temperature >= 0 && sd.temperature <= 2 ? sd.temperature : 0.7
      const topP = typeof sd.topP === 'number' && sd.topP >= 0 && sd.topP <= 1 ? sd.topP : 0.9
      const note = typeof sd.note === 'string' && sd.note.trim() ? sd.note.slice(0, 500) : '远程清单推荐采样参数。'
      const sourceUrl = typeof sd.sourceUrl === 'string' && /^https:\/\//.test(sd.sourceUrl) ? sd.sourceUrl.slice(0, 2048) : undefined
      samplingDefaults = { temperature, topP, note, ...(sourceUrl ? { sourceUrl } : {}) }
    }

    const publisherKind = r.publisherKind === 'official' || r.publisherKind === 'community' ? r.publisherKind : 'community'
    const developmentStatus = r.developmentStatus === 'tested' || r.developmentStatus === 'unverified' ? r.developmentStatus : 'unverified'
    const downloads = typeof r.downloads === 'number' && Number.isSafeInteger(r.downloads) && r.downloads >= 0 ? r.downloads : undefined
    const likes = typeof r.likes === 'number' && Number.isSafeInteger(r.likes) && r.likes >= 0 ? r.likes : undefined
    const repoId = typeof r.repoId === 'string' && r.repoId.trim() ? r.repoId.trim().slice(0, 160) : undefined
    const updatedAt = typeof r.updatedAt === 'string' && r.updatedAt.trim() ? r.updatedAt.trim().slice(0, 64) : undefined

    return {
      id,
      name: str(r.name, 100, 'name'),
      family: str(r.family, 50, 'family'),
      description: str(r.description, 500, 'description'),
      revision: str(r.revision, 100, 'revision'),
      quantization: str(r.quantization, 30, 'quantization'),
      license: str(r.license ?? 'Apache-2.0', 100, 'license'),
      licenseUrl,
      runtimeId,
      promptProfile: promptProfileRaw as LocalPromptProfile,
      capabilities,
      contextTokens: intOr(r.contextTokens, LOCAL_QWEN_LIMITS.contextTokens, 128, 1_048_576),
      systemReserveTokens: intOr(r.systemReserveTokens, LOCAL_QWEN_LIMITS.systemReserveTokens, 0, 1_048_576),
      maxOutputTokens: intOr(r.maxOutputTokens, LOCAL_QWEN_LIMITS.maxOutputTokens, 128, 128_000),
      recommendedOutputTokens: intOr(r.recommendedOutputTokens, LOCAL_QWEN_LIMITS.recommendedOutputTokens, 128, 128_000),
      ...(samplingDefaults ? { samplingDefaults } : {}),
      ...(typeof r.publisher === 'string' && r.publisher.trim() ? { publisher: r.publisher.trim().slice(0, 100) } : {}),
      publisherKind,
      developmentStatus,
      ...(repoId ? { repoId } : {}),
      ...(downloads !== undefined ? { downloads } : {}),
      ...(likes !== undefined ? { likes } : {}),
      ...(updatedAt ? { updatedAt } : {}),
      files
    }
  }
}
