import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { atomicJson, readSmallJson } from '../../models/adapters/local-models/install-files'
import { AppError } from '../../../core/errors/app-error'
import {
  DEFAULT_VOICE_SETTINGS,
  decodeVoiceSettings,
  type VoiceCommandContext,
  type VoiceCommandInput,
  type VoiceCommandResult,
  type VoiceCommandStepTrace,
  type VoiceSettings,
  type VoiceSynthesizeInput,
  type VoiceSynthesizeResult,
  type VoiceTranscribeInput,
  type VoiceTranscribeResult
} from '../../../../contracts/assistant/voice-contracts'
import type { AiFunctionTool, AiToolMessage } from '../../../../contracts/assistant/assistant-conversation-contracts'
import type { LanjianToolBus } from '../../mcp/application/lanjian-tool-bus'
import type { BookModelsService } from '../../models/application/book-models-service'
import type { ModelConnectionsService } from '../../models/application/model-connections-service'
import type { AiClient } from '../../models/application/ai-client'
import { WindowsNativeAsr } from '../adapters/windows-native-asr'

const VOICE_SETTINGS_FILE = 'voice-settings.json'
const MIC_ARM_LEASE_MS = 5 * 60_000

function parseChineseOrArabicNumber(raw: string): number | null {
  const trimmed = raw.trim()
  if (/^\d+$/.test(trimmed)) {
    const n = Number(trimmed)
    return n >= 1 ? n : null
  }
  const map: Record<string, number> = {
    零: 0,
    一: 1,
    二: 2,
    两: 2,
    三: 3,
    四: 4,
    五: 5,
    六: 6,
    七: 7,
    八: 8,
    九: 9
  }
  if (trimmed === '十') return 10
  if (trimmed.includes('十')) {
    const [tensPart, onesPart] = trimmed.split('十')
    const tens = tensPart ? (map[tensPart] ?? 1) : 1
    const ones = onesPart ? (map[onesPart] ?? 0) : 0
    const val = tens * 10 + ones
    return val >= 1 ? val : null
  }
  return map[trimmed] && map[trimmed]! >= 1 ? map[trimmed]! : null
}

type FastIntentPlan = {
  tool: string
  args: Record<string, unknown>
}

export function matchFastVoiceIntent(transcript: string, context: VoiceCommandContext): FastIntentPlan[] | null {
  const t = transcript.trim()
  const lower = t.toLowerCase()
  const inSplit = /分屏|分栏|并排|右侧对照|对照打开/.test(t)

  // 1. Navigation & Layout switches
  if (/^(返回|回到|打开|去)书架[。！!.]*$/.test(t)) {
    return [{ tool: 'workbench_control_ui', args: { action: 'layout-control', target: 'library' } }]
  }
  if (/插件市场|扩展市场/.test(t) && /打开|去|进入|查看/.test(t)) {
    return [{ tool: 'workbench_control_ui', args: { action: 'layout-control', target: 'plugins-market' } }]
  }
  if (/模型超市|模型商店|本地模型/.test(t) && /打开|去|进入|查看/.test(t)) {
    return [{ tool: 'workbench_control_ui', args: { action: 'layout-control', target: 'settings', section: 'local-models' } }]
  }
  if (/(mcp|语音设置|协议设置)/i.test(lower) && /打开|查看|配置|设置/.test(t)) {
    return [{ tool: 'workbench_control_ui', args: { action: 'layout-control', target: 'settings', section: 'mcp-voice' } }]
  }
  if (/^(打开|进入)设置[。！!.]*$/.test(t)) {
    return [{ tool: 'workbench_control_ui', args: { action: 'layout-control', target: 'settings' } }]
  }

  // 2. Theme switching
  if (/主题|模式|皮肤/.test(t)) {
    if (/墨夜/.test(t)) return [{ tool: 'workbench_control_ui', args: { action: 'set-theme', theme: 'moye' } }]
    if (/宣纸/.test(t)) return [{ tool: 'workbench_control_ui', args: { action: 'set-theme', theme: 'xuanzhi' } }]
    if (/深色|暗色|夜间|dark/i.test(lower)) return [{ tool: 'workbench_control_ui', args: { action: 'set-theme', theme: 'astryx-dark' } }]
    if (/浅色|亮色|白天|light/i.test(lower)) return [{ tool: 'workbench_control_ui', args: { action: 'set-theme', theme: 'astryx-light' } }]
  }

  // 3. Split & Panel controls
  if (/^(向右分屏|开启分屏|分屏对照|打开分屏)[。！!.]*$/.test(t)) {
    return [{ tool: 'workbench_control_ui', args: { action: 'layout-control', target: 'split-right', visible: true } }]
  }
  if (/^(关闭分屏|取消分屏|退出分屏)[。！!.]*$/.test(t)) {
    return [{ tool: 'workbench_control_ui', args: { action: 'layout-control', target: 'split-right', visible: false } }]
  }
  if (/(侧栏|侧边栏|资源管理器)/.test(t) && /(关闭|收起|隐藏|打开|展开|显示|切换)/.test(t)) {
    const visible = /关闭|收起|隐藏/.test(t) ? false : /打开|展开|显示/.test(t) ? true : undefined
    return [{ tool: 'workbench_control_ui', args: { action: 'layout-control', target: 'left-sidebar', ...(visible !== undefined ? { visible } : {}) } }]
  }
  if (/(底栏|底部面板|审校面板)/.test(t) && /(关闭|收起|隐藏|打开|展开|显示|切换)/.test(t)) {
    const visible = /关闭|收起|隐藏/.test(t) ? false : /打开|展开|显示/.test(t) ? true : undefined
    return [{ tool: 'workbench_control_ui', args: { action: 'layout-control', target: 'bottom-panel', ...(visible !== undefined ? { visible } : {}) } }]
  }
  if (/专注模式/.test(t)) {
    const visible = /退出|关闭/.test(t) ? false : /开启|进入|打开/.test(t) ? true : undefined
    return [{ tool: 'workbench_control_ui', args: { action: 'layout-control', target: 'focus-mode', ...(visible !== undefined ? { visible } : {}) } }]
  }

  // 4. Opening specific .md documents
  if (/打开|跳转|查看|切换到|分屏对照/.test(t) && !/改|写|补|生成|删除/.test(t)) {
    if (/总纲/.test(t)) return [{ tool: 'workbench_control_ui', args: { action: 'open-document', target: '总纲.md', inSplit } }]
    if (/作品定义/.test(t)) return [{ tool: 'workbench_control_ui', args: { action: 'open-document', target: 'profile', inSplit } }]
    if (/世界观/.test(t)) return [{ tool: 'workbench_control_ui', args: { action: 'open-document', target: '设定/世界观.md', inSplit } }]
    if (/人物设定|角色设定/.test(t)) return [{ tool: 'workbench_control_ui', args: { action: 'open-document', target: '设定/人物设定.md', inSplit } }]
    if (/境界|力量体系/.test(t)) return [{ tool: 'workbench_control_ui', args: { action: 'open-document', target: '设定/境界与力量.md', inSplit } }]
    if (/金手指|系统模板/.test(t)) return [{ tool: 'workbench_control_ui', args: { action: 'open-document', target: '设定/金手指与系统模板.md', inSplit } }]
    if (/灵感便签/.test(t)) return [{ tool: 'workbench_control_ui', args: { action: 'open-document', target: '素材/灵感便签.md', inSplit } }]
    if (/自备资料/.test(t)) return [{ tool: 'workbench_control_ui', args: { action: 'open-document', target: '素材/自备资料.md', inSplit } }]
    if (/联网采风/.test(t)) return [{ tool: 'workbench_control_ui', args: { action: 'open-document', target: '素材/联网采风.md', inSplit } }]
    if (/纪事|时间线|地图/.test(t)) return [{ tool: 'workbench_control_ui', args: { action: 'open-document', target: 'chronicle', inSplit } }]

    const volMatch = /第\s*([零一二两三四五六七八九十\d]+)\s*卷(?:卷纲)?/.exec(t)
    if (volMatch && !/章/.test(t)) {
      const volNo = parseChineseOrArabicNumber(volMatch[1]!)
      if (volNo) return [{ tool: 'workbench_control_ui', args: { action: 'open-document', target: `卷纲:${volNo}`, inSplit } }]
    }

    const chMatch = /第\s*([零一二两三四五六七八九十\d]+)\s*章\s*(章纲|正文)?/.exec(t)
    if (chMatch) {
      const chNo = parseChineseOrArabicNumber(chMatch[1]!)
      if (chNo) {
        const docType = chMatch[2] === '章纲' || (/章纲/.test(t) && !/正文/.test(t)) ? '章纲' : '正文'
        return [{ tool: 'workbench_control_ui', args: { action: 'open-document', target: `${docType}:${chNo}`, inSplit } }]
      }
    }
  }

  // 5. Creating volumes, chapters, or books
  const newBookMatch = /^(?:新建|创建)(?:一部)?(?:作品|小说|新书)[《「“"']?\s*([^》」”"'。！!]+)\s*[》」”"']?[。！!.]*$/.exec(t)
  if (newBookMatch && newBookMatch[1]!.trim()) {
    return [{ tool: 'library_create_book', args: { name: newBookMatch[1]!.trim() } }]
  }

  const newVolMatch = /^(?:新建|创建|添加)(?:一卷|新卷|篇卷)(?:[：:\s《「“"']*([^》」”"'。！!]+)[》」”"']?)?[。！!.]*$/.exec(t)
  if (newVolMatch) {
    const title = newVolMatch[1]?.trim() || '新篇卷'
    return [{ tool: 'planning_create_volume', args: { title } }]
  }

  const newChMatch = /^(?:新建|创建|添加)(?:一章|新章|新章节)(?:[：:\s《「“"']*([^》」”"'。！!]+)[》」”"']?)?[。！!.]*$/.exec(t)
  if (newChMatch) {
    const title = newChMatch[1]?.trim()
    return [{ tool: 'planning_create_chapter', args: title ? { title } : {} }]
  }

  // 6. On-demand prose check, backup, and local model feed refresh
  if (/(检查|审校|核对)(?:当前|本章)?正文/.test(t)) {
    return [
      {
        tool: 'review_check_chapter',
        args: { ...(context.chapterId ? { chapterId: context.chapterId } : {}), mode: 'fast-overview' }
      },
      {
        tool: 'workbench_control_ui',
        args: { action: 'layout-control', target: 'bottom-panel', visible: true }
      }
    ]
  }
  if (/^(立即备份|备份作品|创建备份)[。！!.]*$/.test(t)) {
    return [{ tool: 'library_backup_workspace', args: {} }]
  }
  if (/(更新|刷新).*本地模型/.test(t)) {
    return [{ tool: 'models_manage_local_feed', args: { action: 'refresh' } }]
  }
  if (/切换.*国内镜像|hf-mirror/i.test(lower)) {
    return [{ tool: 'models_manage_local_feed', args: { action: 'set-mirror', mirror: 'hf-mirror' } }]
  }

  return null
}

export class VoiceSpeechService {
  private settings: VoiceSettings = { ...DEFAULT_VOICE_SETTINGS }
  private loaded?: Promise<void>
  private micArmedUntil = 0
  private readonly windowsAsr = new WindowsNativeAsr()

  constructor(
    private readonly userDataDir: string,
    private readonly toolBus: LanjianToolBus,
    private readonly projectAi: BookModelsService,
    private readonly ai: AiClient,
    private readonly httpFetch: typeof fetch = fetch,
    private readonly globalConnections?: ModelConnectionsService
  ) {}

  setMicArmed(armed: boolean): boolean {
    if (armed) {
      this.micArmedUntil = Date.now() + MIC_ARM_LEASE_MS
      this.windowsAsr.warmUp()
      return true
    }
    this.micArmedUntil = 0
    return false
  }

  isMicArmed(): boolean {
    if (this.micArmedUntil <= 0) return false
    if (Date.now() > this.micArmedUntil) {
      this.micArmedUntil = 0
      return false
    }
    return true
  }

  attachWindow(window: { on(event: 'blur' | 'hide' | 'closed', listener: () => void): unknown }): void {
    const disarm = () => {
      this.micArmedUntil = 0
    }
    window.on('blur', disarm)
    window.on('hide', disarm)
    window.on('closed', () => {
      disarm()
      this.shutdown()
    })
  }

  shutdown(): void {
    this.micArmedUntil = 0
    this.windowsAsr.shutdown()
  }

  private async ensureLoaded(): Promise<void> {
    return (this.loaded ??= this.loadFromDisk())
  }

  private async loadFromDisk(): Promise<void> {
    await mkdir(this.userDataDir, { recursive: true })
    try {
      const raw = await readSmallJson(join(this.userDataDir, VOICE_SETTINGS_FILE))
      this.settings = decodeVoiceSettings(raw)
    } catch {
      this.settings = { ...DEFAULT_VOICE_SETTINGS }
    }
  }

  async getSettings(): Promise<VoiceSettings> {
    await this.ensureLoaded()
    return { ...this.settings }
  }

  async saveSettings(input: VoiceSettings): Promise<VoiceSettings> {
    await this.ensureLoaded()
    this.settings = decodeVoiceSettings(input)
    await atomicJson(this.userDataDir, VOICE_SETTINGS_FILE, this.settings)
    return { ...this.settings }
  }

  private async resolveOpenAiAudioEndpoint(): Promise<{ baseUrl: string; apiKey: string } | null> {
    try {
      const aiSettings = await this.projectAi.get()
      const preferredId =
        this.settings.connectionId ||
        (aiSettings.shared.connectionId !== 'local:llama-cpp' ? aiSettings.shared.connectionId : '') ||
        aiSettings.connections.find(c => c.kind !== 'local' && c.kind !== 'gemini-native' && c.apiKeyConfigured)?.id ||
        ''
      if (!preferredId) return null
      const resolved = await this.projectAi.resolveConnection(preferredId)
      if (resolved.kind === 'local' || resolved.kind === 'gemini-native' || !resolved.baseUrl || !resolved.apiKey) {
        return null
      }
      return {
        baseUrl: resolved.baseUrl.replace(/\/+$/, ''),
        apiKey: resolved.apiKey
      }
    } catch {
      return null
    }
  }

  private async resolveGlobalCloudCredential(
    protocolFilter?: 'openai-compatible' | 'gemini-native'
  ): Promise<{
    baseUrl: string
    protocol: 'openai-compatible' | 'gemini-native'
    use: <T>(send: (apiKey: string) => Promise<T>) => Promise<T>
  } | null> {
    if (this.globalConnections) {
      try {
        const view = await this.globalConnections.list()
        const active = view.connections.filter(
          c =>
            c.enabled &&
            c.credentialState === 'stored' &&
            (c.protocol === 'openai-compatible' || c.protocol === 'gemini-native') &&
            (!protocolFilter || c.protocol === protocolFilter)
        )
        const barePreferred = this.settings.connectionId.replace(/^global:/, '')
        const chosen = (barePreferred ? active.find(c => c.id === barePreferred) : undefined) ?? active[0]
        if (chosen) {
          const prepared = await this.globalConnections.prepareCredential(chosen.id, chosen.revision)
          if (prepared.protocol === 'openai-compatible' || prepared.protocol === 'gemini-native') {
            return {
              baseUrl: prepared.baseUrl.replace(/\/+$/, ''),
              protocol: prepared.protocol,
              use: prepared.use
            }
          }
        }
      } catch {
        // Fallback to book projectAi if available
      }
    }

    if (protocolFilter === 'gemini-native') return null
    const legacy = await this.resolveOpenAiAudioEndpoint()
    if (!legacy) return null
    return {
      baseUrl: legacy.baseUrl,
      protocol: 'openai-compatible',
      use: async send => send(legacy.apiKey)
    }
  }

  private async transcribeViaOpenAiCompatible(
    cred: { baseUrl: string; use: <T>(send: (apiKey: string) => Promise<T>) => Promise<T> },
    bytes: Buffer,
    mimeType: string,
    language?: string
  ): Promise<VoiceTranscribeResult> {
    const ext = mimeType.includes('wav') ? 'wav' : mimeType.includes('mp4') ? 'm4a' : 'webm'
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 20_000)
    try {
      return await cred.use(async apiKey => {
        const form = new FormData()
        form.append('file', new Blob([new Uint8Array(bytes)], { type: mimeType }), `voice.${ext}`)
        form.append('model', this.settings.sttModel || 'whisper-1')
        form.append('language', language || 'zh')
        const res = await this.httpFetch(`${cred.baseUrl}/audio/transcriptions`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${apiKey}` },
          body: form,
          signal: controller.signal
        })
        if (!res.ok) {
          throw new AppError(
            'FEATURE_UNAVAILABLE',
            `OpenAI 兼容语音转写接口返回 HTTP ${res.status}，请核对该接口是否支持 /audio/transcriptions 及 STT 模型名。`,
            { recoverable: true }
          )
        }
        const json = (await res.json()) as { text?: unknown }
        return {
          text: typeof json.text === 'string' ? json.text.trim() : '',
          engine: 'openai-compatible' as const
        }
      })
    } finally {
      clearTimeout(timer)
    }
  }

  private async transcribeViaGeminiNative(
    cred: { baseUrl: string; use: <T>(send: (apiKey: string) => Promise<T>) => Promise<T> },
    audioBase64: string,
    mimeType: string
  ): Promise<VoiceTranscribeResult> {
    const rawModel = this.settings.sttModel.trim()
    const geminiModel = rawModel && rawModel.toLowerCase().includes('gemini') ? rawModel : 'gemini-2.5-flash'
    const root = cred.baseUrl.replace(/\/v1beta$/i, '')
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 20_000)
    try {
      return await cred.use(async apiKey => {
        const res = await this.httpFetch(
          `${root}/v1beta/models/${encodeURIComponent(geminiModel)}:generateContent`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': apiKey
            },
            body: JSON.stringify({
              contents: [
                {
                  role: 'user',
                  parts: [
                    {
                      text: '请将这段语音准确转写为中文或原文纯文本，只输出说出的文字本身，不要输出任何解释、引号或前缀。如果没有有效说话声，请返回空字符串。'
                    },
                    {
                      inlineData: {
                        mimeType: mimeType.split(';')[0] || 'audio/wav',
                        data: audioBase64.replace(/\s+/g, '')
                      }
                    }
                  ]
                }
              ],
              generationConfig: { temperature: 0 }
            }),
            signal: controller.signal
          }
        )
        if (!res.ok) {
          throw new AppError('FEATURE_UNAVAILABLE', `Gemini 语音转写返回 HTTP ${res.status}。`, { recoverable: true })
        }
        const json = (await res.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: unknown }> } }>
        }
        const text =
          json.candidates?.[0]?.content?.parts
            ?.map(p => (typeof p.text === 'string' ? p.text : ''))
            .join('')
            .trim() ?? ''
        return { text, engine: 'gemini-native' as const }
      })
    } finally {
      clearTimeout(timer)
    }
  }

  async transcribe(input: VoiceTranscribeInput): Promise<VoiceTranscribeResult> {
    await this.ensureLoaded()
    // Refresh microphone arm lease while actively transcribing continuous turns
    if (this.micArmedUntil > 0) {
      this.micArmedUntil = Date.now() + MIC_ARM_LEASE_MS
    }

    const bytes = Buffer.from(input.audioBase64, 'base64')
    if (bytes.byteLength < 64 || bytes.byteLength > 12 * 1024 * 1024) {
      throw new AppError('VALIDATION_ERROR', '录音片段过短或超出 12MB 限制。', { recoverable: true })
    }

    const mode = this.settings.engine === 'web-speech' ? 'local-system' : this.settings.engine

    if (mode === 'local-system') {
      const text = await this.windowsAsr.transcribeWav(bytes)
      return { text, engine: 'windows-native' }
    }

    if (mode === 'gemini-native') {
      const cred = await this.resolveGlobalCloudCredential('gemini-native')
      if (!cred) {
        throw new AppError('FEATURE_UNAVAILABLE', '尚未配置已启用的 Gemini 原生 API 接口；可切回「自动优选」使用本机离线中文语音识别。', {
          recoverable: true
        })
      }
      return this.transcribeViaGeminiNative(cred, input.audioBase64, input.mimeType)
    }

    if (mode === 'openai-compatible') {
      const cred = await this.resolveGlobalCloudCredential('openai-compatible')
      if (!cred) {
        throw new AppError('FEATURE_UNAVAILABLE', '尚未配置已启用的 OpenAI 兼容语音接口；可切回「自动优选」使用本机离线中文语音识别。', {
          recoverable: true
        })
      }
      return this.transcribeViaOpenAiCompatible(cred, bytes, input.mimeType, input.language)
    }

    // mode === 'auto': Prefer cloud ASR (OpenAI Whisper/SenseVoice or Gemini Audio) if configured & responsive;
    // seamlessly fall back to zero-config Windows native offline zh-CN speech recognition!
    const cloudCred = await this.resolveGlobalCloudCredential()
    if (cloudCred) {
      try {
        const result =
          cloudCred.protocol === 'gemini-native'
            ? await this.transcribeViaGeminiNative(cloudCred, input.audioBase64, input.mimeType)
            : await this.transcribeViaOpenAiCompatible(cloudCred, bytes, input.mimeType, input.language)
        if (result.text) return result
      } catch {
        // Cloud chat endpoint might not host /audio/transcriptions (e.g. DeepSeek); fall through to local offline ASR
      }
    }

    const offlineText = await this.windowsAsr.transcribeWav(bytes)
    return { text: offlineText, engine: 'windows-native' }
  }

  async synthesize(input: VoiceSynthesizeInput): Promise<VoiceSynthesizeResult> {
    await this.ensureLoaded()
    if (!this.settings.speakReplies || this.settings.engine === 'web-speech' || this.settings.engine === 'local-system') {
      return { audioBase64: '', mimeType: '', useBrowserSpeech: true }
    }
    const cred = await this.resolveGlobalCloudCredential('openai-compatible')
    if (!cred) {
      return { audioBase64: '', mimeType: '', useBrowserSpeech: true }
    }

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 12_000)
    try {
      return await cred.use(async apiKey => {
        const res = await this.httpFetch(`${cred.baseUrl}/audio/speech`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            model: this.settings.ttsModel || 'tts-1',
            voice: this.settings.ttsVoice || 'alloy',
            input: input.text.slice(0, 800),
            response_format: 'mp3'
          }),
          signal: controller.signal
        })
        if (!res.ok) {
          return { audioBase64: '', mimeType: '', useBrowserSpeech: true }
        }
        const buf = Buffer.from(await res.arrayBuffer())
        if (!buf.byteLength || buf.byteLength > 8 * 1024 * 1024) {
          return { audioBase64: '', mimeType: '', useBrowserSpeech: true }
        }
        return {
          audioBase64: buf.toString('base64'),
          mimeType: 'audio/mpeg',
          useBrowserSpeech: false
        }
      })
    } catch {
      return { audioBase64: '', mimeType: '', useBrowserSpeech: true }
    } finally {
      clearTimeout(timer)
    }
  }

  async executeCommand(input: VoiceCommandInput): Promise<VoiceCommandResult> {
    await this.ensureLoaded()
    const transcript = input.transcript.trim()
    if (!transcript) {
      return {
        reply: '未听清指令，请再说一次。',
        handledBy: 'fallback',
        steps: [],
        pendingConfirmation: this.toolBus.listPendingConfirmations()[0] ?? null
      }
    }

    // Layer 1: Tier 2 Pending Safety Gate Voice Confirmation / Cancellation
    const pendingList = this.toolBus.listPendingConfirmations()
    if (pendingList.length > 0) {
      const latest = pendingList[pendingList.length - 1]!
      if (/^(确认|确定|确认执行|同意|执行|好的|可以|confirm|yes)[。！!.]*$/i.test(transcript)) {
        const outcome = await this.toolBus.confirm(latest.confirmToken)
        return {
          reply: outcome.summary,
          handledBy: 'confirmation',
          steps: [
            {
              tool: outcome.tool,
              title: latest.title,
              status: 'completed',
              summary: outcome.summary
            }
          ],
          pendingConfirmation: this.toolBus.listPendingConfirmations()[0] ?? null
        }
      }
      if (/^(取消|不|不要|算了|停止|拒绝|cancel|no)[。！!.]*$/i.test(transcript)) {
        this.toolBus.cancelConfirmation(latest.confirmToken)
        return {
          reply: `已取消待确认操作：${latest.title}，原稿保持不变。`,
          handledBy: 'confirmation',
          steps: [],
          pendingConfirmation: this.toolBus.listPendingConfirmations()[0] ?? null
        }
      }
    }

    // Layer 2: Instant Deterministic Intent Router (<20ms zero-LLM latency)
    const fastPlans = matchFastVoiceIntent(transcript, input.context)
    if (fastPlans && fastPlans.length > 0) {
      const steps: VoiceCommandStepTrace[] = []
      const definitions = new Map(this.toolBus.listDefinitions().map(d => [d.name, d]))
      for (const plan of fastPlans) {
        const def = definitions.get(plan.tool)
        try {
          const res = await this.toolBus.invoke({
            name: plan.tool,
            arguments: plan.args,
            caller: 'voice'
          })
          steps.push({
            tool: plan.tool,
            title: def?.title ?? plan.tool,
            status: res.status === 'completed' ? 'completed' : 'confirmation-required',
            summary: res.summary
          })
          if (res.status === 'confirmation-required') {
            return {
              reply: `${res.summary}。请说“确认”执行，或说“取消”放弃。`,
              handledBy: 'fast-intent',
              steps,
              pendingConfirmation: this.toolBus.listPendingConfirmations().find(c => c.confirmToken === res.confirmToken) ?? null
            }
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : '操作执行失败'
          steps.push({
            tool: plan.tool,
            title: def?.title ?? plan.tool,
            status: 'failed',
            summary: msg
          })
          return {
            reply: msg,
            handledBy: 'fast-intent',
            steps,
            pendingConfirmation: this.toolBus.listPendingConfirmations()[0] ?? null
          }
        }
      }
      return {
        reply: steps.map(s => s.summary).join(' '),
        handledBy: 'fast-intent',
        steps,
        pendingConfirmation: this.toolBus.listPendingConfirmations()[0] ?? null
      }
    }

    // Layer 3: Multi-Step Tool-Calling AI Agent over LanjianToolBus
    return this.runVoiceAgentLoop(transcript, input.context)
  }

  private async runVoiceAgentLoop(transcript: string, context: VoiceCommandContext): Promise<VoiceCommandResult> {
    const steps: VoiceCommandStepTrace[] = []
    const allDefs = this.toolBus.listDefinitions()
    const defMap = new Map(allDefs.map(d => [d.name, d]))

    let toolSession: Awaited<ReturnType<AiClient['prepareToolConversation']>>
    try {
      toolSession = await this.ai.prepareToolConversation('outline')
    } catch {
      return {
        reply: '当前尚未配置可用的对话模型连接；你仍可直接说出“打开总纲”“新建一章”“向右分屏”“切换深色主题”“检查正文”等快捷操控指令。',
        handledBy: 'fallback',
        steps,
        pendingConfirmation: this.toolBus.listPendingConfirmations()[0] ?? null
      }
    }

    const aiTools: AiFunctionTool[] = allDefs.map(d => ({
      type: 'function',
      function: {
        name: d.name,
        description: d.description,
        parameters: d.inputSchema
      }
    }))

    const messages: AiToolMessage[] = [
      {
        role: 'system',
        content: [
          '你是岚笺工作台的 Skydive 实时语音操控智能体。',
          '请根据作者的语音指令直接调用提供的工具操控书架、作品定义、.md 文档、卷章、审校或工作台界面，然后用一两句简洁口语汇报执行结果（不要使用 Markdown 标题或复杂符号，适合语音播报）。',
          `当前工作台状态：${JSON.stringify(context)}`
        ].join('\n')
      },
      {
        role: 'user',
        content: transcript
      }
    ]

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 45_000)
    try {
      for (let round = 0; round < 4; round++) {
        const reply = await toolSession.step(messages, aiTools, controller.signal)
        if (!reply.toolCalls.length) {
          return {
            reply: reply.content?.trim() || steps.map(s => s.summary).join(' ') || '已完成操作。',
            handledBy: 'agent',
            steps,
            pendingConfirmation: this.toolBus.listPendingConfirmations()[0] ?? null
          }
        }

        messages.push({
          role: 'assistant',
          content: reply.content || null,
          tool_calls: reply.toolCalls,
          ...(reply.providerContent ? { providerContent: reply.providerContent } : {}),
          ...(reply.geminiParts ? { geminiParts: reply.geminiParts } : {})
        })

        for (const call of reply.toolCalls) {
          let parsedArgs: Record<string, unknown> = {}
          try {
            parsedArgs = JSON.parse(call.function.arguments || '{}') as Record<string, unknown>
          } catch {
            parsedArgs = {}
          }
          const def = defMap.get(call.function.name)
          try {
            const outcome = await this.toolBus.invoke({
              name: call.function.name,
              arguments: parsedArgs,
              caller: 'voice'
            })
            steps.push({
              tool: call.function.name,
              title: def?.title ?? call.function.name,
              status: outcome.status === 'completed' ? 'completed' : 'confirmation-required',
              summary: outcome.summary
            })
            messages.push({
              role: 'tool',
              tool_call_id: call.id,
              content: JSON.stringify(outcome)
            })
            if (outcome.status === 'confirmation-required') {
              return {
                reply: `${outcome.summary}。这是一项覆盖或删除操作，请说“确认”执行，或说“取消”放弃。`,
                handledBy: 'agent',
                steps,
                pendingConfirmation:
                  this.toolBus.listPendingConfirmations().find(c => c.confirmToken === outcome.confirmToken) ?? null
              }
            }
          } catch (err) {
            const errMsg = err instanceof Error ? err.message : '工具调用失败'
            steps.push({
              tool: call.function.name,
              title: def?.title ?? call.function.name,
              status: 'failed',
              summary: errMsg
            })
            messages.push({
              role: 'tool',
              tool_call_id: call.id,
              content: JSON.stringify({ error: errMsg })
            })
          }
        }
      }

      return {
        reply: steps.map(s => s.summary).join(' ') || '已执行语音指令。',
        handledBy: 'agent',
        steps,
        pendingConfirmation: this.toolBus.listPendingConfirmations()[0] ?? null
      }
    } catch (error) {
      return {
        reply: error instanceof Error ? error.message : '语音智能体执行未完成，请重试。',
        handledBy: 'fallback',
        steps,
        pendingConfirmation: this.toolBus.listPendingConfirmations()[0] ?? null
      }
    } finally {
      clearTimeout(timer)
    }
  }
}
