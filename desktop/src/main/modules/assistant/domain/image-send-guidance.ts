import { AppError, isAppError } from '../../../../contracts/core/app-error'
import type { AssistantImageInput } from '../../../../contracts/assistant/assistant-conversation-contracts'

/**
 * 带图消息失败时补一句指引。
 *
 * 作者附了图却只看到「接口不可用」，很难判断是模型不支持图片、还是图片本身有问题。
 * 这里只补在模型/接口层面的失败上，取消、冲突和存储错误保持原样。
 */
export function withImageGuidance(error: unknown, image?: AssistantImageInput): unknown {
  if (!image || !isAppError(error)) return error
  if (error.code !== 'FEATURE_UNAVAILABLE' && error.code !== 'AI_RESPONSE_INVALID') return error
  if (error.message.includes('图片')) return error
  return new AppError(error.code, `${error.message}本次消息带了图片；如果当前模型不支持图片输入，请换用支持图片的模型，或移除图片后重发。`, { recoverable: error.recoverable, cause: error })
}
