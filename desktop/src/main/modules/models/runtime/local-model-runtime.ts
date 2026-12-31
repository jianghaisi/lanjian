import { ipcMain, net, type BrowserWindow, type IpcMainInvokeEvent } from 'electron'
import { join } from 'node:path'
import { LocalModelScheduler } from '../application/local-model-scheduler'
import { LocalModelService } from '../application/local-model-service'
import { LocalModelCatalogFeedService } from '../application/local-model-catalog-feed-service'
import { ManagedModelAssets } from '../adapters/local-models/managed-model-assets'
import { ModelDownloader, artifactTransport } from '../adapters/local-models/model-download'
import { LocalInstallationStore } from '../adapters/local-models/installation-store'
import { LocalTextRuntime } from '../adapters/local-models/text-runtime'
import { localModelCatalog } from '../adapters/local-models/catalog'
import {
  decodeLocalModelFeedConfigInput,
  decodeLocalModelHubSearchInput,
  localModelId,
  localModelOperationId,
  localModelResultDecoders
} from '../../../../contracts/models/local-model-contracts'
import { toAppErrorDto } from '../../../../contracts/ipc'
import { AppError } from '../../../core/errors/app-error'

export function registerLocalModels(root: string, worker: string, userData: string) {
  const scheduler = new LocalModelScheduler()
  const runtime = new LocalTextRuntime(worker, scheduler)
  const localModelsDir = join(userData, 'local-models')
  let feedService: LocalModelCatalogFeedService | undefined

  const downloader = new ModelDownloader(
    join(localModelsDir, 'downloads'),
    artifactTransport(
      (url, options) => net.fetch(url, options),
      {
        rewriteUrl: url => (feedService ? feedService.rewriteArtifactUrl(url) : url),
        extraAllowedHosts: () => (feedService ? feedService.extraAllowedHosts() : new Set()),
        allowLoopbackHttp: () => Boolean(feedService?.allowLoopbackHttp())
      }
    )
  )

  const service = new LocalModelService(
    localModelCatalog,
    new ManagedModelAssets(localModelsDir, root, downloader),
    runtime,
    new LocalInstallationStore(join(localModelsDir, 'installations.json'))
  )

  const allowLoopback = Boolean(process.env.LANJIAN_USER_DATA_PATH && process.env.LANJIAN_ALLOW_LOOPBACK_FEEDS === '1')
  feedService = new LocalModelCatalogFeedService(
    localModelsDir,
    localModelCatalog,
    service,
    (url, init) => net.fetch(url, init),
    allowLoopback
  )
  void feedService.initialize().catch(() => {})

  const owners = new Set<number>()
  const authorize = (e: IpcMainInvokeEvent) => {
    if (!owners.has(e.sender.id) || !e.senderFrame || e.senderFrame !== e.sender.mainFrame || e.sender.isDestroyed()) {
      throw new AppError('FEATURE_UNAVAILABLE', '请在主窗口使用模型超市。', { recoverable: true })
    }
  }

  for (const channel of ['local-models:list', 'local-models:inspect', 'local-models:install', 'local-models:cancel'] as const) {
    ipcMain.handle(channel, async (event, ...args: unknown[]) => {
      try {
        authorize(event)
        if (args.length !== (channel === 'local-models:list' ? 0 : channel === 'local-models:cancel' ? 2 : 1)) {
          throw new AppError('VALIDATION_ERROR', '模型超市请求格式无效。', { recoverable: true })
        }
        let id = ''
        if (args.length) {
          try {
            id = localModelId(args[0])
          } catch {
            throw new AppError('VALIDATION_ERROR', '模型标识无效。', { recoverable: true })
          }
        }
        let operationId: string | undefined
        if (channel === 'local-models:cancel') {
          try {
            operationId = localModelOperationId(args[1])
          } catch {
            throw new AppError('VALIDATION_ERROR', '模型操作标识无效。', { recoverable: true })
          }
        }
        await feedService!.initialize()
        const value =
          channel === 'local-models:list'
            ? await service.list()
            : channel === 'local-models:inspect'
              ? await service.inspect(id, event.sender.id)
              : channel === 'local-models:install'
                ? await service.install(id, event.sender.id)
                : service.cancel(id, event.sender.id, operationId)
        authorize(event)
        localModelResultDecoders[channel](value)
        return { ok: true, value }
      } catch (error) {
        return {
          ok: false,
          error: toAppErrorDto(
            error instanceof AppError
              ? error
              : new AppError('FEATURE_UNAVAILABLE', '模型超市暂时不可用，请重试。', { recoverable: true })
          )
        }
      }
    })
  }

  ipcMain.handle('local-models:feed-state', async (event, ...args: unknown[]) => {
    try {
      authorize(event)
      if (args.length !== 0) throw new AppError('VALIDATION_ERROR', '请求参数无效。', { recoverable: true })
      const value = await feedService!.state()
      authorize(event)
      localModelResultDecoders['local-models:feed-state'](value)
      return { ok: true, value }
    } catch (error) {
      return {
        ok: false,
        error: toAppErrorDto(
          error instanceof AppError
            ? error
            : new AppError('FEATURE_UNAVAILABLE', '无法读取模型源配置。', { recoverable: true })
        )
      }
    }
  })

  ipcMain.handle('local-models:feed-config', async (event, ...args: unknown[]) => {
    try {
      authorize(event)
      if (args.length !== 1) throw new AppError('VALIDATION_ERROR', '模型源配置参数无效。', { recoverable: true })
      let configInput
      try {
        configInput = decodeLocalModelFeedConfigInput(args[0])
      } catch {
        throw new AppError('VALIDATION_ERROR', '请输入合法的 HTTPS 清单地址或镜像前缀。', { recoverable: true })
      }
      const value = await feedService!.updateConfig(configInput)
      authorize(event)
      localModelResultDecoders['local-models:feed-config'](value)
      return { ok: true, value }
    } catch (error) {
      return {
        ok: false,
        error: toAppErrorDto(
          error instanceof AppError
            ? error
            : new AppError('FEATURE_UNAVAILABLE', '保存模型源配置未完成。', { recoverable: true })
        )
      }
    }
  })

  ipcMain.handle('local-models:feed-refresh', async (event, ...args: unknown[]) => {
    try {
      authorize(event)
      if (args.length !== 0) throw new AppError('VALIDATION_ERROR', '请求参数无效。', { recoverable: true })
      const value = await feedService!.refreshFeed()
      authorize(event)
      localModelResultDecoders['local-models:feed-refresh'](value)
      return { ok: true, value }
    } catch (error) {
      return {
        ok: false,
        error: toAppErrorDto(
          error instanceof AppError
            ? error
            : new AppError('FEATURE_UNAVAILABLE', '在线刷新模型清单失败，已保留本地目录。', { recoverable: true })
        )
      }
    }
  })

  ipcMain.handle('local-models:hub-search', async (event, ...args: unknown[]) => {
    try {
      authorize(event)
      if (args.length > 1) throw new AppError('VALIDATION_ERROR', '模型网站搜索参数无效。', { recoverable: true })
      let searchInput
      try {
        searchInput = decodeLocalModelHubSearchInput(args[0])
      } catch {
        throw new AppError('VALIDATION_ERROR', '搜索关键词或排序方式无效。', { recoverable: true })
      }
      const value = await feedService!.searchHub(searchInput)
      authorize(event)
      localModelResultDecoders['local-models:hub-search'](value)
      return { ok: true, value }
    } catch (error) {
      return {
        ok: false,
        error: toAppErrorDto(
          error instanceof AppError
            ? error
            : new AppError('FEATURE_UNAVAILABLE', '无法搜索在线模型网站，已保留本机目录。', { recoverable: true })
        )
      }
    }
  })

  return {
    service,
    feed: feedService,
    scheduler,
    runtime,
    clear: () => {
      service.clear()
      scheduler.stop('writing')
    },
    attach(window: BrowserWindow) {
      const owner = window.webContents.id
      owners.add(owner)
      window.webContents.once('destroyed', () => {
        owners.delete(owner)
        service.clearOwner(owner)
        if (!owners.size) {
          service.clear()
          scheduler.stop('writing')
        }
      })
    }
  }
}
