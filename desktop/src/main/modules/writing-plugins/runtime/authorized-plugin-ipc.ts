import { toAppErrorDto } from '../../../../contracts/ipc'
import type { IpcRegistrar } from '../../../platform/ipc/validated-ipc'

/** Keep plugin management behind the attached desktop model owner's authority. */
export function authorizedPluginIpc(registrar: IpcRegistrar, authorize: (event: unknown) => void): IpcRegistrar {
  return { handle: (channel, listener) => registrar.handle(channel, async (event, ...args) => {
    try {
      authorize(event)
      const result = await listener(event, ...args)
      authorize(event)
      return result
    } catch (error) { return { ok: false, error: toAppErrorDto(error) } }
  }) }
}
