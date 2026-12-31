import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import type {
  LocalModelFeedConfigInput,
  LocalModelFeedState,
  LocalModelHubSort,
  LocalModelsApi,
  LocalModelView
} from '../../../../contracts/models/local-model-contracts'

export function useLocalModels(api: LocalModelsApi) {
  const models = ref<LocalModelView[]>([]), loading = ref(false), starting = ref(''), error = ref('')
  const actionError = ref(''), stopping = ref(false)
  const feed = ref<LocalModelFeedState>({
    feedUrl: '',
    autoUpdate: true,
    mirror: 'hf-mirror',
    customMirrorOrigin: '',
    lastSyncedAt: null,
    lastError: null,
    remoteModelCount: 0,
    totalModelCount: 0,
    source: 'builtin'
  })
  const feedBusy = ref(false), feedNotice = ref('')
  const hubSort = ref<LocalModelHubSort>('trending')
  // Retain only a stop handle across read failures, never stale readiness/progress.
  const activeOperation = ref<Pick<LocalModelView, 'id' | 'name' | 'operation'> & { operationId: string }>()
  const checking = computed(() => starting.value || activeOperation.value?.id || '')
  type Inspection = { id: string; operationId?: string; cancelledId?: string; settled: boolean }
  let disposed = false, epoch = 0, operationRevision = 0, timer: ReturnType<typeof setTimeout> | undefined, ownedInspection: Inspection | undefined
  let pendingStop: { id: string; operationId: string } | undefined

  function updateActiveOperation(model?: LocalModelView) {
    const next = model?.operationId ? { id: model.id, name: model.name, operation: model.operation, operationId: model.operationId } : undefined
    if (activeOperation.value?.id !== next?.id || activeOperation.value?.operationId !== next?.operationId) operationRevision++
    activeOperation.value = next
    if (pendingStop && (pendingStop.id !== next?.id || pendingStop.operationId !== next?.operationId)) {
      pendingStop = undefined; stopping.value = false
    }
  }
  function actionMessage(cause: unknown, fallback: string) {
    return cause && typeof cause === 'object' && 'code' in cause && typeof cause.code === 'string'
      && 'message' in cause && typeof cause.message === 'string' && cause.message.trim() && cause.message.length <= 500 ? cause.message : fallback
  }
  function cancelInspection(inspection: Inspection) {
    if (inspection.settled || !inspection.operationId || inspection.cancelledId === inspection.operationId) return
    inspection.cancelledId = inspection.operationId
    void api.cancel(inspection.id, inspection.operationId).catch(() => {})
  }
  function observeInspection(rows: LocalModelView[], inspection?: Inspection) {
    if (!inspection || inspection.settled) return
    const row = rows.find(m => m.id === inspection.id && m.operation === 'inspect' && m.operationId)
    if (row && (!inspection.operationId || inspection.operationId === row.operationId)) inspection.operationId = row.operationId
    if (disposed) cancelInspection(inspection)
  }
  async function loadFeedState() {
    if (disposed || typeof api.feedState !== 'function') return
    try {
      const next = await api.feedState()
      if (!disposed) feed.value = next
    } catch {
      // Optional in minimal mock environments
    }
  }
  async function updateFeedConfig(input: LocalModelFeedConfigInput) {
    if (disposed || feedBusy.value || typeof api.updateFeedConfig !== 'function') return
    feedBusy.value = true; actionError.value = ''; feedNotice.value = ''
    try {
      const next = await api.updateFeedConfig(input)
      if (!disposed) {
        feed.value = next
        feedNotice.value = next.mirror === 'hf-mirror'
          ? '已切换至 HF-Mirror 国内镜像通道，下载链接将自动加速重写。'
          : next.mirror === 'custom'
            ? '已保存自定义镜像与清单源配置。'
            : '已保存模型源配置。'
      }
      await refresh()
    } catch (cause) {
      if (!disposed) actionError.value = actionMessage(cause, '未能保存模型源设置，请核对 HTTPS 地址格式。')
    } finally {
      if (!disposed) feedBusy.value = false
    }
  }
  async function syncRemoteFeed() {
    if (disposed || feedBusy.value || typeof api.refreshFeed !== 'function') return
    feedBusy.value = true; actionError.value = ''; feedNotice.value = ''
    try {
      const result = await api.refreshFeed()
      if (!disposed) {
        feed.value = result.feed
        models.value = result.models
        feedNotice.value = result.feed.feedUrl
          ? `已从自定义清单源同步 ${result.feed.remoteModelCount} 款模型（共 ${result.feed.totalModelCount} 款）。`
          : `已从在线模型网站实时同步 ${result.feed.remoteModelCount} 款 GGUF 模型（共 ${result.models.length} 款可选）。`
      }
    } catch (cause) {
      if (!disposed) actionError.value = actionMessage(cause, '在线同步模型网站失败，已继续展示本机缓存模型。')
      await loadFeedState()
    } finally {
      if (!disposed) feedBusy.value = false
    }
  }
  async function searchLiveHub(query = '', sort: LocalModelHubSort = hubSort.value) {
    if (disposed || typeof api.searchHub !== 'function') return
    hubSort.value = sort
    feedBusy.value = true; actionError.value = ''
    try {
      const result = await api.searchHub({ query: query.trim(), sort, limit: 16 })
      if (!disposed) {
        feed.value = result.feed
        models.value = result.models
        if (query.trim()) {
          feedNotice.value = `已从模型网站检索“${query.trim()}”，当前目录共 ${result.models.length} 款 GGUF 模型。`
        }
      }
    } catch (cause) {
      if (!disposed) actionError.value = actionMessage(cause, '在线检索模型网站未完成，已展示本机已缓存目录。')
    } finally {
      if (!disposed) feedBusy.value = false
    }
  }
  async function refresh() {
    if (disposed) return
    const current = ++epoch, inspection = ownedInspection
    try {
      const rows = await api.list()
      observeInspection(rows, inspection)
      if (!disposed && current === epoch) {
        models.value = rows; error.value = ''
        updateActiveOperation(rows.find(m => m.operationId))
      }
      return rows
    }
    catch { if (!disposed && current === epoch) { models.value = []; error.value = '模型超市暂时无法读取，请重试。' } }
  }
  async function inspect(id: string) {
    if (disposed || checking.value) return
    starting.value = id; actionError.value = ''
    const inspection: Inspection = { id, settled: false }
    ownedInspection = inspection
    try {
      const pending = api.inspect(id)
      void refresh()
      await pending
    } catch (cause) { if (!disposed) actionError.value = actionMessage(cause, '模型检测未完成，请重试。') }
    finally {
      inspection.settled = true
      if (ownedInspection === inspection) ownedInspection = undefined
      if (!disposed) starting.value = ''
    }
    await refresh()
  }
  async function install(id: string) {
    if (disposed || checking.value) return
    starting.value = id; actionError.value = ''
    const revision = operationRevision
    try {
      const acknowledged = await api.install(id)
      if (!disposed && revision === operationRevision && acknowledged.id === id && acknowledged.operation === 'install' && acknowledged.operationId) updateActiveOperation(acknowledged)
    }
    catch (cause) { if (!disposed) actionError.value = actionMessage(cause, '未能启动安装，请重新读取后重试。'); return }
    finally { if (!disposed) starting.value = '' }
    await refresh()
  }
  async function cancel() {
    if (disposed || stopping.value) return
    const operation = activeOperation.value
    if (!operation || operation.id !== checking.value) return
    pendingStop = operation
    stopping.value = true; actionError.value = ''
    try {
      const accepted = await api.cancel(operation.id, operation.operationId)
      if (!disposed && !accepted && activeOperation.value?.id === operation.id && activeOperation.value.operationId === operation.operationId) updateActiveOperation()
    }
    catch (cause) { if (!disposed && pendingStop === operation) actionError.value = actionMessage(cause, '未能停止模型准备，请重试。') }
    finally {
      if (!disposed) {
        await refresh()
        if (!disposed && pendingStop === operation) { pendingStop = undefined; stopping.value = false }
      }
    }
  }
  function poll() {
    timer = setTimeout(async () => { await refresh(); if (!disposed) poll() }, 1000)
  }
  onMounted(async () => {
    loading.value = true
    await Promise.all([refresh(), loadFeedState()])
    if (!disposed) {
      loading.value = false
      poll()
      if (typeof api.searchHub === 'function' && feed.value.autoUpdate && !feed.value.feedUrl && feed.value.remoteModelCount === 0) {
        void searchLiveHub('', hubSort.value)
      }
    }
  })
  onBeforeUnmount(() => {
    disposed = true; epoch++; clearTimeout(timer)
    const inspection = ownedInspection
    if (!inspection) return
    if (inspection.operationId) cancelInspection(inspection)
    else void api.list().then(rows => observeInspection(rows, inspection)).catch(() => {})
  })
  return {
    models,
    loading,
    checking,
    stopping,
    activeOperation,
    error,
    actionError,
    feed,
    feedBusy,
    feedNotice,
    hubSort,
    refresh,
    inspect,
    install,
    cancel,
    updateFeedConfig,
    syncRemoteFeed,
    searchLiveHub,
    dismissActionError: () => { actionError.value = ''; feedNotice.value = '' }
  }
}
