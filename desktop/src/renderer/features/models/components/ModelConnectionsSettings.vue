<script setup lang="ts">
import type { LocalModelsApi, LocalModelView } from '../../../../contracts/models/local-model-contracts'
import { isReferencedBookSettings } from '../../../../contracts/models/book-model-settings'
import { computed, nextTick, onMounted, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import type { ModelConnectionsApi, ModelDefaultsView, BookModelsView, BookModelsSaved, DefaultApplicationPreview, ModelProbeResult } from '../../../../contracts/models/model-connections-contracts'
import type { GlobalConnectionsView, GlobalConnectionView, RemoteModelProtocol } from '../../../../contracts/models/model-connections'
import type { LegacyReusePreview } from '../../../../contracts/models/legacy-connection-reuse'
import { routingDraft, compileRouting, selectModel, modelTaskLabels, type ModelSlot } from '../services/model-connections-state'
import ArchiveAction from '../../../ui/ArchiveAction.vue'
import ArchiveFormField from '../../../ui/ArchiveFormField.vue'
import ModelRoutingForm from './ModelRoutingForm.vue'
import { saveTestedModelDefault } from '../services/model-quick-setup'
import ModelTestPanel from './ModelTestPanel.vue'

type VendorPreset = {
  id: string
  label: string
  mark: string
  name: string
  protocol: RemoteModelProtocol
  baseUrl: string
  local?: boolean
}

const VENDOR_PRESETS: readonly VendorPreset[] = [
  { id: 'deepseek', label: 'DeepSeek', mark: 'DS', name: 'DeepSeek', protocol: 'openai-compatible', baseUrl: 'https://api.deepseek.com/v1' },
  { id: 'siliconflow', label: '硅基流动', mark: 'SF', name: '硅基流动 SiliconFlow', protocol: 'openai-compatible', baseUrl: 'https://api.siliconflow.cn/v1' },
  { id: 'openrouter', label: 'OpenRouter', mark: 'OR', name: 'OpenRouter', protocol: 'openai-compatible', baseUrl: 'https://openrouter.ai/api/v1' },
  { id: 'gemini', label: 'Google Gemini', mark: 'GM', name: 'Google Gemini', protocol: 'gemini-native', baseUrl: 'https://generativelanguage.googleapis.com' },
  { id: 'anthropic', label: 'Claude', mark: 'CL', name: 'Anthropic Claude', protocol: 'anthropic-native', baseUrl: 'https://api.anthropic.com' },
  { id: 'openai', label: 'OpenAI', mark: 'OA', name: 'OpenAI', protocol: 'openai-responses', baseUrl: 'https://api.openai.com/v1' },
  { id: 'moonshot', label: 'Kimi', mark: 'KM', name: 'Kimi (Moonshot)', protocol: 'openai-compatible', baseUrl: 'https://api.moonshot.cn/v1' },
  { id: 'zhipu', label: '智谱 GLM', mark: 'ZP', name: '智谱 GLM', protocol: 'openai-compatible', baseUrl: 'https://open.bigmodel.cn/api/paas/v4' },
  { id: 'dashscope', label: '阿里百炼', mark: 'QW', name: '阿里百炼 Qwen', protocol: 'openai-compatible', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1' },
  { id: 'ark', label: '火山豆包', mark: 'DB', name: '火山方舟 (豆包)', protocol: 'openai-compatible', baseUrl: 'https://ark.cn-beijing.volces.com/api/v3' },
  { id: 'minimax', label: 'MiniMax', mark: 'MM', name: 'MiniMax', protocol: 'openai-compatible', baseUrl: 'https://api.minimaxi.com/v1' },
  { id: 'fastaitoken', label: 'FastAIToken', mark: 'FA', name: 'FastAIToken', protocol: 'openai-compatible', baseUrl: 'https://api.fastaitoken.com/v1' },
  { id: 'ollama', label: 'Ollama 本地', mark: 'OL', name: 'Ollama 本地网关', protocol: 'openai-compatible', baseUrl: 'http://127.0.0.1:11434/v1', local: true },
  { id: 'lmstudio', label: 'LM Studio', mark: 'LM', name: 'LM Studio 本地网关', protocol: 'openai-compatible', baseUrl: 'http://127.0.0.1:1234/v1', local: true },
  { id: 'custom', label: '自定义接口', mark: 'API', name: '', protocol: 'openai-compatible', baseUrl: '' }
]

const props = withDefaults(
  defineProps<{
    api: ModelConnectionsApi
    localApi?: LocalModelsApi
    bookAvailable?: boolean
    page?: 'connection' | 'routing'
    embedded?: boolean
    returnLabel?: string
  }>(),
  { page: 'connection', returnLabel: '返回创作' }
)
const localModels = ref<LocalModelView[]>([])
const localError = ref('')
onMounted(async () => {
  if (props.localApi) {
    try {
      localModels.value = await props.localApi.list()
    } catch {
      localError.value = '本地型号资料读取失败，可前往「模型商店」重新检测。'
    }
  }
})
const emit = defineEmits<{ changed: []; dirty: [value: boolean]; navigate: [page: 'connection' | 'routing']; return: [] }>()
const catalog = ref<GlobalConnectionsView | null>(null)
const defaults = ref<ModelDefaultsView | null>(null)
const book = ref<BookModelsView | null>(null)
const defaultDraft = ref(routingDraft(null))
const bookDraft = ref(routingDraft(null))
const defaultsOpen = ref(false)
const defaultBaseline = ref('')
const bookBaseline = ref('')
const defaultEdited = ref(false)
const defaultFormEpoch = ref(0)
const selected = ref<GlobalConnectionView | null>(null)
const activePresetId = ref('custom')
const copiedEndpoint = ref(false)
const keyInputRef = ref<HTMLInputElement | null>(null)
const nameInputRef = ref<HTMLInputElement | null>(null)
const form = ref<{ name: string; baseUrl: string; protocol: RemoteModelProtocol; apiKey: string; clearApiKey: boolean }>({
  name: '',
  baseUrl: '',
  protocol: 'openai-compatible',
  apiKey: '',
  clearApiKey: false
})
const formBaseline = ref(JSON.stringify(form.value))
const showForm = ref(false)
const removal = ref<{ connection: GlobalConnectionView; catalogRevision: number } | null>(null)
const activeConnectionId = ref('')
const availableConnections = computed(() => catalog.value?.connections.filter(c => c.enabled) ?? [])
const retiredConnections = computed(() => catalog.value?.connections.filter(c => !c.enabled) ?? [])
const activeConnection = computed(() => catalog.value?.connections.find(c => c.id === activeConnectionId.value))
const privateForm = ref<{ id: string; name: string; originalName: string; apiKey: string; clearApiKey: boolean } | null>(null)
const pending = ref(false)
const error = ref('')
const message = ref('')
const probeId = ref('')
const probeBusy = ref(false)
const mutationPending = ref(false)
type ValidationDraft = 'book' | 'defaults'
let validationFailure: { scope: ValidationDraft; snapshot: string; message: string } | undefined
const probeConnection = computed(() => catalog.value?.connections.find(item => item.id === probeId.value && item.enabled))
const reusePreview = ref<LegacyReusePreview | null>(null)
const applyPreview = ref<DefaultApplicationPreview | null>(null)
const reuseIds = ref<string[]>([])
const transferTarget = ref('')
const transferPreview = shallowRef<{
  token: string
  patch: unknown
  changes: Array<{ slot: string; before: string; after: string; model: string }>
} | null>(null)
let generation = 0
let copyTimer: ReturnType<typeof setTimeout> | undefined

const dirty = computed(
  () =>
    mutationPending.value ||
    probeBusy.value ||
    (showForm.value && JSON.stringify(form.value) !== formBaseline.value) ||
    Boolean(
      privateForm.value &&
        (privateForm.value.name !== privateForm.value.originalName || privateForm.value.apiKey || privateForm.value.clearApiKey)
    ) ||
    (defaultEdited.value && JSON.stringify(defaultDraft.value) !== defaultBaseline.value) ||
    Boolean(book.value && JSON.stringify(bookDraft.value) !== bookBaseline.value)
)
watch(dirty, value => emit('dirty', value))
watch(defaultDraft, value => { defaultEdited.value = JSON.stringify(value) !== defaultBaseline.value }, { deep: true, flush: 'sync' })
watch([() => JSON.stringify(bookDraft.value), () => JSON.stringify(defaultDraft.value)], ([bookValue, defaultValue]) => {
  const failed = validationFailure
  if (failed && (failed.scope === 'book' ? bookValue : defaultValue) !== failed.snapshot) {
    if (error.value === failed.message) error.value = ''
    validationFailure = undefined
  }
})

const privateConnections = computed(() =>
  !book.value
    ? []
    : isReferencedBookSettings(book.value.settings)
      ? book.value.settings.references.flatMap(r =>
          r.kind === 'legacy-private' ? [{ id: r.id, originalId: r.originalConnectionId, name: r.name, baseUrl: r.baseUrl }] : []
        )
      : book.value.settings.connections.map(c => ({ ...c, originalId: c.id }))
)
const globalOptions = computed(() => [
  ...(catalog.value?.connections.map(c => ({
    value: `global:${c.id}`,
    label: `${c.name}${c.enabled ? '' : ' · 已停用'}`,
    disabled: !c.enabled,
    protocol: c.protocol,
    baseUrl: c.baseUrl,
    revision: c.revision
  })) ?? []),
  { value: 'local', label: '本地推理（模型商店） · 无需密钥', protocol: 'local' }
])
const bookOptions = computed(() => [
  ...globalOptions.value,
  ...privateConnections.value.map(c => ({
    value: `private:${c.id}`,
    label: `${c.name} · 旧私有配置`,
    baseUrl: c.baseUrl,
    protocol: 'openai-compatible'
  }))
])
const credentialLabel = (c: GlobalConnectionView) =>
  c.credentialState === 'stored' ? '密钥已加密存储' : c.credentialState === 'missing' ? '未填写密钥' : '系统解密暂不可用'
const protocolLabel = (protocol: RemoteModelProtocol) =>
  ({
    'gemini-native': 'Gemini Native',
    'openai-compatible': 'OpenAI Chat',
    'openai-responses': 'OpenAI Responses',
    'anthropic-native': 'Anthropic Messages'
  })[protocol]
const protocolShortLabel = (protocol: RemoteModelProtocol) =>
  ({
    'gemini-native': 'Gemini',
    'openai-compatible': 'OpenAI',
    'openai-responses': 'Responses',
    'anthropic-native': 'Anthropic'
  })[protocol]

function detectPreset(baseUrl = '', name = ''): VendorPreset | undefined {
  const lowerUrl = baseUrl.trim().toLowerCase()
  const lowerName = name.trim().toLowerCase()
  return VENDOR_PRESETS.find(
    p =>
      p.id !== 'custom' &&
      ((p.baseUrl && lowerUrl.startsWith(p.baseUrl.toLowerCase().replace(/\/v\d+$/, ''))) ||
        lowerName === p.label.toLowerCase() ||
        lowerName === p.name.toLowerCase())
  )
}

function connectionMark(c: Pick<GlobalConnectionView, 'name' | 'baseUrl'>): string {
  const matched = detectPreset(c.baseUrl, c.name)
  if (matched) return matched.mark
  const trimmed = c.name.trim()
  if (!trimmed) return 'AI'
  const ascii = trimmed.replace(/[^A-Za-z0-9]/g, '')
  if (ascii.length >= 2) return ascii.slice(0, 2).toUpperCase()
  return trimmed.slice(0, 1).toUpperCase()
}

function connectionStatusKind(c: GlobalConnectionView): 'ready' | 'missing' | 'disabled' {
  if (!c.enabled) return 'disabled'
  return c.credentialState === 'stored' ? 'ready' : 'missing'
}

const activePreset = computed(() => VENDOR_PRESETS.find(p => p.id === activePresetId.value))
const endpointHelp = computed(() =>
  form.value.protocol === 'gemini-native'
    ? '填写服务根地址（如 https://generativelanguage.googleapis.com，不要加 /v1）。'
    : '填写服务商 API 地址（通常以 /v1 结尾；Anthropic Messages 也支持根地址）。'
)
const apiKeyHelp = computed(() =>
  activePreset.value?.local
    ? '本地 Ollama / LM Studio 默认无需云端付费密钥；如需启用连通性探测，可填写任意占位字符（如 ollama）。'
    : '密钥由操作系统安全加密存储且绝不回显；编辑已有接口时留空则保持原密钥不变。'
)

async function applyVendorPreset(preset: VendorPreset) {
  activePresetId.value = preset.id
  if (preset.id === 'custom') {
    if (!selected.value) {
      form.value.name = ''
      form.value.baseUrl = ''
    }
    await nextTick()
    nameInputRef.value?.focus()
    return
  }
  form.value.name = preset.name
  form.value.protocol = preset.protocol
  form.value.baseUrl = preset.baseUrl
  await nextTick()
  keyInputRef.value?.focus()
}

async function copyEndpoint(url: string) {
  try {
    await navigator.clipboard?.writeText(url)
    copiedEndpoint.value = true
    if (copyTimer) clearTimeout(copyTimer)
    copyTimer = setTimeout(() => {
      copiedEndpoint.value = false
    }, 1600)
  } catch {
    copiedEndpoint.value = false
  }
}

function savedMessage(result: BookModelsSaved, action: string) {
  if (result.authority === 'files') return `${action}已保存到本书文件。其他作品保持不变。`
  const mirror = {
    synced: '可读镜像已同步。',
    pending: '可读镜像待同步，请到项目数据核对。',
    conflict: '可读镜像有外部修改，原文件已保留，请到项目数据核对。',
    failed: '镜像同步失败，正式结果已保存，请到项目数据重试。',
    'not-applicable': ''
  }[result.mirrorStatus]
  return `${action}已保存到正式数据库。${mirror}`
}

async function run(work: () => Promise<void>, locksNavigation = true, validationDraft?: ValidationDraft) {
  if (pending.value || probeBusy.value) return
  const snapshot = validationDraft ? JSON.stringify(validationDraft === 'book' ? bookDraft.value : defaultDraft.value) : ''
  validationFailure = undefined
  const request = generation
  pending.value = true
  mutationPending.value = locksNavigation
  error.value = ''
  message.value = ''
  try {
    await work()
  } catch (cause) {
    if (request !== generation) return
    const text = cause && typeof cause === 'object' && 'message' in cause ? String(cause.message) : '操作未完成，请检查后重试；输入已保留。'
    const failed =
      validationDraft && cause && typeof cause === 'object' && 'code' in cause && cause.code === 'VALIDATION_ERROR'
        ? { scope: validationDraft, snapshot, message: text }
        : undefined
    if (failed && snapshot !== JSON.stringify(failed.scope === 'book' ? bookDraft.value : defaultDraft.value)) return
    error.value = text
    validationFailure = failed
  } finally {
    if (request === generation) {
      pending.value = false
      mutationPending.value = false
    }
  }
}

async function loadBook() {
  if (!props.bookAvailable) return
  const request = generation
  const value = await props.api.book()
  if (request !== generation) return
  book.value = value
  bookDraft.value = routingDraft(value.settings)
  bookBaseline.value = JSON.stringify(bookDraft.value)
}

async function load() {
  removal.value = null
  transferPreview.value = null
  const request = generation
  await run(async () => {
    const c = await props.api.list()
    if (request !== generation) return
    catalog.value = c
    if (!c.connections.some(item => item.id === activeConnectionId.value)) {
      activeConnectionId.value = c.connections.find(item => item.enabled)?.id ?? c.connections[0]?.id ?? ''
    }
    const d = await props.api.defaults()
    if (request !== generation) return
    defaults.value = d
    defaultDraft.value = routingDraft(d.template)
    defaultBaseline.value = JSON.stringify(defaultDraft.value)
    defaultEdited.value = false
    defaultFormEpoch.value++
    await loadBook()
  }, false)
}

function selectConnection(c: GlobalConnectionView) {
  if (dirty.value) return
  cancelEdit()
  removal.value = null
  probeId.value = ''
  copiedEndpoint.value = false
  activeConnectionId.value = c.id
}

function editConnection(c?: GlobalConnectionView) {
  if (showForm.value && JSON.stringify(form.value) !== formBaseline.value) {
    error.value = '当前接口还有未保存的输入，请先保存或取消编辑。'
    return
  }
  selected.value = c ? { ...c } : null
  if (c) activeConnectionId.value = c.id
  form.value = {
    name: c?.name ?? '',
    baseUrl: c?.baseUrl ?? '',
    protocol: c?.protocol ?? 'openai-compatible',
    apiKey: '',
    clearApiKey: false
  }
  activePresetId.value = c ? (detectPreset(c.baseUrl, c.name)?.id ?? 'custom') : 'custom'
  formBaseline.value = JSON.stringify(form.value)
  showForm.value = true
  probeId.value = ''
}

function cancelEdit() {
  form.value.apiKey = ''
  form.value.clearApiKey = false
  showForm.value = false
  formBaseline.value = JSON.stringify(form.value)
}

async function saveConnection() {
  await run(async () => {
    if (!catalog.value) throw Error('请先读取接口库。')
    const change = { ...form.value }
    const current = selected.value
    const revision = catalog.value.revision
    const knownIds = new Set(catalog.value.connections.map(c => c.id))
    const request = generation
    if (!change.name.trim() || !change.baseUrl.trim()) throw Error('请填写接口名称和服务地址。')
    const key = change.apiKey.trim() ? { apiKey: change.apiKey } : change.clearApiKey ? { clearApiKey: true } : {}
    catalog.value = current
      ? await props.api.update({
          expectedRevision: revision,
          id: current.id,
          connectionRevision: current.revision,
          name: change.name.trim(),
          baseUrl: change.baseUrl.trim(),
          protocol: change.protocol,
          ...key
        })
      : await props.api.create({
          expectedRevision: revision,
          name: change.name.trim(),
          baseUrl: change.baseUrl.trim(),
          protocol: change.protocol,
          ...(change.apiKey.trim() ? { apiKey: change.apiKey } : {})
        })
    if (request !== generation) return
    activeConnectionId.value = current?.id ?? catalog.value.connections.find(c => !knownIds.has(c.id))?.id ?? ''
    cancelEdit()
    message.value = current ? '接口配置（含协议、服务地址与密钥状态）已更新。' : '新 API 服务商已添加，可立即拉取模型列表或分配给作品。'
    emit('changed')
  })
}

async function toggle(c: GlobalConnectionView) {
  await run(async () => {
    catalog.value = await props.api.update({
      expectedRevision: catalog.value!.revision,
      id: c.id,
      connectionRevision: c.revision,
      enabled: !c.enabled
    })
    probeId.value = ''
    message.value = c.enabled ? '接口已停用；正文仍可正常手写编辑。' : '接口已重新启用。'
    emit('changed')
  })
}

function requestRemoval(c: GlobalConnectionView) {
  if (pending.value || dirty.value || !catalog.value) return
  removal.value = { connection: { ...c }, catalogRevision: catalog.value.revision }
}

async function confirmRemoval() {
  if (dirty.value || !removal.value) return
  const captured = removal.value
  const request = generation
  await run(async () => {
    const result = await props.api.remove({
      expectedRevision: captured.catalogRevision,
      id: captured.connection.id,
      connectionRevision: captured.connection.revision
    })
    if (request !== generation) return
    catalog.value = result
    removal.value = null
    probeId.value = ''
    cancelEdit()
    activeConnectionId.value = result.connections[0]?.id ?? ''
    message.value = '接口及本机已存密钥已删除。引用它的作品需重新选择接口，书稿不受影响。'
    emit('changed')
    try {
      const value = await props.api.defaults()
      if (request === generation) defaults.value = value
    } catch {
      if (request === generation) error.value = '接口已删除，但默认分配刷新失败，请重新读取。'
    }
  })
}

async function saveDefault(clear = false) {
  await run(
    async () => {
      if (!defaults.value || !catalog.value) throw Error('请先重新读取默认分配。')
      const template = clear ? null : compileRouting(defaultDraft.value, catalog.value).template
      defaults.value = await props.api.saveDefaults({
        expectedRevision: defaults.value.revision,
        expectedCatalogRevision: catalog.value.revision,
        template
      })
      defaultDraft.value = routingDraft(defaults.value.template)
      defaultBaseline.value = JSON.stringify(defaultDraft.value)
      defaultEdited.value = false
      defaultFormEpoch.value++
      message.value = clear ? '已清空新书默认。已有作品保持不变。' : '新作品默认模型已保存，之后新建作品将自动套用。'
      try {
        catalog.value = await props.api.list()
      } catch {
        error.value = '默认分配已保存，但接口库刷新失败，请重新读取后再编辑。'
      }
    },
    true,
    'defaults'
  )
}

async function saveBook(returnAfter = false) {
  let saved = false
  await run(
    async () => {
      if (!book.value || !catalog.value) throw Error('请先读取本书分配。')
      const request = generation
      const result = await props.api.saveBook({
        token: book.value.token,
        patch: compileRouting(bookDraft.value, catalog.value, book.value.settings).patch
      })
      if (request !== generation) return
      bookDraft.value = routingDraft(result.settings)
      bookBaseline.value = JSON.stringify(bookDraft.value)
      message.value = savedMessage(result, '本书模型分配')
      await refreshAfterCommit()
      emit('changed')
      saved = !error.value
    },
    true,
    'book'
  )
  await nextTick()
  if (saved && returnAfter) emit('return')
}

async function chooseTestedDefault(result: ModelProbeResult) {
  await run(async () => {
    const request = generation
    const value = await saveTestedModelDefault(props.api, result)
    if (request !== generation) return
    defaults.value = value
    defaultDraft.value = routingDraft(value.template)
    defaultBaseline.value = JSON.stringify(defaultDraft.value)
    defaultEdited.value = false
    defaultFormEpoch.value++
    message.value = `已将 ${result.model} 设为新作品默认模型。已有作品保持原分配。`
    try {
      const next = await props.api.list()
      if (request === generation) catalog.value = next
    } catch {
      if (request === generation) error.value = '新书默认已保存，但接口列表刷新失败，请重新读取后再编辑。'
    }
  })
}

async function previewDefaults() {
  await run(async () => {
    if (!book.value || !defaults.value) throw Error('请先读取分配。')
    applyPreview.value = await props.api.previewApply({ bookRevision: book.value.revision, defaultRevision: defaults.value.revision })
  })
}
async function refreshAfterCommit() {
  try {
    await loadBook()
  } catch {
    if (book.value) book.value.token = ''
    error.value = '保存已经成功，但后续读取失败；请重新读取后再编辑。'
  }
}
async function confirmDefaults() {
  await run(async () => {
    if (!applyPreview.value) return
    const result = await props.api.confirmApply(applyPreview.value.token)
    applyPreview.value = null
    message.value = savedMessage(result, '应用的默认分配')
    await refreshAfterCommit()
    emit('changed')
  })
}
async function previewReuse() {
  await run(async () => {
    if (!catalog.value || !reuseIds.value.length) throw Error('请先勾选要加入全局库的本书私有接口。')
    reusePreview.value = await props.api.previewReuse({ selectedIds: [...reuseIds.value], expectedRevision: catalog.value.revision })
  })
}
async function confirmReuse() {
  await run(async () => {
    if (!reusePreview.value) return
    await props.api.confirmReuse(reusePreview.value.token)
    reusePreview.value = null
    reuseIds.value = []
    message.value = '所选接口已加入全局库。'
    try {
      catalog.value = await props.api.list()
    } catch {
      error.value = '复用已完成，但接口库刷新失败，请重新读取。'
    }
  })
}
function editPrivate(c: { id: string; name: string }) {
  if (privateForm.value && (privateForm.value.name !== privateForm.value.originalName || privateForm.value.apiKey || privateForm.value.clearApiKey)) {
    error.value = '请先保存或取消当前私有接口输入。'
    return
  }
  privateForm.value = { id: c.id, name: c.name, originalName: c.name, apiKey: '', clearApiKey: false }
}
async function savePrivate(keyOnly: boolean) {
  await run(async () => {
    if (!book.value || !privateForm.value) throw Error('请先重新读取本书私有接口。')
    const input = { ...privateForm.value }
    const token = book.value.token
    if (keyOnly) {
      const configured = await props.api.savePrivateKey({
        token,
        id: input.id,
        ...(input.clearApiKey ? { clearApiKey: true } : { apiKey: input.apiKey })
      })
      privateForm.value.apiKey = ''
      privateForm.value.clearApiKey = false
      message.value = configured ? '本书私有密钥已保存。' : '本书私有密钥已清除。'
    } else {
      const saved = await props.api.renamePrivate({ token, id: input.id, name: input.name })
      privateForm.value.originalName = input.name
      message.value = savedMessage(saved, '本书私有接口名称')
    }
    await refreshAfterCommit()
    emit('changed')
  })
}
function previewTransfer() {
  if (!book.value || !catalog.value || dirty.value) return
  const target = catalog.value.connections.find(c => c.id === transferTarget.value && c.enabled)
  if (!target) {
    error.value = '请选择已有的全局接口。'
    return
  }
  const next = JSON.parse(JSON.stringify(bookDraft.value)) as typeof bookDraft.value
  const changes = [] as Array<{ slot: string; before: string; after: string; model: string }>
  for (const slot of Object.keys(modelTaskLabels) as ModelSlot[]) {
    const p = next.profiles[slot]
    if (!p.selection.startsWith('private:')) continue
    changes.push({
      slot: modelTaskLabels[slot],
      before: privateConnections.value.find(c => `private:${c.id}` === p.selection)?.name ?? '旧私有接口',
      after: target.name,
      model: p.model
    })
    next.profiles[slot] = selectModel(p, p.model, `global:${target.id}`)
  }
  if (!changes.length) {
    error.value = '当前分配没有使用旧私有接口。'
    return
  }
  try {
    transferPreview.value = { token: book.value.token, patch: compileRouting(next, catalog.value, book.value.settings).patch, changes }
  } catch (e) {
    error.value = e instanceof Error ? e.message : '无法预览，请重新读取。'
  }
}
async function confirmTransfer() {
  const preview = transferPreview.value
  if (!preview) return
  await run(async () => {
    const result = await props.api.saveBook({ token: preview.token, patch: preview.patch })
    transferPreview.value = null
    bookDraft.value = routingDraft(result.settings)
    bookBaseline.value = JSON.stringify(bookDraft.value)
    message.value = savedMessage(result, '转用全局接口')
    await refreshAfterCommit()
    emit('changed')
  })
}
onMounted(load)
onBeforeUnmount(() => {
  generation++
  if (copyTimer) clearTimeout(copyTimer)
  form.value.apiKey = ''
  if (privateForm.value) privateForm.value.apiKey = ''
  emit('dirty', false)
  void props.api.cancelTest().catch(() => {})
  void props.api.cancelPreviews().catch(() => {})
})
defineExpose({ dirty, reload: load })
</script>

<template>
  <div class="global-model-settings settings-card vsc-model-connections" data-testid="global-model-settings" :aria-busy="pending">
    <header class="model-section-header">
      <div class="model-section-title">
        <h3>{{ page === 'routing' ? '当前作品模型路由' : 'API 服务商池与默认模型' }}</h3>
        <p>{{ page === 'routing' ? '为当前作品绑定统一模型或按创作环节路由模型，独立于其他小说。' : '集中管理所有云端与本地网关服务商；添加一次即可跨全部作品共享，密钥由系统加密保护。' }}</p>
      </div>
      <div class="model-actions">
        <ArchiveAction v-if="page === 'connection'" variant="primary" :disabled="dirty || (showForm && !selected)" data-testid="global-add-connection" @click="editConnection()">
          <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M8 3v10M3 8h10" stroke-linecap="round"/></svg>
          <span>添加服务商</span>
        </ArchiveAction>
        <ArchiveAction v-if="page === 'routing' && book" :disabled="pending || dirty || !defaults?.template" :title="defaults?.template ? '将通用设置里的新书默认模型配置套用到当前作品' : '请先在「通用设置 → API 接口与默认模型」中保存新书默认模型'" data-testid="apply-global-defaults-to-book" @click="previewDefaults">套用新书默认模型</ArchiveAction>
        <ArchiveAction v-if="page === 'routing'" :disabled="pending || dirty" @click="emit('navigate', 'connection')">管理服务商池</ArchiveAction>
        <ArchiveAction :disabled="pending || dirty" @click="load">刷新</ArchiveAction>
      </div>
    </header>

    <div v-if="error" class="model-notice error" role="alert">{{ error }}</div>
    <div v-if="message" class="model-notice" role="status">{{ message }}</div>

    <!-- Page 1: Magpie-Style Providers Pool + New Book Default Routing -->
    <template v-if="page === 'connection'">
      <div class="magpie-provider-shell">
        <!-- Left Rail: Providers Pool -->
        <nav class="provider-rail" aria-label="已保存的 API 接口">
          <div class="provider-rail-header">
            <span>服务商池</span>
            <em class="provider-count-pill">{{ availableConnections.length }}</em>
          </div>

          <p v-if="catalog && !availableConnections.length && !retiredConnections.length" class="empty-copy">
            暂未接入服务商。点击右上角「添加服务商」可一键选用 DeepSeek、硅基流动、Gemini、Claude、Ollama 等预设。
          </p>

          <div class="provider-rail-list">
            <article v-for="c in availableConnections" :key="c.id" :data-global-id="c.id">
              <button
                type="button"
                class="provider-item"
                :class="{ selected: activeConnectionId === c.id && !(showForm && !selected) }"
                :aria-current="activeConnectionId === c.id && !(showForm && !selected) ? 'true' : undefined"
                :disabled="pending || dirty"
                @click="selectConnection(c)"
              >
                <span class="provider-mark" aria-hidden="true">{{ connectionMark(c) }}</span>
                <span class="provider-item-copy">
                  <b>{{ c.name }}</b>
                  <small>{{ protocolShortLabel(c.protocol) }} · {{ c.credentialState === 'stored' ? '就绪' : '待填密钥' }}</small>
                </span>
                <i class="provider-dot" :data-status="connectionStatusKind(c)" :title="credentialLabel(c)" aria-hidden="true" />
              </button>
            </article>
          </div>

          <details v-if="retiredConnections.length" class="provider-retired" data-testid="retired-connections">
            <summary>已停用 ({{ retiredConnections.length }})</summary>
            <div class="provider-rail-list">
              <article v-for="c in retiredConnections" :key="c.id" :data-global-id="c.id">
                <button
                  type="button"
                  class="provider-item is-retired"
                  :class="{ selected: activeConnectionId === c.id && !(showForm && !selected) }"
                  :disabled="pending || dirty"
                  @click="selectConnection(c)"
                >
                  <span class="provider-mark muted" aria-hidden="true">{{ connectionMark(c) }}</span>
                  <span class="provider-item-copy">
                    <b>{{ c.name }}</b>
                    <small>已停用</small>
                  </span>
                  <i class="provider-dot" data-status="disabled" aria-hidden="true" />
                </button>
              </article>
            </div>
          </details>
        </nav>

        <!-- Right Surface: Add/Edit Preset Form OR Provider Inspector -->
        <section class="provider-inspector" aria-label="接口详情">
          <form v-if="showForm" class="provider-form" data-testid="global-connection-form" @submit.prevent="saveConnection">
            <fieldset :disabled="pending">
              <legend class="form-legend">{{ selected ? '编辑 API 接口' : '添加 API 接口' }}</legend>

              <header class="connection-form-heading">
                <div>
                  <h4>{{ selected ? `编辑服务商 · ${selected.name}` : '添加 API 服务商' }}</h4>
                  <p>{{ selected ? '可调整名称、协议、Base URL 或更新密钥；留空密钥将保留本机原加密密钥。' : '点选常用厂商预设即可自动填好协议与地址，粘贴 API Key 即可完成接入。' }}</p>
                </div>
              </header>

              <!-- Magpie Built-in Vendor Presets Bar -->
              <div class="preset-section">
                <span class="preset-caption">{{ selected ? '快速套用厂商协议与地址模板' : '选择服务商预设（一键自动填充协议与 Base URL）' }}</span>
                <div class="preset-grid" role="group" aria-label="常用服务商预设">
                  <button
                    v-for="preset in VENDOR_PRESETS"
                    :key="preset.id"
                    type="button"
                    class="preset-chip"
                    :class="{ active: activePresetId === preset.id }"
                    :data-testid="`provider-preset-${preset.id}`"
                    @click="applyVendorPreset(preset)"
                  >
                    <i aria-hidden="true">{{ preset.mark }}</i>
                    <span>{{ preset.label }}</span>
                  </button>
                </div>
              </div>

              <div class="model-fields">
                <ArchiveFormField label="服务商名称" v-slot="{ controlProps }">
                  <input
                    ref="nameInputRef"
                    v-bind="controlProps"
                    v-model="form.name"
                    maxlength="80"
                    required
                    placeholder="例如：DeepSeek / 硅基流动 / Gemini"
                    data-testid="global-connection-name"
                  />
                </ArchiveFormField>

                <ArchiveFormField label="接口协议" v-slot="{ controlProps }">
                  <select v-bind="controlProps" aria-label="接口协议" v-model="form.protocol" required data-testid="global-connection-protocol">
                    <option value="openai-compatible">OpenAI Chat 兼容 (/v1/chat/completions)</option>
                    <option value="openai-responses">OpenAI Responses (/v1/responses)</option>
                    <option value="gemini-native">Google Gemini Native</option>
                    <option value="anthropic-native">Anthropic Messages (Claude)</option>
                  </select>
                </ArchiveFormField>

                <ArchiveFormField label="API 服务地址 (Base URL)" :help="endpointHelp" v-slot="{ controlProps }">
                  <input
                    v-bind="controlProps"
                    v-model="form.baseUrl"
                    type="url"
                    maxlength="2048"
                    required
                    class="mono-input"
                    data-testid="global-connection-url"
                    :placeholder="form.protocol === 'gemini-native' ? 'https://generativelanguage.googleapis.com' : 'https://api.deepseek.com/v1'"
                  />
                </ArchiveFormField>

                <ArchiveFormField label="API 密钥 (API Key)" :help="apiKeyHelp" v-slot="{ controlProps }">
                  <input
                    ref="keyInputRef"
                    v-bind="controlProps"
                    v-model="form.apiKey"
                    type="password"
                    maxlength="4096"
                    autocomplete="new-password"
                    :disabled="form.clearApiKey"
                    :placeholder="selected && selected.credentialState === 'stored' ? '已加密保存，留空表示不修改密钥' : activePreset?.local ? '本地网关可留空或填 ollama' : '粘贴 sk-... 密钥'"
                    data-testid="global-connection-key"
                  />
                </ArchiveFormField>
              </div>

              <label v-if="selected && selected.credentialState === 'stored'" class="model-check">
                <input v-model="form.clearApiKey" type="checkbox" :disabled="Boolean(form.apiKey)" />
                <span>清除已保存的本机密钥</span>
              </label>

              <div class="model-actions form-footer-actions">
                <ArchiveAction type="submit" variant="primary" data-testid="global-save-connection">保存服务商</ArchiveAction>
                <ArchiveAction @click="cancelEdit">取消</ArchiveAction>
              </div>
            </fieldset>
          </form>

          <template v-else-if="activeConnection">
            <div class="inspector-card">
              <header class="inspector-header">
                <div class="inspector-identity">
                  <span class="provider-mark large" aria-hidden="true">{{ connectionMark(activeConnection) }}</span>
                  <div class="inspector-title-block">
                    <div class="inspector-title-row">
                      <h4>{{ activeConnection.name }}</h4>
                      <span class="inspector-pill" :data-status="connectionStatusKind(activeConnection)">
                        {{ !activeConnection.enabled ? '已停用' : credentialLabel(activeConnection) }}
                      </span>
                      <span class="inspector-pill subtle">{{ protocolLabel(activeConnection.protocol) }}</span>
                    </div>
                    <p>{{ activeConnection.enabled ? '已启用并可供全书架作品路由调用。' : '当前已停用；重新启用后即可恢复模型调用。' }}</p>
                  </div>
                </div>

                <div class="model-actions">
                  <ArchiveAction compact :disabled="pending || dirty" data-testid="edit-global-connection" @click="editConnection(activeConnection)">编辑配置</ArchiveAction>
                  <ArchiveAction compact :disabled="pending || dirty" @click="toggle(activeConnection)">{{ activeConnection.enabled ? '停用' : '启用' }}</ArchiveAction>
                  <ArchiveAction variant="danger" compact :disabled="pending || dirty" data-testid="delete-global-connection" @click="requestRemoval(activeConnection)">删除</ArchiveAction>
                </div>
              </header>

              <div class="endpoint-bar">
                <span class="endpoint-tag">ENDPOINT</span>
                <code class="model-endpoint" data-testid="active-connection-endpoint">{{ activeConnection.baseUrl }}</code>
                <ArchiveAction compact data-testid="copy-connection-endpoint" @click="copyEndpoint(activeConnection.baseUrl)">
                  {{ copiedEndpoint ? '已复制' : '复制地址' }}
                </ArchiveAction>
              </div>

              <div class="inspector-toolbar">
                <div class="model-actions">
                  <ArchiveAction
                    v-if="!probeConnection"
                    :variant="bookAvailable ? 'secondary' : 'primary'"
                    :disabled="dirty || !activeConnection.enabled || activeConnection.credentialState !== 'stored'"
                    data-testid="open-model-tests"
                    @click="probeId = activeConnection.id"
                  >
                    拉取模型与连通测试
                  </ArchiveAction>
                  <ArchiveAction v-else compact :disabled="probeBusy" @click="probeId = ''">收起模型测试</ArchiveAction>

                  <ArchiveAction
                    v-if="bookAvailable"
                    variant="primary"
                    :disabled="pending || dirty"
                    data-testid="configure-book-models"
                    @click="emit('navigate', 'routing')"
                  >
                    为当前作品分配模型
                  </ArchiveAction>
                </div>
                <small v-if="activeConnection.credentialState !== 'stored'" class="inspector-hint">
                  提示：点击右上角「编辑配置」填入 API Key 后即可一键拉取模型列表并测试连通性。
                </small>
              </div>

              <ModelTestPanel
                v-if="probeConnection"
                :key="`${probeConnection.id}:${probeConnection.revision}`"
                :api="api"
                :connection="probeConnection"
                :disabled="pending || defaultEdited"
                allow-default
                @busy="probeBusy = $event"
                @choose="chooseTestedDefault"
              />
            </div>

            <section v-if="removal" class="model-review" data-testid="delete-global-connection-confirm" role="region" aria-label="确认删除接口">
              <h4>确认删除服务商“{{ removal.connection.name }}”？</h4>
              <code class="model-endpoint">{{ removal.connection.baseUrl }}</code>
              <p>将一并清除本机加密保存的密钥。引用该服务商的作品重新选择其他服务商即可，已有小说书稿不受任何影响。</p>
              <div class="model-actions">
                <ArchiveAction variant="danger" :disabled="pending || dirty" data-testid="confirm-delete-global-connection" @click="confirmRemoval">确认删除接口</ArchiveAction>
                <ArchiveAction :disabled="pending" data-testid="cancel-delete-global-connection" @click="removal = null">取消</ArchiveAction>
              </div>
            </section>
          </template>

          <div v-else-if="catalog" class="connection-empty">
            <h4>接入你的第一个 AI 服务商</h4>
            <p>内置 DeepSeek、硅基流动、OpenRouter、Google Gemini、Anthropic Claude、OpenAI、Kimi、智谱、百炼、豆包与本地 Ollama / LM Studio 预设；也可前往「在线模型商店」下载 GGUF 离线推理模型。</p>
            <ArchiveAction variant="primary" :disabled="pending" data-testid="empty-add-connection" @click="editConnection()">添加 API 服务商</ArchiveAction>
          </div>
        </section>
      </div>

      <!-- New Book Default Model Routing -->
      <details :open="defaultsOpen" class="model-defaults" @toggle="defaultsOpen = ($event.target as HTMLDetailsElement).open">
        <summary>
          <span class="defaults-summary-main">
            <b>新作品默认模型路由</b>
            <span v-if="defaults?.template" class="inspector-pill subtle">
              {{ defaults.template.routingMode === 'shared' ? `统一 · ${defaults.template.shared.model}` : '按写作环节分工' }}
            </span>
            <span v-else class="defaults-summary-sub">暂未设置（展开配置新建小说自动带入的模型）</span>
            <span v-if="defaults?.references.some(r => r.state !== 'enabled')" class="error"> · 所选服务商不可用，请重新指定</span>
          </span>
        </summary>
        <p>仅在今后新建作品时自动套用；书架上已有作品各自保持独立模型路由。</p>
        <ModelRoutingForm
          :key="defaultFormEpoch"
          v-model="defaultDraft"
          :options="globalOptions"
          :api="api"
          :local-models="localModels"
          :disabled="pending || probeBusy || showForm"
          @busy="probeBusy = $event"
        />
        <div class="model-actions">
          <ArchiveAction variant="primary" :disabled="pending || probeBusy || !defaults" data-testid="save-new-book-defaults" @click="saveDefault()">保存新书默认模型</ArchiveAction>
          <ArchiveAction :disabled="pending || probeBusy || !defaults?.template" @click="saveDefault(true)">清空默认</ArchiveAction>
        </div>
      </details>
    </template>

    <!-- Page 2: Active Book Model Routing -->
    <template v-if="page === 'routing'">
      <div v-if="!bookAvailable" class="model-notice" data-testid="routing-bookshelf-scope-hint">
        <h4>当前尚未打开作品（位于书架页）</h4>
        <p>「本书模型」用于为单部小说独立配置写作与审校模型路由。请先从书架打开一部作品，或切到「通用设置」管理服务商池与新作品默认模型。</p>
        <div class="model-actions">
          <ArchiveAction variant="primary" @click="emit('navigate', 'connection')">前往「通用设置」管理 API 服务商池</ArchiveAction>
        </div>
      </div>

      <template v-else-if="book">
        <div v-if="!catalog?.connections.length && !privateConnections.length" class="model-notice">
          <p>当前尚未添加云端 API 服务商；你可以先添加一个服务商，或直接选择「模型商店」中已安装的本地离线模型。</p>
          <ArchiveAction :disabled="pending || dirty" @click="emit('navigate', 'connection')">去添加 API 服务商</ArchiveAction>
        </div>
        <p v-if="localError" class="error" role="alert">{{ localError }}</p>
        <ModelRoutingForm :key="book.token" v-model="bookDraft" :options="bookOptions" :api="api" :local-models="localModels" :disabled="pending" @busy="probeBusy = $event" />

        <footer class="book-model-actions">
          <div class="model-actions">
            <ArchiveAction variant="primary" :disabled="pending || probeBusy || !book.token" data-testid="save-book-models" @click="saveBook()">保存本书模型</ArchiveAction>
            <ArchiveAction v-if="embedded" :disabled="pending || probeBusy || !book.token" data-testid="save-book-models-return" @click="saveBook(true)">保存并{{ returnLabel }}</ArchiveAction>
          </div>
          <span class="save-state">{{ JSON.stringify(bookDraft) === bookBaseline ? '当前路由已保存' : '有修改尚未保存' }}</span>
        </footer>

        <details v-if="defaults?.template" class="model-defaults">
          <summary>套用「新作品默认模型」到本书</summary>
          <p>先预览差异再确认写入，不会影响其他小说。</p>
          <ArchiveAction :disabled="pending || dirty" @click="previewDefaults">预览套用默认模型</ArchiveAction>
        </details>

        <section v-if="applyPreview" class="model-review" data-testid="apply-model-defaults-preview">
          <h4>即将应用新书默认模型（版本 {{ applyPreview.defaultRevision }}）</h4>
          <table>
            <thead>
              <tr><th>任务项</th><th>当前</th><th>应用后</th></tr>
            </thead>
            <tbody>
              <tr v-for="c in applyPreview.changes" :key="c.field"><td>{{ c.field }}</td><td>{{ c.before }}</td><td>{{ c.after }}</td></tr>
            </tbody>
          </table>
          <div class="model-actions">
            <ArchiveAction variant="primary" :disabled="pending" @click="confirmDefaults">确认应用到本书</ArchiveAction>
            <ArchiveAction :disabled="pending" @click="applyPreview = null; api.cancelPreviews()">取消</ArchiveAction>
          </div>
        </section>
      </template>
    </template>

    <!-- Legacy Private Connection Migration Helper -->
    <details v-if="book && privateConnections.length" class="model-private" data-testid="legacy-organize">
      <summary>迁移本书旧版私有接口 ({{ privateConnections.length }})</summary>
      <p>可将旧版单书私有接口一键切换为全局共享服务商。</p>
      <div class="model-actions">
        <ArchiveFormField label="目标全局接口" v-slot="{ controlProps }">
          <select v-bind="controlProps" aria-label="已有全局 API" v-model="transferTarget" :disabled="pending || dirty">
            <option value="">请选择</option>
            <option v-for="c in catalog?.connections" :key="c.id" :value="c.id" :disabled="!c.enabled">{{ c.name }}</option>
          </select>
        </ArchiveFormField>
        <ArchiveAction :disabled="pending || dirty || !transferTarget" data-testid="preview-transfer-global" @click="previewTransfer">预览转用</ArchiveAction>
      </div>
      <section v-if="transferPreview" class="model-review" data-testid="transfer-global-preview">
        <h4>确认接口迁移</h4>
        <p v-for="c in transferPreview.changes" :key="c.slot">{{ c.slot }}：{{ c.before }} → {{ c.after }}（{{ c.model }}）</p>
        <div class="model-actions">
          <ArchiveAction variant="primary" :disabled="pending || dirty" data-testid="confirm-transfer-global" @click="confirmTransfer">确认保存</ArchiveAction>
          <ArchiveAction :disabled="pending" @click="transferPreview = null">取消</ArchiveAction>
        </div>
      </section>
      <details v-if="page === 'connection'" class="model-private">
        <summary>提取旧私有接口到全局库</summary>
        <div v-for="c in privateConnections" :key="c.id" class="model-actions">
          <label class="model-check">
            <input v-model="reuseIds" type="checkbox" :value="c.originalId" :disabled="pending" />
            <span>{{ c.name }} ({{ c.baseUrl }})</span>
          </label>
          <ArchiveAction :disabled="pending" @click="editPrivate(c)">编辑旧接口</ArchiveAction>
        </div>
        <ArchiveAction :disabled="pending || !reuseIds.length" data-testid="preview-global-reuse" @click="previewReuse">预览加入全局库</ArchiveAction>
        <fieldset v-if="privateForm" :disabled="pending" class="model-edit-form">
          <legend>编辑本书旧私有接口</legend>
          <ArchiveFormField label="私有接口名称" v-slot="{ controlProps }"><input v-bind="controlProps" v-model="privateForm.name" maxlength="80" /></ArchiveFormField>
          <ArchiveAction :disabled="privateForm.name === privateForm.originalName" @click="savePrivate(false)">保存名称</ArchiveAction>
          <ArchiveFormField label="私有 API Key" v-slot="{ controlProps }"><input v-bind="controlProps" v-model="privateForm.apiKey" type="password" autocomplete="new-password" maxlength="4096" :disabled="privateForm.clearApiKey" /></ArchiveFormField>
          <label class="model-check"><input v-model="privateForm.clearApiKey" type="checkbox" :disabled="Boolean(privateForm.apiKey)" />清除本书私有密钥</label>
          <div class="model-actions">
            <ArchiveAction :disabled="!privateForm.apiKey && !privateForm.clearApiKey" @click="savePrivate(true)">保存密钥变更</ArchiveAction>
            <ArchiveAction @click="privateForm.apiKey = ''; privateForm = null">取消</ArchiveAction>
          </div>
        </fieldset>
      </details>
      <section v-if="reusePreview" class="model-review" data-testid="global-reuse-preview">
        <h4>确认提取至全局接口库？</h4>
        <p v-for="c in reusePreview.connections" :key="c.sourceConnectionId">{{ c.name }} · {{ c.baseUrl }}</p>
        <div class="model-actions">
          <ArchiveAction variant="primary" :disabled="pending" @click="confirmReuse">确认加入全局库</ArchiveAction>
          <ArchiveAction :disabled="pending" @click="reusePreview = null; api.cancelPreviews()">取消</ArchiveAction>
        </div>
      </section>
    </details>

    <div v-if="dirty && !pending && !probeBusy" class="draft-actions">
      <span role="status">当前页有尚未保存的修改</span>
      <ArchiveAction compact @click="cancelEdit(); privateForm = null; load()">放弃未保存修改</ArchiveAction>
    </div>
  </div>
</template>

<style scoped>
.global-model-settings {
  display: grid;
  gap: 0.875rem;
  container-type: inline-size;
  font: 400 var(--form-text, 0.8125rem) / 1.5 var(--sans);
  color: var(--color-ink);
  min-width: 0;
}
.model-section-header {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  justify-content: space-between;
  align-items: center;
  padding-bottom: 0.625rem;
  border-bottom: 1px solid var(--color-line);
}
.model-section-title {
  display: grid;
  gap: 0.1875rem;
  min-width: 0;
}
h3,
h4,
p {
  margin: 0;
}
h3 {
  font: 600 var(--form-heading, 0.875rem) / 1.4 var(--sans);
  color: var(--color-ink);
}
h4 {
  font: 600 var(--form-text, 0.8125rem) / 1.4 var(--sans);
  color: var(--color-ink);
}
p {
  font: 400 var(--form-help, 0.75rem) / 1.5 var(--sans);
  color: var(--color-muted);
}
.model-notice {
  display: grid;
  gap: 0.375rem;
  border: 1px solid var(--color-line);
  border-left: 3px solid var(--color-jade);
  border-radius: var(--radius-panel);
  padding: 0.5rem 0.75rem;
  background: var(--color-surface);
  font: 400 var(--form-help, 0.75rem) / 1.5 var(--sans);
}
.model-notice.error,
.error {
  border-left-color: var(--color-danger);
  color: var(--color-danger);
}

/* Magpie Two-Column Providers Pool Shell */
.magpie-provider-shell {
  display: grid;
  grid-template-columns: minmax(12.5rem, 14.25rem) minmax(0, 1fr);
  border: 1px solid var(--color-line);
  border-radius: var(--radius-panel);
  background: var(--color-surface);
  overflow: hidden;
  min-width: 0;
}
.provider-rail {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
  padding: 0.625rem;
  border-right: 1px solid var(--color-line);
  background: var(--surface-raised);
  min-width: 0;
}
.provider-rail-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 0.25rem 0.375rem;
  border-bottom: 1px solid var(--color-line);
  font: 600 var(--form-help, 0.75rem) / 1.35 var(--sans);
  color: var(--color-muted);
}
.provider-count-pill {
  font-style: normal;
  padding: 0.0625rem 0.4375rem;
  border-radius: 999px;
  border: 1px solid var(--color-line);
  background: var(--color-surface);
  color: var(--color-ink);
  font: 600 var(--form-help, 0.75rem) / 1.3 var(--sans);
}
.provider-rail-list {
  display: grid;
  gap: 0.25rem;
}
.provider-item {
  width: 100%;
  display: grid;
  grid-template-columns: 1.75rem minmax(0, 1fr) 0.5rem;
  align-items: center;
  gap: 0.5rem;
  min-height: var(--form-control-height, 2rem);
  padding: 0.375rem 0.5rem;
  border: 1px solid transparent;
  border-radius: var(--radius-panel);
  background: transparent;
  color: var(--color-ink);
  text-align: left;
  cursor: pointer;
  transition: background-color 120ms ease, border-color 120ms ease;
}
.provider-item:hover:not(:disabled):not(.selected) {
  background: var(--color-surface);
  border-color: var(--color-line);
}
.provider-item.selected {
  background: var(--jade-wash);
  border-color: color-mix(in srgb, var(--color-jade) 42%, var(--color-line));
}
.provider-item.is-retired {
  opacity: 0.72;
}
.provider-mark {
  display: grid;
  place-items: center;
  inline-size: 1.75rem;
  block-size: 1.75rem;
  border-radius: 0.25rem;
  border: 1px solid color-mix(in srgb, var(--color-jade) 30%, var(--color-line));
  background: var(--jade-wash);
  color: var(--color-jade);
  font: 700 var(--form-help, 0.75rem) / 1 var(--sans);
  letter-spacing: -0.02em;
}
.provider-mark.large {
  inline-size: 2.125rem;
  block-size: 2.125rem;
  border-radius: var(--radius-panel);
}
.provider-mark.muted {
  border-color: var(--color-line);
  background: var(--color-surface);
  color: var(--color-muted);
}
.provider-item-copy {
  display: grid;
  gap: 0.0625rem;
  min-width: 0;
}
.provider-item-copy b {
  font: 600 var(--form-text, 0.8125rem) / 1.3 var(--sans);
  color: var(--color-ink);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.provider-item-copy small {
  font: 400 var(--form-help, 0.75rem) / 1.3 var(--sans);
  color: var(--color-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.provider-dot {
  inline-size: 0.4375rem;
  block-size: 0.4375rem;
  border-radius: 999px;
  background: var(--color-muted);
}
.provider-dot[data-status='ready'] {
  background: var(--color-jade);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--color-jade) 22%, transparent);
}
.provider-dot[data-status='missing'] {
  background: transparent;
  border: 1.5px solid var(--color-muted);
}
.provider-retired {
  margin-top: 0.25rem;
  padding-top: 0.375rem;
  border-top: 1px solid var(--color-line);
}
.provider-retired > summary {
  font: 500 var(--form-help, 0.75rem) / 1.4 var(--sans);
  color: var(--color-muted);
  padding: 0.125rem 0.25rem;
}

/* Right Detail Surface */
.provider-inspector {
  padding: 0.875rem 1rem;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  min-width: 0;
  background: var(--color-surface);
}
.inspector-card,
.provider-form fieldset {
  margin: 0;
  padding: 0;
  border: 0;
  display: grid;
  gap: 0.75rem;
  min-width: 0;
}
.form-legend {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}
.connection-form-heading {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.5rem;
  padding-bottom: 0.5rem;
  border-bottom: 1px solid var(--color-line);
  background: transparent;
}
.connection-form-heading > div {
  display: grid;
  gap: 0.1875rem;
}

/* Magpie Built-in Vendor Presets */
.preset-section {
  display: grid;
  gap: 0.375rem;
}
.preset-caption {
  font: 500 var(--form-help, 0.75rem) / 1.35 var(--sans);
  color: var(--color-muted);
}
.preset-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 0.375rem;
}
.preset-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.3125rem;
  min-height: 1.75rem;
  padding: 0.125rem 0.5rem 0.125rem 0.3125rem;
  border: 1px solid var(--color-line);
  border-radius: var(--radius-panel);
  background: var(--surface-raised);
  color: var(--color-ink);
  font: 500 var(--form-help, 0.75rem) / 1.25 var(--sans);
  cursor: pointer;
  transition: border-color 120ms ease, background-color 120ms ease;
}
.preset-chip:hover {
  border-color: var(--color-jade);
}
.preset-chip.active {
  border-color: var(--color-jade);
  background: var(--jade-wash);
  color: var(--color-ink);
}
.preset-chip > i {
  font-style: normal;
  display: inline-grid;
  place-items: center;
  min-width: 1.25rem;
  height: 1.1875rem;
  padding: 0 0.2rem;
  border-radius: 0.1875rem;
  background: var(--color-surface);
  border: 1px solid var(--color-line);
  color: var(--color-jade);
  font: 700 var(--form-help, 0.75rem) / 1 var(--sans);
}

.inspector-header {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.625rem;
  padding-bottom: 0.625rem;
  border-bottom: 1px solid var(--color-line);
}
.inspector-identity {
  display: flex;
  align-items: flex-start;
  gap: 0.625rem;
  min-width: 0;
}
.inspector-title-block {
  display: grid;
  gap: 0.1875rem;
  min-width: 0;
}
.inspector-title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.375rem;
}
.inspector-pill {
  display: inline-flex;
  align-items: center;
  padding: 0.08rem 0.5rem;
  border-radius: 999px;
  border: 1px solid var(--color-line);
  background: var(--surface-raised);
  color: var(--color-muted);
  font: 500 var(--form-help, 0.75rem) / 1.35 var(--sans);
}
.inspector-pill[data-status='ready'] {
  border-color: color-mix(in srgb, var(--color-jade) 38%, var(--color-line));
  background: var(--jade-wash);
  color: var(--color-jade);
}
.inspector-pill.subtle {
  color: var(--color-muted);
}

.endpoint-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
  padding: 0.375rem 0.5rem;
  border: 1px solid var(--color-line);
  border-radius: var(--radius-panel);
  background: var(--surface-raised);
}
.endpoint-tag {
  padding: 0.1rem 0.375rem;
  border-radius: 0.1875rem;
  border: 1px solid var(--color-line);
  background: var(--color-surface);
  color: var(--color-muted);
  font: 600 var(--form-help, 0.75rem) / 1.2 var(--mono, monospace);
}
.model-endpoint {
  flex: 1 1 12rem;
  min-width: 0;
  color: var(--color-ink);
  font: 400 var(--form-help, 0.75rem) / 1.45 var(--mono, monospace);
  overflow-wrap: anywhere;
}
.inspector-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}
.inspector-hint {
  font: 400 var(--form-help, 0.75rem) / 1.45 var(--sans);
  color: var(--color-muted);
}

.model-review,
.connection-empty {
  margin: 0;
  padding: 0.875rem 1rem;
  border: 1px solid var(--color-line);
  border-radius: var(--radius-panel);
  background: var(--surface-raised);
  display: grid;
  gap: 0.625rem;
  min-width: 0;
}
.connection-empty {
  border-style: dashed;
  justify-items: start;
}

.model-fields {
  display: grid;
  gap: 0.625rem;
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
.model-fields > :nth-child(n + 3) {
  grid-column: 1 / -1;
}
.mono-input {
  font-family: var(--mono, monospace) !important;
}
.form-footer-actions {
  padding-top: 0.375rem;
  border-top: 1px solid var(--color-line);
}
.model-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  align-items: center;
}
.model-check {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  font: 400 var(--form-help, 0.75rem) / 1.4 var(--sans);
}
.model-check input {
  width: auto;
}
input,
select {
  width: 100%;
  min-width: 0;
  min-height: var(--form-control-height, 2rem);
}
input:not([type='checkbox']),
select {
  background: var(--color-surface);
  color: var(--color-ink);
  border: 1px solid var(--color-line);
  border-radius: var(--radius-panel);
  padding: 0 0.625rem;
  font: 400 var(--form-text, 0.8125rem) / 1.4 var(--sans);
}
input[type='checkbox'] {
  min-height: 1rem;
  accent-color: var(--color-jade);
}
.model-defaults,
.model-private {
  border: 1px solid var(--color-line);
  border-radius: var(--radius-panel);
  padding: 0.625rem 0.875rem;
  background: var(--color-surface);
}
details > :not(summary) {
  margin-top: 0.625rem;
}
summary {
  cursor: pointer;
  font: 600 var(--form-text, 0.8125rem) / 1.45 var(--sans);
}
.defaults-summary-main {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}
.defaults-summary-sub {
  font: 400 var(--form-help, 0.75rem) / 1.4 var(--sans);
  color: var(--color-muted);
}
table {
  width: 100%;
  border-collapse: collapse;
  table-layout: fixed;
  font: 400 var(--form-help, 0.75rem) / 1.45 var(--sans);
}
th,
td {
  text-align: left;
  padding: 0.375rem 0.5rem;
  border-bottom: 1px solid var(--color-line);
  overflow-wrap: anywhere;
}
.book-model-actions,
.draft-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.625rem;
  align-items: center;
  justify-content: space-between;
  padding: 0.625rem 0.875rem;
  border: 1px solid var(--color-line);
  border-left: 3px solid var(--color-jade);
  border-radius: var(--radius-panel);
  background: var(--color-surface);
}
.save-state,
.empty-copy {
  color: var(--color-muted);
  font: 400 var(--form-help, 0.75rem) / 1.5 var(--sans);
}
@container (max-width: 560px) {
  .magpie-provider-shell,
  .model-fields {
    grid-template-columns: minmax(0, 1fr);
  }
  .provider-rail {
    border-right: 0;
    border-bottom: 1px solid var(--color-line);
  }
}
</style>
