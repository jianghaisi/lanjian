import { AppError } from '../core/app-error'
import { BOOK_MODEL_TASKS, decodeBookModelSettings } from './book-model-settings'
import { LOCAL_CONNECTION_ID } from './local-model-contracts'
import { connectionRecord, type GlobalConnectionsView } from './model-connections'
import { decodeGlobalConnectionsView } from './model-connections-contracts'
import type { ModelProfile } from './types'

const invalid = (): never => { throw new AppError('VALIDATION_ERROR', '模型选择或目录格式无效，请重新读取。', { recoverable: true }) }
const text = (value: unknown, max: number): string => typeof value === 'string' && value.length <= max && !!value.trim() && !/\u0000/.test(value) ? value : invalid()

/** A standalone profile still uses the authoritative book-settings validator. */
export function decodeModelProfile(value: unknown): ModelProfile {
  const profile = connectionRecord(value, ['connectionId', 'model', 'parameterPolicy', 'temperature', 'topP', 'maxTokens', 'thinkingLevel'])
  const connectionId = text(profile.connectionId, 80)
  return decodeBookModelSettings({
    version: 5,
    references: connectionId === LOCAL_CONNECTION_ID ? [] : [{ kind: 'global', id: connectionId, globalConnectionId: connectionId }],
    routingMode: 'shared', shared: profile,
    tasks: Object.fromEntries(BOOK_MODEL_TASKS.map(task => [task, profile]))
  }).shared
}

export type GlobalModelCatalogResult = { connections: GlobalConnectionsView; models: Record<string, string[]> }

/** Public catalog only; no credential or caller-supplied catalog entry survives. */
export function decodeGlobalModelCatalog(value: unknown): GlobalModelCatalogResult {
  const result = connectionRecord(value, ['connections', 'models'])
  const connections = decodeGlobalConnectionsView(result.connections)
  const models = connectionRecord(result.models, connections.connections.map(connection => connection.id))
  return { connections, models: Object.fromEntries(Object.entries(models).map(([id, values]) => {
    if (!Array.isArray(values) || values.length > 2000) return invalid()
    return [id, values.map(value => text(value, 500))]
  })) }
}
