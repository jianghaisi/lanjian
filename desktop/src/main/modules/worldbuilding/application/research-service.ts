import type { ResearchResult, ResearchSource } from '../../../../contracts/index'
import { SettingsStore } from '../../../platform/settings/settings-store'

type ArkAnnotation = { type?: string; title?: string; url?: string }
type ArkContent = { type?: string; text?: string; annotations?: ArkAnnotation[] }
type ArkOutput = { type?: string; action?: { query?: string }; content?: ArkContent[] }
export type ResearchPreview = { operationId: string; transport: 'stream' | 'staged'; phase: 'preparing' | 'searching' | 'generating' | 'parsing'; message: string; content: string }

export class ResearchService {
  private readonly previews = new Map<string, ResearchPreview>()
  preview(operationId: string): ResearchPreview | null { const preview = this.previews.get(operationId); return preview ? structuredClone(preview) : null }
  discardPreview(operationId: string): void { this.previews.delete(operationId) }
  constructor(private readonly settings: Pick<SettingsStore, 'researchSettings' | 'researchApiKey'>, private readonly fetcher: typeof fetch = fetch) {}

  async search(rawQuery: string, signal?: AbortSignal, operationId?: string): Promise<ResearchResult> {
    if (operationId) this.previews.set(operationId, { operationId, transport: 'staged', phase: 'preparing', message: '正在准备联网检索…', content: '' })
    try { return await this.searchResponse(rawQuery, signal, operationId) } finally { if (operationId) this.previews.delete(operationId) }
  }
  private async searchResponse(rawQuery: string, signal?: AbortSignal, operationId?: string): Promise<ResearchResult> {
    const query = rawQuery.trim()
    if (query.length < 2) throw new Error('请输入至少两个字的采风关键词')
    if (query.length > 20_000) throw new Error('采风关键词和续采风上下文不能超过 20,000 字')
    const config = await this.settings.researchSettings()
    signal?.throwIfAborted()
    const searching = operationId && this.previews.get(operationId)
    if (searching) { searching.phase = 'searching'; searching.message = '正在等待联网搜索接口返回…' }
    const response = await this.fetcher(`${config.baseUrl}/responses`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${await this.settings.researchApiKey()}`,
        Accept: 'text/event-stream, application/json',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: config.model,
        store: false,
        input: `请使用联网搜索围绕以下小说素材关键词进行采风：${query}\n要求：尽可能覆盖不同来源与观点，合并重复信息；区分可核实事实、流行梗、争议观点和可改编事件；不得虚构搜索结果；最后给出适合小说创作的素材摘要并保留来源链接。`,
        tools: [{ type: 'web_search' }],
        stream: true
      }),
      signal: AbortSignal.any([AbortSignal.timeout(90_000), ...(signal ? [signal] : [])])
    })
    if (!response.ok) {
      await response.body?.cancel()
      throw new Error(`联网搜索返回 ${response.status}，请核对采风接口配置后重试。`)
    }
    const payload = response.headers.get('content-type')?.includes('text/event-stream')
      ? await this.consumeStream(response, signal, operationId)
      : await response.json() as { model?: string; output?: ArkOutput[]; usage?: { tool_usage?: { web_search?: number } } }
    const preview = operationId && this.previews.get(operationId)
    if (preview) { preview.phase = 'parsing'; preview.message = '正在核对搜索结果和引用来源…' }
    const outputs = payload.output ?? []
    const contentParts: string[] = []
    const sourceMap = new Map<string, ResearchSource>()
    for (const output of outputs) {
      for (const item of output.content ?? []) {
        if (item.type === 'output_text' && item.text) contentParts.push(item.text)
        for (const annotation of item.annotations ?? []) {
          if (annotation.url && annotation.url.length <= 4096) {
            try {
              const url = new URL(annotation.url)
              if (['http:', 'https:'].includes(url.protocol) && !url.username && !url.password) {
                // Strip provider tracking data before crossing the strict IPC URL boundary.
                url.search = ''
                url.hash = ''
                const canonical = `${url.origin}${url.pathname.replace(/\/{2,}/g, '/').replace(/\/+$/, '') || '/'}`
                sourceMap.set(canonical, { title: (annotation.title || canonical).slice(0, 2000), url: canonical })
              }
            } catch { /* Invalid provider citation is not a source. */ }
          }
        }
      }
    }
    const searchedQueries = outputs.map((item) => item.action?.query).filter((item): item is string => Boolean(item))
    const content = contentParts.join('\n\n').trim()
    if (!content) throw new Error('联网搜索完成，但没有返回可用的文字结果')
    signal?.throwIfAborted()
    if (content.length > 100000) throw new Error('采风结果过长，请缩小关键词范围后重试。')
    return {
      query,
      content,
      sources: [...sourceMap.values()],
      searchedQueries,
      webSearchCalls: Number(payload.usage?.tool_usage?.web_search || outputs.filter((item) => item.type === 'web_search_call').length),
      model: payload.model || config.model
    }
  }
  private async consumeStream(response: Response, signal?: AbortSignal, operationId?: string): Promise<{ model?: string; output?: ArkOutput[]; usage?: { tool_usage?: { web_search?: number } } }> {
    if (!response.body) throw new Error('联网搜索未返回可读取的结果')
    const preview = operationId && this.previews.get(operationId)
    if (preview) { preview.transport = 'stream'; preview.phase = 'searching'; preview.message = '正在搜索公开来源…' }
    const reader = response.body.getReader(), decoder = new TextDecoder()
    let buffer = '', final: { model?: string; output?: ArkOutput[]; usage?: { tool_usage?: { web_search?: number } } } | undefined
    const processEvent = (block: string) => {
      const data = block.split('\n').filter(line => line.startsWith('data:')).map(line => line.slice(5).trimStart()).join('\n')
      if (!data || data === '[DONE]') return
      let event: { type?: string; delta?: string; response?: typeof final }
      try { event = JSON.parse(data) } catch { return }
      if (event.type === 'response.completed' && event.response) final = event.response
      if (event.type === 'response.output_text.delta' && typeof event.delta === 'string' && preview) {
        preview.phase = 'generating'; preview.message = '正在生成采风摘要…'
        preview.content = (preview.content + event.delta).slice(-100000)
      }
      if (event.type === 'response.web_search_call.in_progress' || event.type === 'response.web_search_call.searching') {
        if (preview) { preview.phase = 'searching'; preview.message = '正在搜索公开来源…' }
      }
      if (event.type === 'response.failed') throw new Error('联网搜索接口未能完成请求')
    }
    try {
      for (;;) {
        signal?.throwIfAborted()
        const { value, done } = await reader.read()
        buffer += decoder.decode(value, { stream: !done }).replace(/\r\n?/g, '\n')
        if (buffer.length > 2_000_000) throw new Error('采风流式结果过长')
        let boundary: number
        while ((boundary = buffer.indexOf('\n\n')) !== -1) { processEvent(buffer.slice(0, boundary)); buffer = buffer.slice(boundary + 2) }
        if (done) { if (buffer.trim()) processEvent(buffer); break }
      }
    } finally { await reader.cancel().catch(() => {}) }
    signal?.throwIfAborted()
    if (!final) throw new Error('联网搜索流未返回完整结果')
    return final
  }

  /** 读取联网接口的模型列表。作者新输入的地址/密钥优先；没有新密钥时不把已保存的密钥发往新地址。 */
  async listModels(draft?: { baseUrl?: string; apiKey?: string }): Promise<{ models: string[] }> {
    const config = await this.settings.researchSettings()
    const draftBaseUrl = draft?.baseUrl?.trim().replace(/\/$/, '')
    const draftApiKey = draft?.apiKey?.trim()
    const baseUrl = draftBaseUrl || config.baseUrl
    if (!/^https?:\/\//i.test(baseUrl)) throw new Error('联网接口地址必须以 http:// 或 https:// 开头')
    if (draftBaseUrl && draftBaseUrl !== config.baseUrl && !draftApiKey) {
      throw new Error('接口地址已经修改。为防止把已保存的密钥发送到新地址，请先输入该接口的密钥，或先保存接口后再读取模型。')
    }
    const apiKey = draftApiKey || (await this.settings.researchApiKey())
    const response = await this.fetcher(`${baseUrl}/models`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(30_000)
    })
    if (!response.ok) {
      await response.body?.cancel()
      throw new Error(`读取联网模型列表返回 ${response.status}，请核对接口地址与密钥后重试。`)
    }
    const payload = await response.json() as { data?: Array<{ id?: string }> }
    if (!Array.isArray(payload.data) || payload.data.length > 2_000) throw new Error('接口返回的联网模型列表无效。')
    const models = [...new Set(payload.data.map((item) => (typeof item?.id === 'string' ? item.id.trim() : '')).filter(Boolean))]
    return { models }
  }
}
