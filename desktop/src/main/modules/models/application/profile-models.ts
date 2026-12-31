import { createHash } from 'node:crypto'
import { AppError } from '../../../core/errors/app-error'
import { decodeModelProfile, type GlobalModelCatalogResult } from '../../../../contracts/models/model-profile'
import { isLocalConnection } from '../../../../contracts/models/local-model-contracts'
import { compileGeneration } from '../../../../contracts/models/generation-parameters'
import type { AiTask, ModelProfile } from '../../../../contracts/models/types'
import type { ModelCatalogEntry } from '../../../../contracts/models/model-catalog-metadata'
import type { AiFunctionTool, AiToolMessage, AiToolStep, AssistantImageInput } from '../../../../contracts/assistant/assistant-conversation-contracts'
import type { ModelSettingsResolver, LocalTextProvider } from '../domain/model-provider'
import type { ModelConnectionsService } from './model-connections-service'
import type { NewBookModelDefaults } from './new-book-model-defaults'
import { AiClient, type PreparedAiCompletion } from './ai-client'
import { withModelExecution } from './model-execution-context'
import { compileRemoteConfig } from '../domain/generation-config'

export type ProfileModelCapability = {
  identity: string
  model: { model: string; connectionId: string; step(messages: AiToolMessage[], tools: AiFunctionTool[], signal: AbortSignal, onDelta?: (content: string) => void, image?: AssistantImageInput): Promise<AiToolStep> }
  completion(): Promise<PreparedAiCompletion>
  run<T>(operation: () => Promise<T>, signal?: AbortSignal): Promise<T>
}

/** Shared model authority for explicit profiles outside the current book. */
export function profileModelPorts(globals: ModelConnectionsService, defaults: NewBookModelDefaults, local: LocalTextProvider, catalog?: (id: string, revision: number) => ModelCatalogEntry[] | undefined) {
  return {
    async catalog(): Promise<GlobalModelCatalogResult> {
      const connections = await globals.list()
      const { template } = await defaults.get()
      const configured = template ? template.routingMode === 'shared' ? [template.shared] : Object.values(template.tasks) : []
      return { connections, models: Object.fromEntries(connections.connections.map(connection => [connection.id, [...new Set([
        ...(catalog?.(connection.id, connection.revision) ?? []).map(entry => entry.id),
        ...configured.filter(profile => template?.references.find(ref => ref.id === profile.connectionId)?.globalConnectionId === connection.id).map(profile => profile.model)
      ])]])) }
    },
    async capture(input: ModelProfile, task: AiTask = 'outline'): Promise<ProfileModelCapability> {
      const profile = decodeModelProfile(input)
      let resolved: Awaited<ReturnType<ModelSettingsResolver['resolve']>>
      let localLimits: ReturnType<LocalTextProvider['limits']> | undefined
      let revision = 0
      if (isLocalConnection(profile.connectionId)) {
        if (!await local.ready(profile.model)) throw new AppError('FEATURE_UNAVAILABLE', '所选本地模型尚未就绪。', { recoverable: true })
        localLimits = structuredClone(local.limits(profile.model))
        resolved = { kind: 'local', connectionId: profile.connectionId, connectionName: '本地推理', profile: structuredClone(profile) }
      } else {
        const view = await globals.list(), connection = view.connections.find(value => value.id === profile.connectionId)
        if (!connection || !connection.enabled) throw new AppError('FEATURE_UNAVAILABLE', '所选模型接口不可用，请重新选择。', { recoverable: true })
        revision = connection.revision
        const credential = await globals.prepareCredential(connection.id, revision)
        resolved = await credential.use(async apiKey => ({ kind: credential.protocol, connectionId: connection.id, connectionName: connection.name, baseUrl: credential.baseUrl, apiKey, profile: structuredClone(profile), catalogEntries: structuredClone(catalog?.(connection.id, revision)), requestGuard: { assertActive: () => {}, recheck: () => credential.assertCurrent() } }))
        compileRemoteConfig(resolved, task)
      }
      // Match the actual prepared operation: remote tools have their own compiler
      // rules, while the existing local tool adapter uses the text profile budget.
      const generation = resolved.kind === 'local'
        ? compileGeneration(profile, task, { protocol: 'local', model: profile.model, localLimits })
        : compileRemoteConfig(resolved, task, undefined, 'tools').generation
      const completionGeneration = resolved.kind === 'local'
        ? generation : compileRemoteConfig(resolved, task).generation
      const provider = localLimits ? capturedLocalProvider(local, profile.model, localLimits) : local
      const ai = new AiClient({ resolve: async () => resolved, resolveConnection: async () => resolved }, provider)
      const identity = createHash('sha256').update(JSON.stringify({ profile, revision, kind: resolved.kind, task, generation, completionGeneration, ...(localLimits ? { localLimits } : {}) })).digest('hex')
      const frozen = await ai.captureRun(['outline', 'chapterOutline', 'prose', 'review'])
      return { identity, model: await frozen.prepareToolConversation(task), completion: () => frozen.prepareCompletion(task), run: operation => Promise.resolve(withModelExecution(resolved, operation)) }
    }
  }
}

function capturedLocalProvider(local: LocalTextProvider, selected: string, limits: ReturnType<LocalTextProvider['limits']>): LocalTextProvider {
  return {
    listModels: () => local.listModels(), ready: model => local.ready(model),
    limits: model => {
      if (model !== selected) throw new AppError('CONFLICT', '型号不属于本次模型快照。', { recoverable: true })
      return structuredClone(limits)
    },
    complete: input => local.complete(input),
    toolStep: (model, profile, messages, tools, signal) => local.toolStep(model, profile, messages, tools, signal)
  }
}
