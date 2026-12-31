import { net } from 'electron'
import { join } from 'node:path'
import { decodeNoArgs } from '../../../../contracts/ipc'
import {
  decodeDiscoverCatalogArgs,
  decodePreviewUrlInstallArgs,
  decodeSaveRegistryFeedsArgs
} from '../../../../contracts/writing-plugins/discover-contracts'
import { registerValidatedIpc, type IpcRegistrar } from '../../../platform/ipc/validated-ipc'
import { PluginRegistryFeedService } from '../application/plugin-registry-feed-service'
import type { BundledPluginService } from '../application/bundled-service'
import type { PluginMarketplaceService } from '../application/marketplace-service'
import type { WritingPluginManager } from '../application/plugin-manager'
import type { PluginManagement } from '../application/plugin-management'

export function registerPluginDiscoverAndFeeds(
  ipc: IpcRegistrar,
  userData: string,
  ports: {
    bundled: BundledPluginService
    market: PluginMarketplaceService
    manager: WritingPluginManager
    management: () => PluginManagement
  }
): PluginRegistryFeedService {
  const allowLoopback = Boolean(process.env.LANJIAN_USER_DATA_PATH && process.env.LANJIAN_ALLOW_LOOPBACK_FEEDS === '1')
  const service = new PluginRegistryFeedService(
    join(userData, 'writing-plugins'),
    ports.bundled,
    ports.market,
    ports.manager,
    ports.management,
    (url, init) => net.fetch(url, init),
    allowLoopback
  )

  registerValidatedIpc(ipc, 'writing-plugins:discover-catalog', decodeDiscoverCatalogArgs, withBook =>
    service.discoverCatalog(withBook)
  )
  registerValidatedIpc(ipc, 'writing-plugins:registry-feeds-get', decodeNoArgs, () => service.getRegistryFeeds())
  registerValidatedIpc(ipc, 'writing-plugins:registry-feeds-save', decodeSaveRegistryFeedsArgs, feeds =>
    service.saveRegistryFeeds(feeds)
  )
  registerValidatedIpc(ipc, 'writing-plugins:registry-feeds-refresh', decodeNoArgs, () =>
    service.refreshRegistryFeeds(true)
  )
  registerValidatedIpc(ipc, 'writing-plugins:preview-url-install', decodePreviewUrlInstallArgs, input =>
    service.previewUrlInstall(input)
  )

  return service
}
