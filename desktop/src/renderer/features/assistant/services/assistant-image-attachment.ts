import { ASSISTANT_IMAGE_BASE64_LIMIT, type AssistantImageInput } from '../../../../contracts/assistant/assistant-conversation-contracts'

/**
 * 把已压缩的背景图再压成「随消息发送」的副本。
 *
 * 为什么要单独压一次：背景图按 1920px / 质量 .82 存进 localStorage，一张照片常有
 * 几百 KB；请求体上限是 ASSISTANT_IMAGE_BASE64_LIMIT，run 记录也只有 1MB，
 * 直接复用会撑爆。这里从 1024px 起逐级退让，够用就停。
 */
const STEPS = [{ edge: 1024, quality: .72 }, { edge: 768, quality: .62 }, { edge: 512, quality: .55 }] as const

function decodeBase64(dataUrl: string): Blob | null {
  const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl)
  if (!match) return null
  try {
    const binary = atob(match[2])
    const bytes = new Uint8Array(binary.length)
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
    return new Blob([bytes], { type: match[1] })
  } catch { return null }
}

function attachmentName(name: string): string {
  const cleaned = name.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 200)
  return cleaned || '图片'
}

/**
 * 返回 null 表示这张图压不到可发送的大小。
 * 调用方应保留「设为背景」这条路，只跳过「随消息发送」，不要整体报错。
 */
export async function assistantImageAttachment(dataUrl: string, name: string): Promise<AssistantImageInput | null> {
  const blob = decodeBase64(dataUrl)
  if (!blob) return null
  let bitmap: ImageBitmap
  try { bitmap = await createImageBitmap(blob) } catch { return null }
  try {
    for (const step of STEPS) {
      const longest = Math.max(bitmap.width, bitmap.height)
      const ratio = longest > step.edge ? step.edge / longest : 1
      const width = Math.max(1, Math.round(bitmap.width * ratio))
      const height = Math.max(1, Math.round(bitmap.height * ratio))
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const context = canvas.getContext('2d')
      if (!context) return null
      context.drawImage(bitmap, 0, 0, width, height)
      const encoded = /^data:image\/webp;base64,(.+)$/.exec(canvas.toDataURL('image/webp', step.quality))?.[1]
      if (encoded && encoded.length <= ASSISTANT_IMAGE_BASE64_LIMIT) return { mimeType: 'image/webp', dataBase64: encoded, name: attachmentName(name) }
    }
    return null
  } finally { bitmap.close?.() }
}
