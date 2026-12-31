import { validatePluginManifest, type PluginManifest } from '@lanjian/writing-plugin-contracts'
import { boundedBoolean, boundedInteger, exactArgs, exactRecord, invalid, requiredString } from '../core/validation'

export const pluginRoleBadges = ['policy', 'tool', 'agent', 'genre'] as const
export type PluginRoleBadge = typeof pluginRoleBadges[number]

export const discoverPluginOrigins = ['official-bundled', 'remote-feed', 'public-market'] as const
export type DiscoverPluginOrigin = typeof discoverPluginOrigins[number]

export type PluginRegistryFeedInput = {
  name: string
  url: string
  enabled: boolean
}

export type PluginRegistryFeedEntry = {
  id: string
  name: string
  url: string
  enabled: boolean
  lastSyncedAt: string | null
  lastError: string | null
  itemCount: number
}

export type DiscoverPluginItem = {
  key: string
  id: string
  version: string
  digest: string
  origin: DiscoverPluginOrigin
  sourceLabel: string
  feedId?: string
  packageUrl?: string
  operationId?: string
  manifest: PluginManifest
  roleBadges: PluginRoleBadge[]
  installed: boolean
  installedCurrentVersion: string | null
  enabled: boolean
  bookEnabled: boolean
}

export type DiscoverCatalogView = {
  items: DiscoverPluginItem[]
  feeds: PluginRegistryFeedEntry[]
  marketConnected: boolean
  updatedAt: string
}

export type PluginUrlInstallInput = {
  url: string
  expectedDigest?: string
}

function httpsUrl(value: unknown, field: string): string {
  const s = requiredString(value, field, 2048)
  let parsed: URL
  try {
    parsed = new URL(s)
  } catch {
    return invalid(field, 'URL 格式无效')
  }
  const loopbackHttp = parsed.protocol === 'http:' && parsed.hostname === '127.0.0.1'
  if ((parsed.protocol !== 'https:' && !loopbackHttp) || parsed.username || parsed.password) {
    return invalid(field, '必须使用安全的 HTTPS 地址')
  }
  return parsed.toString()
}

function sha256(value: unknown, field: string): string {
  const s = requiredString(value, field, 64)
  if (!/^[a-f0-9]{64}$/.test(s)) invalid(field, 'SHA-256 摘要格式无效')
  return s
}

function manifest(value: unknown): PluginManifest {
  try {
    return validatePluginManifest(value)
  } catch {
    return invalid('manifest', '插件清单格式无效')
  }
}

export function derivePluginRoleBadges(m: PluginManifest): PluginRoleBadge[] {
  const badges = new Set<PluginRoleBadge>()
  if (m.tools.length > 0 || m.contributions?.some(c => c.kind === 'checker' || c.kind === 'workflow')) {
    badges.add('tool')
  }
  if (m.contributions?.some(c => c.kind === 'creative-policy' || c.kind === 'context-fragment')) {
    badges.add('policy')
  }
  if (
    m.contributions?.some(c => c.kind === 'team-preset') ||
    m.contributions?.some(c => c.stages.includes('assistant')) ||
    m.tools.some(t => t.capabilities.some(cap => cap.startsWith('author.') || cap.startsWith('manuscript.')))
  ) {
    badges.add('agent')
  }
  if (
    m.categoryIds?.includes('genre') ||
    m.contributions?.some(c => c.kind === 'creative-policy' && c.slot === 'genre-guidance')
  ) {
    badges.add('genre')
  }
  if (!badges.size) badges.add('policy')
  return [...badges]
}

export function decodePluginRegistryFeedEntry(value: unknown): PluginRegistryFeedEntry {
  const r = exactRecord(value, 'feed', ['id', 'name', 'url', 'enabled', 'lastSyncedAt', 'lastError', 'itemCount'])
  return {
    id: requiredString(r.id, 'feed.id', 120),
    name: requiredString(r.name, 'feed.name', 120),
    url: httpsUrl(r.url, 'feed.url'),
    enabled: boundedBoolean(r.enabled, 'feed.enabled'),
    lastSyncedAt: r.lastSyncedAt === null ? null : requiredString(r.lastSyncedAt, 'feed.lastSyncedAt', 64),
    lastError: r.lastError === null ? null : requiredString(r.lastError, 'feed.lastError', 2000),
    itemCount: boundedInteger(r.itemCount, 'feed.itemCount', 0, 10_000)
  }
}

export function decodeDiscoverPluginItem(value: unknown): DiscoverPluginItem {
  const obj = value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
  const optionalKeys = (['feedId', 'packageUrl', 'operationId'] as const).filter(k => Object.hasOwn(obj, k) && obj[k] !== undefined)
  const r = exactRecord(value, 'discoverItem', [
    'key',
    'id',
    'version',
    'digest',
    'origin',
    'sourceLabel',
    'manifest',
    'roleBadges',
    'installed',
    'installedCurrentVersion',
    'enabled',
    'bookEnabled',
    ...optionalKeys
  ])
  const origin = requiredString(r.origin, 'origin', 32)
  if (!discoverPluginOrigins.includes(origin as DiscoverPluginOrigin)) invalid('origin', '来源无效')
  if (!Array.isArray(r.roleBadges) || r.roleBadges.length > 8) invalid('roleBadges', '角色标签无效')
  const roleBadges = r.roleBadges.map(b => {
    const s = requiredString(b, 'roleBadge', 16)
    if (!pluginRoleBadges.includes(s as PluginRoleBadge)) invalid('roleBadge', '角色标签不受支持')
    return s as PluginRoleBadge
  })
  return {
    key: requiredString(r.key, 'key', 256),
    id: requiredString(r.id, 'id', 128),
    version: requiredString(r.version, 'version', 64),
    digest: sha256(r.digest, 'digest'),
    origin: origin as DiscoverPluginOrigin,
    sourceLabel: requiredString(r.sourceLabel, 'sourceLabel', 120),
    ...(r.feedId !== undefined ? { feedId: requiredString(r.feedId, 'feedId', 120) } : {}),
    ...(r.packageUrl !== undefined ? { packageUrl: httpsUrl(r.packageUrl, 'packageUrl') } : {}),
    ...(r.operationId !== undefined ? { operationId: requiredString(r.operationId, 'operationId', 128) } : {}),
    manifest: manifest(r.manifest),
    roleBadges,
    installed: boundedBoolean(r.installed, 'installed'),
    installedCurrentVersion: r.installedCurrentVersion === null ? null : requiredString(r.installedCurrentVersion, 'installedCurrentVersion', 64),
    enabled: boundedBoolean(r.enabled, 'enabled'),
    bookEnabled: boundedBoolean(r.bookEnabled, 'bookEnabled')
  }
}

export function decodeDiscoverCatalogView(value: unknown): DiscoverCatalogView {
  const r = exactRecord(value, 'discoverCatalog', ['items', 'feeds', 'marketConnected', 'updatedAt'])
  if (!Array.isArray(r.items) || r.items.length > 2000) invalid('items', '插件列表数量无效')
  if (!Array.isArray(r.feeds) || r.feeds.length > 50) invalid('feeds', '注册表源数量无效')
  return {
    items: r.items.map(decodeDiscoverPluginItem),
    feeds: r.feeds.map(decodePluginRegistryFeedEntry),
    marketConnected: boundedBoolean(r.marketConnected, 'marketConnected'),
    updatedAt: requiredString(r.updatedAt, 'updatedAt', 64)
  }
}

export function decodeDiscoverCatalogArgs(args: unknown[]): [boolean] {
  exactArgs(args, 1)
  return [boundedBoolean(args[0], 'withBook')]
}

export function decodeSaveRegistryFeedsArgs(args: unknown[]): [PluginRegistryFeedInput[]] {
  exactArgs(args, 1)
  if (!Array.isArray(args[0]) || args[0].length > 25) invalid('feeds', '注册表源数量不能超过 25 个')
  const seen = new Set<string>()
  return [
    args[0].map(item => {
      const r = exactRecord(item, 'feed', ['name', 'url', 'enabled'])
      const url = httpsUrl(r.url, 'feed.url')
      if (seen.has(url)) invalid('feed.url', '注册表源地址不能重复')
      seen.add(url)
      return {
        name: requiredString(r.name, 'feed.name', 120),
        url,
        enabled: boundedBoolean(r.enabled, 'feed.enabled')
      }
    })
  ]
}

export function decodePreviewUrlInstallArgs(args: unknown[]): [PluginUrlInstallInput] {
  exactArgs(args, 1)
  const hasDigest = Boolean(args[0] && typeof args[0] === 'object' && Object.hasOwn(args[0], 'expectedDigest') && (args[0] as Record<string, unknown>).expectedDigest !== undefined && (args[0] as Record<string, unknown>).expectedDigest !== '')
  const r = exactRecord(args[0], 'urlInstall', ['url', ...(hasDigest ? ['expectedDigest'] : [])])
  const url = httpsUrl(r.url, 'url')
  const expectedDigest = hasDigest ? sha256(r.expectedDigest, 'expectedDigest') : undefined
  return [{ url, ...(expectedDigest ? { expectedDigest } : {}) }]
}
