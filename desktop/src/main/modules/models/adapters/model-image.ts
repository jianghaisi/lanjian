import type { AssistantImageInput } from '../../../../contracts/assistant/assistant-conversation-contracts'

/** OpenAI 兼容与 Responses 都收 data URL；Anthropic 与 Gemini 各自拆开 mime 和 base64。 */
export function imageDataUrl(image: AssistantImageInput): string {
  return `data:${image.mimeType};base64,${image.dataBase64}`
}

/**
 * 附图只贴在最后一条「纯文本 user 消息」上。
 * 工具结果在 Anthropic / Gemini 里同样表现为 user 角色，贴错位置会让模型把图片
 * 当成工具输出的一部分，所以这里按 content 仍是字符串来判断。
 */
export function lastPlainUserIndex(entries: ReadonlyArray<Record<string, unknown>>): number {
  for (let index = entries.length - 1; index >= 0; index -= 1) {
    if (entries[index].role === 'user' && typeof entries[index].content === 'string') return index
  }
  return -1
}
