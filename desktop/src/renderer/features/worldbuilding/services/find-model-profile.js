import { LOCAL_CONNECTION_ID } from '../../../../contracts/models/local-model-contracts'

/** Resolve the book's selected model reference to the global ID used by inspiration.findCards. */
export function resolveFindModelProfile(settings) {
  const profile = settings?.routingMode === 'shared' ? settings.shared : settings?.tasks?.outline
  if (!profile?.model || !profile.connectionId) throw new Error('请先在模型设置中配置本书统一模型或谋篇模型。')
  if (profile.connectionId === LOCAL_CONNECTION_ID) return { ...profile }
  const reference = settings.references?.find(item => item.id === profile.connectionId)
  if (reference?.kind !== 'global' || !reference.globalConnectionId)
    throw new Error('请先在模型设置中为本书选择可用的全局接口和模型。')
  return { ...profile, connectionId: reference.globalConnectionId }
}
