import { createHash, randomUUID } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { codePluginLimits, validatePluginManifest, type PluginManifest } from '@lanjian/writing-plugin-contracts'
import {
  derivePluginRoleBadges,
  type DiscoverCatalogView,
  type DiscoverPluginItem,
  type PluginRegistryFeedEntry,
  type PluginRegistryFeedInput,
  type PluginUrlInstallInput
} from '../../../../contracts/writing-plugins/discover-contracts'
import type { PluginInstallPreview, PluginManagementView } from '../../../../contracts/writing-plugins/management-contracts'
import { AppError } from '../../../core/errors/app-error'
import { atomicJson, readSmallJson } from '../../models/adapters/local-models/install-files'
import { readPluginPackage } from '../adapters/package-reader'
import type { BundledPluginService } from './bundled-service'
import type { PluginMarketplaceService } from './marketplace-service'
import type { WritingPluginManager } from './plugin-manager'
import type { PluginManagement } from './plugin-management'

export type PluginHttpFetch = (
  url: string,
  init: { method: 'GET'; headers: Record<string, string>; signal: AbortSignal }
) => Promise<{
  ok: boolean
  status: number
  body: ReadableStream<Uint8Array> | null
  text(): Promise<string>
  arrayBuffer(): Promise<ArrayBuffer>
}>

type StoredFeedRecord = {
  id: string
  name: string
  url: string
  enabled: boolean
  lastSyncedAt: string | null
  lastError: string | null
  releases: Array<{
    manifest: PluginManifest
    digest: string
    packageUrl: string
  }>
}

const FEEDS_FILE = 'registry-feeds.json'
const MAX_PLUGIN_DOWNLOAD_BYTES = Math.max(codePluginLimits.unpackedBytes, 4 * 1024 * 1024)

export class PluginRegistryFeedService {
  private feeds: StoredFeedRecord[] = []
  private loaded?: Promise<void>

  constructor(
    private readonly rootDir: string,
    private readonly bundled: BundledPluginService,
    private readonly market: PluginMarketplaceService,
    private readonly manager: WritingPluginManager,
    private readonly management: () => PluginManagement,
    private readonly httpFetch: PluginHttpFetch = (url, init) => fetch(url, init),
    private readonly allowLoopbackForTest = false
  ) {}

  private async ensureLoaded(): Promise<void> {
    return (this.loaded ??= this.loadFromDisk())
  }

  private async loadFromDisk(): Promise<void> {
    await mkdir(this.rootDir, { recursive: true })
    try {
      const raw = (await readSmallJson(join(this.rootDir, FEEDS_FILE))) as Record<string, unknown>
      if (raw && raw.version === 1 && Array.isArray(raw.feeds)) {
        const parsed: StoredFeedRecord[] = []
        for (const item of raw.feeds.slice(0, 25)) {
          if (!item || typeof item !== 'object' || Array.isArray(item)) continue
          const r = item as Record<string, unknown>
          if (typeof r.name !== 'string' || typeof r.url !== 'string' || typeof r.enabled !== 'boolean') continue
          const safeUrl = this.validateSafeUrl(r.url, false)
          if (!safeUrl) continue
          const releases: StoredFeedRecord['releases'] = []
          if (Array.isArray(r.releases)) {
            for (const rel of r.releases.slice(0, 200)) {
              const parsedRel = this.parseRemoteRelease(rel)
              if (parsedRel) releases.push(parsedRel)
            }
          }
          parsed.push({
            id: typeof r.id === 'string' && r.id ? r.id : createHash('sha256').update(safeUrl).digest('hex').slice(0, 16),
            name: r.name.slice(0, 120),
            url: safeUrl,
            enabled: r.enabled,
            lastSyncedAt: typeof r.lastSyncedAt === 'string' ? r.lastSyncedAt : null,
            lastError: typeof r.lastError === 'string' ? r.lastError : null,
            releases
          })
        }
        this.feeds = parsed
      }
    } catch {
      this.feeds = []
    }
  }

  private async persistFeeds(): Promise<void> {
    await mkdir(this.rootDir, { recursive: true })
    await atomicJson(this.rootDir, FEEDS_FILE, {
      version: 1,
      feeds: this.feeds
    })
  }

  private validateSafeUrl(raw: string, throwOnInvalid = true): string | null {
    let parsed: URL
    try {
      parsed = new URL(raw.trim())
    } catch {
      if (throwOnInvalid) throw new AppError('VALIDATION_ERROR', '插件源或安装包 URL 格式无效。', { recoverable: true })
      return null
    }
    const isLoopback = this.allowLoopbackForTest && parsed.protocol === 'http:' && parsed.hostname === '127.0.0.1'
    if ((parsed.protocol !== 'https:' && !isLoopback) || parsed.username || parsed.password) {
      if (throwOnInvalid) throw new AppError('VALIDATION_ERROR', '插件下载与订阅源必须使用安全的 HTTPS 协议。', { recoverable: true })
      return null
    }
    return parsed.toString()
  }

  private parseRemoteRelease(raw: unknown): StoredFeedRecord['releases'][number] | null {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
    const r = raw as Record<string, unknown>
    if (typeof r.digest !== 'string' || !/^[a-f0-9]{64}$/.test(r.digest)) return null
    if (typeof r.packageUrl !== 'string') return null
    const safePkgUrl = this.validateSafeUrl(r.packageUrl, false)
    if (!safePkgUrl) return null
    try {
      const manifest = validatePluginManifest(r.manifest)
      return { manifest, digest: r.digest, packageUrl: safePkgUrl }
    } catch {
      return null
    }
  }

  private toFeedView(record: StoredFeedRecord): PluginRegistryFeedEntry {
    return {
      id: record.id,
      name: record.name,
      url: record.url,
      enabled: record.enabled,
      lastSyncedAt: record.lastSyncedAt,
      lastError: record.lastError,
      itemCount: record.releases.length
    }
  }

  async getRegistryFeeds(): Promise<PluginRegistryFeedEntry[]> {
    await this.ensureLoaded()
    return this.feeds.map(f => this.toFeedView(f))
  }

  async saveRegistryFeeds(inputs: PluginRegistryFeedInput[]): Promise<PluginRegistryFeedEntry[]> {
    await this.ensureLoaded()
    const next: StoredFeedRecord[] = []
    for (const input of inputs) {
      const url = this.validateSafeUrl(input.url, true)!
      const existing = this.feeds.find(f => f.url === url)
      next.push({
        id: existing?.id ?? createHash('sha256').update(url).digest('hex').slice(0, 16),
        name: input.name.trim().slice(0, 120) || '自定义插件源',
        url,
        enabled: Boolean(input.enabled),
        lastSyncedAt: existing?.lastSyncedAt ?? null,
        lastError: null,
        releases: existing?.releases ?? []
      })
    }
    this.feeds = next
    await this.persistFeeds()
    for (const feed of this.feeds) {
      if (feed.enabled) {
        await this.syncSingleFeed(feed).catch(() => {})
      }
    }
    await this.persistFeeds()
    return this.feeds.map(f => this.toFeedView(f))
  }

  async refreshRegistryFeeds(withBook = true): Promise<DiscoverCatalogView> {
    await this.ensureLoaded()
    for (const feed of this.feeds) {
      if (feed.enabled) {
        await this.syncSingleFeed(feed).catch(() => {})
      }
    }
    await this.persistFeeds()
    return this.discoverCatalog(withBook)
  }

  private async syncSingleFeed(feed: StoredFeedRecord): Promise<void> {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 10_000)
    try {
      const response = await this.httpFetch(feed.url, {
        method: 'GET',
        headers: { Accept: 'application/json', 'Cache-Control': 'no-cache' },
        signal: controller.signal
      })
      if (!response.ok) {
        throw new AppError('FEATURE_UNAVAILABLE', `HTTP ${response.status}`, { recoverable: true })
      }
      const text = await response.text()
      if (text.length > 2 * 1024 * 1024) {
        throw new AppError('VALIDATION_ERROR', '注册表 JSON 超出 2MB 上限', { recoverable: true })
      }
      const json = JSON.parse(text) as Record<string, unknown>
      const rawList = Array.isArray(json.releases) ? json.releases : Array.isArray(json.plugins) ? json.plugins : null
      if (!rawList) {
        throw new AppError('VALIDATION_ERROR', '缺少 releases 数组字段', { recoverable: true })
      }
      const parsed: StoredFeedRecord['releases'] = []
      for (const item of rawList.slice(0, 200)) {
        const entry = this.parseRemoteRelease(item)
        if (entry) parsed.push(entry)
      }
      feed.releases = parsed
      feed.lastSyncedAt = new Date().toISOString()
      feed.lastError = null
    } catch (error) {
      feed.lastError = error instanceof Error ? error.message.slice(0, 500) : '连接插件源失败'
      throw error
    } finally {
      clearTimeout(timer)
    }
  }

  async discoverCatalog(withBook = true): Promise<DiscoverCatalogView> {
    await this.ensureLoaded()
    let installedView: PluginManagementView | null = null
    try {
      installedView = await this.management().list(withBook)
    } catch {
      installedView = await this.management().list(false).catch(() => null)
    }

    const installedMap = new Map(
      (installedView?.plugins ?? []).map(p => {
        const currentVer = p.versions.find(v => v.digest === p.current)?.manifest.version ?? null
        return [p.id, { plugin: p, currentVer }] as const
      })
    )

    const items: DiscoverPluginItem[] = []
    const seenKeys = new Set<string>()

    // 1. Official Bundled Plugins (Always available offline & zero config!)
    const bundledList = await this.bundled.list()
    for (const b of bundledList) {
      const key = `bundled:${b.manifest.id}:${b.digest}`
      if (seenKeys.has(key)) continue
      seenKeys.add(key)
      const inst = installedMap.get(b.manifest.id)
      items.push({
        key,
        id: b.manifest.id,
        version: b.manifest.version,
        digest: b.digest,
        origin: 'official-bundled',
        sourceLabel: '官方内置',
        manifest: b.manifest,
        roleBadges: derivePluginRoleBadges(b.manifest),
        installed: Boolean(inst),
        installedCurrentVersion: inst?.currentVer ?? null,
        enabled: Boolean(inst?.plugin.enabled),
        bookEnabled: Boolean(inst?.plugin.bookEnabled)
      })
    }

    // 2. Configured Remote Registry Feeds
    for (const feed of this.feeds) {
      if (!feed.enabled) continue
      for (const rel of feed.releases) {
        const key = `feed:${feed.id}:${rel.manifest.id}:${rel.digest}`
        if (seenKeys.has(key)) continue
        seenKeys.add(key)
        const inst = installedMap.get(rel.manifest.id)
        items.push({
          key,
          id: rel.manifest.id,
          version: rel.manifest.version,
          digest: rel.digest,
          origin: 'remote-feed',
          sourceLabel: feed.name,
          feedId: feed.id,
          packageUrl: rel.packageUrl,
          manifest: rel.manifest,
          roleBadges: derivePluginRoleBadges(rel.manifest),
          installed: Boolean(inst),
          installedCurrentVersion: inst?.currentVer ?? null,
          enabled: Boolean(inst?.plugin.enabled),
          bookEnabled: Boolean(inst?.plugin.bookEnabled)
        })
      }
    }

    // 3. Connected Public Market (when configured)
    let marketConnected = false
    try {
      const marketState = await this.market.status()
      marketConnected = marketState.available
      if (marketConnected) {
        const marketPage = await this.market.catalog({
          query: '',
          categories: [],
          tags: [],
          source: 'all',
          offset: 0,
          limit: 50
        })
        for (const rel of marketPage.releases) {
          const key = `market:${rel.operationId}:${rel.digest}`
          if (seenKeys.has(key)) continue
          seenKeys.add(key)
          const inst = installedMap.get(rel.manifest.id)
          items.push({
            key,
            id: rel.manifest.id,
            version: rel.manifest.version,
            digest: rel.digest,
            origin: 'public-market',
            sourceLabel: rel.distribution === 'official' ? '官方市场' : '社区市场',
            operationId: rel.operationId,
            manifest: rel.manifest,
            roleBadges: derivePluginRoleBadges(rel.manifest),
            installed: Boolean(inst),
            installedCurrentVersion: inst?.currentVer ?? null,
            enabled: Boolean(inst?.plugin.enabled),
            bookEnabled: Boolean(inst?.plugin.bookEnabled)
          })
        }
      }
    } catch {
      marketConnected = false
    }

    return {
      items,
      feeds: this.feeds.map(f => this.toFeedView(f)),
      marketConnected,
      updatedAt: new Date().toISOString()
    }
  }

  async previewUrlInstall(input: PluginUrlInstallInput): Promise<PluginInstallPreview> {
    const safeUrl = this.validateSafeUrl(input.url, true)!
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 20_000)
    let bytes: Uint8Array
    try {
      const response = await this.httpFetch(safeUrl, {
        method: 'GET',
        headers: { Accept: 'application/zip, application/octet-stream, */*', 'Cache-Control': 'no-cache' },
        signal: controller.signal
      })
      if (!response.ok) {
        throw new AppError('FEATURE_UNAVAILABLE', `无法下载该插件包（HTTP ${response.status}）。`, { recoverable: true })
      }
      const buffer = await response.arrayBuffer()
      if (buffer.byteLength < 1 || buffer.byteLength > MAX_PLUGIN_DOWNLOAD_BYTES) {
        throw new AppError('VALIDATION_ERROR', '远程插件包体积为空或超过安全上限。', { recoverable: true })
      }
      bytes = new Uint8Array(buffer)
    } catch (error) {
      if (error instanceof AppError) throw error
      throw new AppError('FEATURE_UNAVAILABLE', '下载远程插件包失败，请检查 HTTPS 链接与网络连接。', { recoverable: true, cause: error })
    } finally {
      clearTimeout(timer)
    }

    const pkg = await readPluginPackage(bytes)
    if (input.expectedDigest && pkg.digest !== input.expectedDigest) {
      throw new AppError('VALIDATION_ERROR', '下载的插件包 SHA-256 摘要与注册表声明不一致，已拦截安装。', { recoverable: true })
    }

    const downloadsDir = join(this.rootDir, 'url-downloads')
    await mkdir(downloadsDir, { recursive: true })
    const tempFile = join(downloadsDir, `${pkg.digest}-${randomUUID()}.zip`)
    await writeFile(tempFile, bytes)
    const token = this.manager.chooseNativeFile(tempFile)
    return this.manager.preview(token)
  }
}
