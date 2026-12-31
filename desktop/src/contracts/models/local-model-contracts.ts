import { AppError } from '../core/app-error'
/** Public local model store DTOs. No executable, credential or filesystem input. */
export const LOCAL_CONNECTION_ID = 'local:llama-cpp'
export const LOCAL_QWEN_ID = 'qwen3-1.7b-q8_0'
export const LOCAL_QWEN_LIMITS = { contextTokens: 8192, systemReserveTokens: 512, maxOutputTokens: 4096, recommendedOutputTokens: 2048 } as const
export const localModelStates = ['not-installed', 'detected', 'downloading', 'verifying', 'installing', 'checking', 'ready', 'failed', 'cancelled', 'interrupted'] as const
export type LocalModelState = typeof localModelStates[number]
export const modelCapabilities = ['text', 'stream', 'structured', 'tool-step', 'asr', 'tts', 'image'] as const
export type ModelCapability = typeof modelCapabilities[number]
export type LocalSamplingDefaults = { temperature: number; topP: number; sourceUrl?: string; note: string }
export type LocalModelView = {
  id: string; name: string; family: string; description: string; revision: string
  bytes: number; quantization: string; license: string; state: LocalModelState
  capabilities: ModelCapability[]; contextTokens: number; maxOutputTokens: number
  recommendedOutputTokens: number; systemReserveTokens?: number; samplingDefaults?: LocalSamplingDefaults; progress: number; message: string; canDownload: boolean
  operationId?: string; operation?: 'inspect' | 'install'
  receivedBytes?: number; totalBytes?: number; downloadBytes?: number; requiredDiskBytes?: number
  publisher?: string; publisherKind?: 'official' | 'community'; developmentStatus?: 'tested' | 'unverified'
  repoId?: string; downloads?: number; likes?: number; updatedAt?: string
}

export const localModelMirrorIds = ['huggingface', 'hf-mirror', 'custom'] as const
export type LocalModelMirrorId = typeof localModelMirrorIds[number]

export const localModelHubSorts = ['trending', 'downloads', 'recent'] as const
export type LocalModelHubSort = typeof localModelHubSorts[number]

export type LocalModelHubSearchInput = {
  query?: string
  sort?: LocalModelHubSort
  limit?: number
}

export type LocalModelFeedConfigInput = {
  feedUrl: string
  autoUpdate: boolean
  mirror: LocalModelMirrorId
  customMirrorOrigin: string
}

export type LocalModelFeedState = LocalModelFeedConfigInput & {
  lastSyncedAt: string | null
  lastError: string | null
  remoteModelCount: number
  totalModelCount: number
  source: 'builtin' | 'cached-feed' | 'live-feed'
}

export type LocalModelFeedRefreshResult = {
  feed: LocalModelFeedState
  models: LocalModelView[]
}

export type LocalModelsApi = {
  list(): Promise<LocalModelView[]>
  inspect(modelId: string): Promise<LocalModelView>
  install(modelId: string): Promise<LocalModelView>
  cancel(modelId: string, operationId: string): Promise<boolean>
  feedState?(): Promise<LocalModelFeedState>
  updateFeedConfig?(input: LocalModelFeedConfigInput): Promise<LocalModelFeedState>
  refreshFeed?(): Promise<LocalModelFeedRefreshResult>
  searchHub?(input: LocalModelHubSearchInput): Promise<LocalModelFeedRefreshResult>
}

export function isLocalConnection(id?: string): boolean { return id === LOCAL_CONNECTION_ID }
export function isModelConnectionId(value: unknown): value is string {
  return typeof value === 'string' && (isLocalConnection(value) || /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/.test(value))
}
function invalid(): never { throw new Error('LOCAL_MODEL_CONTRACT') }
function record(value: unknown, keys: string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some(k => !keys.includes(k))) invalid()
  return value as Record<string, unknown>
}
function string(value: unknown, max: number): string { if (typeof value !== 'string' || value.length > max) invalid(); return value }
function integer(value: unknown, min: number, max: number): number { if (!Number.isSafeInteger(value) || Number(value) < min || Number(value) > max) invalid(); return Number(value) }
export function localModelId(value: unknown): string {
  const id = string(value, 100)
  if (!/^[a-z0-9][a-z0-9._-]{0,99}$/.test(id)) invalid()
  return id
}

function optionalFeedUrl(value: unknown): string {
  const raw = string(value, 2048).trim()
  if (!raw) return ''
  let parsed: URL
  try { parsed = new URL(raw) } catch { invalid() }
  const loopbackHttp = parsed.protocol === 'http:' && parsed.hostname === '127.0.0.1'
  if ((parsed.protocol !== 'https:' && !loopbackHttp) || parsed.username || parsed.password) invalid()
  return parsed.toString()
}

export function decodeLocalModelFeedConfigInput(value: unknown): LocalModelFeedConfigInput {
  const r = record(value, ['feedUrl', 'autoUpdate', 'mirror', 'customMirrorOrigin'])
  if (typeof r.autoUpdate !== 'boolean') invalid()
  if (!localModelMirrorIds.includes(r.mirror as LocalModelMirrorId)) invalid()
  const feedUrl = optionalFeedUrl(r.feedUrl)
  const customMirrorOrigin = optionalFeedUrl(r.customMirrorOrigin).replace(/\/+$/, '')
  if (r.mirror === 'custom' && !customMirrorOrigin) invalid()
  return {
    feedUrl,
    autoUpdate: r.autoUpdate,
    mirror: r.mirror as LocalModelMirrorId,
    customMirrorOrigin
  }
}

export function decodeLocalModelFeedState(value: unknown): LocalModelFeedState {
  const r = record(value, [
    'feedUrl',
    'autoUpdate',
    'mirror',
    'customMirrorOrigin',
    'lastSyncedAt',
    'lastError',
    'remoteModelCount',
    'totalModelCount',
    'source'
  ])
  if (typeof r.autoUpdate !== 'boolean') invalid()
  if (!localModelMirrorIds.includes(r.mirror as LocalModelMirrorId)) invalid()
  const feedUrl = optionalFeedUrl(r.feedUrl)
  const customMirrorOrigin = optionalFeedUrl(r.customMirrorOrigin).replace(/\/+$/, '')
  const lastSyncedAt = r.lastSyncedAt === null ? null : string(r.lastSyncedAt, 64)
  const lastError = r.lastError === null ? null : string(r.lastError, 2000)
  integer(r.remoteModelCount, 0, 500)
  integer(r.totalModelCount, 0, 500)
  if (r.source !== 'builtin' && r.source !== 'cached-feed' && r.source !== 'live-feed') invalid()
  return {
    feedUrl,
    autoUpdate: r.autoUpdate,
    mirror: r.mirror as LocalModelMirrorId,
    customMirrorOrigin,
    lastSyncedAt,
    lastError,
    remoteModelCount: Number(r.remoteModelCount),
    totalModelCount: Number(r.totalModelCount),
    source: r.source
  }
}

export function decodeLocalModelFeedRefreshResult(value: unknown): LocalModelFeedRefreshResult {
  const r = record(value, ['feed', 'models'])
  return {
    feed: decodeLocalModelFeedState(r.feed),
    models: decodeLocalModels(r.models)
  }
}

export function decodeLocalModelHubSearchInput(value: unknown): Required<LocalModelHubSearchInput> {
  if (value === undefined || value === null) return { query: '', sort: 'trending', limit: 18 }
  const r = record(value, ['query', 'sort', 'limit'])
  const query = r.query === undefined ? '' : string(r.query, 120).trim()
  const sort = r.sort === undefined ? 'trending' : (r.sort as LocalModelHubSort)
  if (!localModelHubSorts.includes(sort)) invalid()
  const limit = r.limit === undefined ? 18 : integer(r.limit, 1, 40)
  return { query, sort, limit }
}

export function decodeLocalModel(value: unknown): LocalModelView {
  const r = record(value, ['id','name','family','description','revision','bytes','quantization','license','state','capabilities','contextTokens','maxOutputTokens','recommendedOutputTokens','systemReserveTokens','samplingDefaults','progress','message','canDownload','operationId','operation','receivedBytes','totalBytes','downloadBytes','requiredDiskBytes','publisher','publisherKind','developmentStatus','repoId','downloads','likes','updatedAt'])
  localModelId(r.id); string(r.name,100); string(r.family,50); string(r.description,500); string(r.revision,100)
  integer(r.bytes,1,Number.MAX_SAFE_INTEGER); string(r.quantization,30); string(r.license,100)
  if (!localModelStates.includes(r.state as LocalModelState) || typeof r.canDownload !== 'boolean') invalid()
  if (!Array.isArray(r.capabilities) || r.capabilities.length > 7 || r.capabilities.some(c => !modelCapabilities.includes(c))) invalid()
  integer(r.contextTokens,128,1_048_576); integer(r.maxOutputTokens,128,128_000); integer(r.recommendedOutputTokens,128,128_000)
  if (r.systemReserveTokens !== undefined) integer(r.systemReserveTokens,0,1048576)
  if (r.samplingDefaults !== undefined) {
    const d = record(r.samplingDefaults, ['temperature', 'topP', 'sourceUrl', 'note'])
    if (typeof d.temperature !== 'number' || !Number.isFinite(d.temperature) || d.temperature < 0 || d.temperature > 2 || typeof d.topP !== 'number' || !Number.isFinite(d.topP) || d.topP < 0 || d.topP > 1) invalid()
    if (d.sourceUrl !== undefined && !/^https:\/\//.test(string(d.sourceUrl, 2048))) invalid()
    string(d.note,500)
  }
  integer(r.progress,0,100); string(r.message,500)
  if (r.publisher !== undefined) string(r.publisher,100)
  if (r.publisherKind !== undefined && r.publisherKind !== 'official' && r.publisherKind !== 'community') invalid()
  if (r.developmentStatus !== undefined && r.developmentStatus !== 'tested' && r.developmentStatus !== 'unverified') invalid()
  if (r.repoId !== undefined) string(r.repoId, 160)
  if (r.downloads !== undefined) integer(r.downloads, 0, Number.MAX_SAFE_INTEGER)
  if (r.likes !== undefined) integer(r.likes, 0, Number.MAX_SAFE_INTEGER)
  if (r.updatedAt !== undefined) string(r.updatedAt, 64)
  if (r.operationId !== undefined) localModelOperationId(r.operationId)
  if (r.operation !== undefined && r.operation !== 'inspect' && r.operation !== 'install') invalid()
  for (const key of ['receivedBytes','totalBytes','downloadBytes','requiredDiskBytes']) if (r[key] !== undefined) integer(r[key],0,Number.MAX_SAFE_INTEGER)
  if (r.receivedBytes !== undefined && (r.totalBytes === undefined || Number(r.receivedBytes)>Number(r.totalBytes))) invalid()
  return value as LocalModelView
}
export function decodeLocalModels(value: unknown): LocalModelView[] {
  if (!Array.isArray(value) || value.length > 200) invalid()
  const ids = new Set<string>()
  return value.map(item => {
    const model = decodeLocalModel(item)
    if (ids.has(model.id)) invalid()
    ids.add(model.id)
    return model
  })
}
export const localModelResultDecoders = {
  'local-models:list': decodeLocalModels,
  'local-models:inspect': decodeLocalModel,
  'local-models:install': decodeLocalModel,
  'local-models:cancel': (value: unknown) => { if (typeof value !== 'boolean') invalid(); return value },
  'local-models:feed-state': decodeLocalModelFeedState,
  'local-models:feed-config': decodeLocalModelFeedState,
  'local-models:feed-refresh': decodeLocalModelFeedRefreshResult,
  'local-models:hub-search': decodeLocalModelFeedRefreshResult
}
export function localModelOperationId(value: unknown): string {
  const id = string(value, 36)
  if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(id)) invalid()
  return id
}

export function localOutputOverride(value: unknown, connectionId: unknown): {maxTokensOverride?: number} {
  if (value === undefined) return {}
  if (connectionId !== LOCAL_CONNECTION_ID || typeof value !== 'number' || !Number.isSafeInteger(value) || value < 128 || value > 4096) throw new AppError('VALIDATION_ERROR', '本次本地输出预算应为 128 到 4096 tokens。', {recoverable: true})
  return {maxTokensOverride: value}
}
