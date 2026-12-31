import { boundedBoolean, boundedString, exactArgs, exactRecord, invalid, requiredString } from '../core/validation'
import { decodeLanjianToolPendingConfirmation, type LanjianToolPendingConfirmation } from '../mcp/tool-bus-contracts'

export const voiceEngineModes = ['auto', 'local-system', 'openai-compatible', 'gemini-native', 'web-speech'] as const
export type VoiceEngineMode = typeof voiceEngineModes[number]

export type VoiceSettings = {
  enabled: boolean
  engine: VoiceEngineMode
  connectionId: string
  sttModel: string
  ttsModel: string
  ttsVoice: string
  speakReplies: boolean
  continuousMode: boolean
  shortcut: string
}

export type VoiceTranscribeInput = {
  audioBase64: string
  mimeType: string
  language?: string
}

export type VoiceTranscribeResult = {
  text: string
  engine: 'openai-compatible' | 'gemini-native' | 'windows-native'
}

export type VoiceSynthesizeInput = {
  text: string
}

export type VoiceSynthesizeResult = {
  audioBase64: string
  mimeType: string
  useBrowserSpeech: boolean
}

export type VoiceCommandContext = {
  hasBook: boolean
  bookTitle: string
  activeTabKind: string
  activeRelativePath: string
  chapterId: number | null
  selectedText: string
  splitActive: boolean
  themeId: string
}

export type VoiceCommandStepTrace = {
  tool: string
  title: string
  status: 'completed' | 'confirmation-required' | 'failed'
  summary: string
}

export type VoiceCommandInput = {
  transcript: string
  context: VoiceCommandContext
}

export type VoiceCommandResult = {
  reply: string
  handledBy: 'confirmation' | 'fast-intent' | 'agent' | 'fallback'
  steps: VoiceCommandStepTrace[]
  pendingConfirmation: LanjianToolPendingConfirmation | null
}

export type DesktopVoiceApi = {
  getSettings(): Promise<VoiceSettings>
  saveSettings(input: VoiceSettings): Promise<VoiceSettings>
  setMicArmed?(armed: boolean): Promise<boolean>
  transcribe(input: VoiceTranscribeInput): Promise<VoiceTranscribeResult>
  synthesize(input: VoiceSynthesizeInput): Promise<VoiceSynthesizeResult>
  executeCommand(input: VoiceCommandInput): Promise<VoiceCommandResult>
}

export const DEFAULT_VOICE_SETTINGS: VoiceSettings = {
  enabled: true,
  engine: 'auto',
  connectionId: '',
  sttModel: 'whisper-1',
  ttsModel: 'tts-1',
  ttsVoice: 'alloy',
  speakReplies: true,
  continuousMode: true,
  shortcut: 'Ctrl+Shift+V'
}

export function decodeVoiceSettings(value: unknown): VoiceSettings {
  const r = exactRecord(value, 'voiceSettings', [
    'enabled',
    'engine',
    'connectionId',
    'sttModel',
    'ttsModel',
    'ttsVoice',
    'speakReplies',
    'continuousMode',
    'shortcut'
  ])
  const engine = requiredString(r.engine, 'engine', 32)
  if (!voiceEngineModes.includes(engine as VoiceEngineMode)) invalid('engine', '语音引擎模式无效')
  return {
    enabled: boundedBoolean(r.enabled, 'enabled'),
    engine: engine as VoiceEngineMode,
    connectionId: boundedString(r.connectionId, 'connectionId', 120),
    sttModel: requiredString(r.sttModel, 'sttModel', 200),
    ttsModel: requiredString(r.ttsModel, 'ttsModel', 200),
    ttsVoice: requiredString(r.ttsVoice, 'ttsVoice', 120),
    speakReplies: boundedBoolean(r.speakReplies, 'speakReplies'),
    continuousMode: boundedBoolean(r.continuousMode, 'continuousMode'),
    shortcut: requiredString(r.shortcut, 'shortcut', 64)
  }
}

export function decodeVoiceSettingsArgs(args: unknown[]): [VoiceSettings] {
  exactArgs(args, 1)
  return [decodeVoiceSettings(args[0])]
}

export function decodeVoiceMicArmedArgs(args: unknown[]): [boolean] {
  exactArgs(args, 1)
  return [boundedBoolean(args[0], 'armed')]
}

export function decodeVoiceTranscribeArgs(args: unknown[]): [VoiceTranscribeInput] {
  exactArgs(args, 1)
  const hasLang = Boolean(args[0] && typeof args[0] === 'object' && Object.hasOwn(args[0], 'language') && (args[0] as Record<string, unknown>).language !== undefined)
  const r = exactRecord(args[0], 'transcribe', ['audioBase64', 'mimeType', ...(hasLang ? ['language'] : [])])
  const audioBase64 = requiredString(r.audioBase64, 'audioBase64', 18_000_000)
  if (!/^[A-Za-z0-9+/=\r\n]+$/.test(audioBase64)) invalid('audioBase64', '音频编码格式无效')
  const mimeType = requiredString(r.mimeType, 'mimeType', 120)
  if (!/^audio\/[a-z0-9.+-]+(?:;\s*codecs=[a-z0-9.,+-]+)?$/i.test(mimeType)) invalid('mimeType', '音频类型无效')
  return [{
    audioBase64,
    mimeType,
    ...(hasLang ? { language: requiredString(r.language, 'language', 24) } : {})
  }]
}

export function decodeVoiceSynthesizeArgs(args: unknown[]): [VoiceSynthesizeInput] {
  exactArgs(args, 1)
  const r = exactRecord(args[0], 'synthesize', ['text'])
  return [{ text: requiredString(r.text, 'text', 2000) }]
}

export function decodeVoiceCommandArgs(args: unknown[]): [VoiceCommandInput] {
  exactArgs(args, 1)
  const r = exactRecord(args[0], 'voiceCommand', ['transcript', 'context'])
  const ctx = exactRecord(r.context, 'context', [
    'hasBook',
    'bookTitle',
    'activeTabKind',
    'activeRelativePath',
    'chapterId',
    'selectedText',
    'splitActive',
    'themeId'
  ])
  let chapterId: number | null = null
  if (ctx.chapterId !== null) {
    if (typeof ctx.chapterId !== 'number' || !Number.isSafeInteger(ctx.chapterId) || ctx.chapterId < 1) {
      invalid('context.chapterId', '章节编号无效')
    }
    chapterId = ctx.chapterId
  }
  return [{
    transcript: requiredString(r.transcript, 'transcript', 4000),
    context: {
      hasBook: boundedBoolean(ctx.hasBook, 'context.hasBook'),
      bookTitle: boundedString(ctx.bookTitle, 'context.bookTitle', 500),
      activeTabKind: boundedString(ctx.activeTabKind, 'context.activeTabKind', 120),
      activeRelativePath: boundedString(ctx.activeRelativePath, 'context.activeRelativePath', 1024),
      chapterId,
      selectedText: boundedString(ctx.selectedText, 'context.selectedText', 20_000),
      splitActive: boundedBoolean(ctx.splitActive, 'context.splitActive'),
      themeId: boundedString(ctx.themeId, 'context.themeId', 120)
    }
  }]
}

export function decodeVoiceTranscribeResult(value: unknown): VoiceTranscribeResult {
  const r = exactRecord(value, 'transcribeResult', ['text', 'engine'])
  if (r.engine !== 'openai-compatible' && r.engine !== 'gemini-native' && r.engine !== 'windows-native') {
    invalid('engine', '引擎标识无效')
  }
  return {
    text: boundedString(r.text, 'text', 20_000),
    engine: r.engine
  }
}

export function decodeVoiceSynthesizeResult(value: unknown): VoiceSynthesizeResult {
  const r = exactRecord(value, 'synthesizeResult', ['audioBase64', 'mimeType', 'useBrowserSpeech'])
  return {
    audioBase64: boundedString(r.audioBase64, 'audioBase64', 12_000_000),
    mimeType: boundedString(r.mimeType, 'mimeType', 120),
    useBrowserSpeech: boundedBoolean(r.useBrowserSpeech, 'useBrowserSpeech')
  }
}

export function decodeVoiceCommandResult(value: unknown): VoiceCommandResult {
  const r = exactRecord(value, 'voiceCommandResult', ['reply', 'handledBy', 'steps', 'pendingConfirmation'])
  if (!['confirmation', 'fast-intent', 'agent', 'fallback'].includes(String(r.handledBy))) {
    invalid('handledBy', '处理通道无效')
  }
  if (!Array.isArray(r.steps) || r.steps.length > 32) invalid('steps', '步骤列表无效')
  const steps: VoiceCommandStepTrace[] = r.steps.map(item => {
    const s = exactRecord(item, 'step', ['tool', 'title', 'status', 'summary'])
    if (!['completed', 'confirmation-required', 'failed'].includes(String(s.status))) {
      invalid('step.status', '步骤状态无效')
    }
    return {
      tool: requiredString(s.tool, 'step.tool', 128),
      title: requiredString(s.title, 'step.title', 200),
      status: s.status as VoiceCommandStepTrace['status'],
      summary: requiredString(s.summary, 'step.summary', 4000)
    }
  })
  return {
    reply: requiredString(r.reply, 'reply', 20_000),
    handledBy: r.handledBy as VoiceCommandResult['handledBy'],
    steps,
    pendingConfirmation: r.pendingConfirmation === null
      ? null
      : decodeLanjianToolPendingConfirmation(r.pendingConfirmation)
  }
}

export const voiceResultDecoders = {
  'voice:get-settings': decodeVoiceSettings,
  'voice:save-settings': decodeVoiceSettings,
  'voice:set-mic-armed': (value: unknown) => boundedBoolean(value, 'micArmed'),
  'voice:transcribe': decodeVoiceTranscribeResult,
  'voice:synthesize': decodeVoiceSynthesizeResult,
  'voice:execute-command': decodeVoiceCommandResult
}
