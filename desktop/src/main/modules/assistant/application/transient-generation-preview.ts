export type GenerationPreviewKind = 'text' | 'named-items' | 'structured'
export type GenerationPreviewTransport = 'stream' | 'staged'
export type GenerationPreviewPhase = 'preparing' | 'generating' | 'parsing'

export type GenerationPreview = {
  operationId: string
  workItemId: string
  kind: GenerationPreviewKind
  transport: GenerationPreviewTransport
  streamUnavailable: boolean
  phase: GenerationPreviewPhase
  message: string
  content: string
}

type MutablePreview = GenerationPreview

/**
 * Process-local read-only preview for an active generation. It deliberately has
 * no storage dependency: cancellation, window close, and process restart all
 * discard the incomplete output.
 */
export class TransientGenerationPreviewStore {
  private readonly active = new Map<string, MutablePreview>()

  begin(input: Omit<GenerationPreview, 'content'>): void {
    this.active.set(input.operationId, { ...input, content: '' })
  }

  update(operationId: string, patch: Partial<Pick<GenerationPreview, 'phase' | 'message' | 'transport' | 'streamUnavailable'>>): void {
    const preview = this.active.get(operationId)
    if (preview) Object.assign(preview, patch)
  }

  reset(operationId: string): void {
    const preview = this.active.get(operationId)
    if (preview) {
      preview.content = ''
      preview.transport = 'staged'
      preview.phase = 'parsing'
      preview.message = '正在修复并重新校验模型结果…'
    }
  }
  append(operationId: string, content: string): void {
    const preview = this.active.get(operationId)
    if (!preview || !content) return
    // The preview is intentionally bounded and never a durable draft.
    preview.content = `${preview.content}${content}`.slice(-200_000)
  }

  read(operationId: string, workItemId: string): GenerationPreview | null {
    const preview = this.active.get(operationId)
    if (!preview || preview.workItemId !== workItemId) return null
    return structuredClone(preview)
  }

  discard(operationId: string): void { this.active.delete(operationId) }
}
