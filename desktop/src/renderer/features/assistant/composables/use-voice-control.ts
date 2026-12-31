import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import {
  DEFAULT_VOICE_SETTINGS,
  type VoiceCommandContext,
  type VoiceCommandStepTrace,
  type VoiceSettings
} from '../../../../contracts/assistant/voice-contracts'
import { notificationStore } from '../../../ui/feedback/notification-store'

export type SkydivePointerTarget = {
  visible: boolean
  x: number
  y: number
  top: number
  left: number
  width: number
  height: number
  label: string
}

const TARGET_SAMPLE_RATE = 16_000
const VAD_SILENCE_COMMIT_MS = 820
const VAD_MIN_SPEECH_MS = 220
const VAD_MAX_UTTERANCE_MS = 16_000
const PRE_ROLL_SAMPLES = Math.round(TARGET_SAMPLE_RATE * 0.25)

/** Downsamples a Float32 mono buffer from sourceRate to 16000Hz via linear interpolation. */
export function downsampleTo16kMono(input: Float32Array, sourceRate: number): Float32Array {
  if (!input.length) return new Float32Array(0)
  if (sourceRate === TARGET_SAMPLE_RATE) return new Float32Array(input)
  const ratio = sourceRate / TARGET_SAMPLE_RATE
  const outLength = Math.max(1, Math.round(input.length / ratio))
  const out = new Float32Array(outLength)
  for (let i = 0; i < outLength; i++) {
    const pos = i * ratio
    const idx = Math.floor(pos)
    const frac = pos - idx
    const a = input[Math.min(idx, input.length - 1)] ?? 0
    const b = input[Math.min(idx + 1, input.length - 1)] ?? a
    out[i] = a + (b - a) * frac
  }
  return out
}

/** Encodes 16kHz Float32 mono samples into a standard 16-bit PCM RIFF WAV Uint8Array. */
export function encodePcm16Wav(samples16k: Float32Array, sampleRate = TARGET_SAMPLE_RATE): Uint8Array {
  const dataByteLen = samples16k.length * 2
  const buffer = new ArrayBuffer(44 + dataByteLen)
  const view = new DataView(buffer)
  const writeAscii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i))
  }
  writeAscii(0, 'RIFF')
  view.setUint32(4, 36 + dataByteLen, true)
  writeAscii(8, 'WAVE')
  writeAscii(12, 'fmt ')
  view.setUint32(16, 16, true) // PCM fmt chunk size
  view.setUint16(20, 1, true) // AudioFormat = 1 (PCM)
  view.setUint16(22, 1, true) // NumChannels = 1 (Mono)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 2, true) // ByteRate
  view.setUint16(32, 2, true) // BlockAlign
  view.setUint16(34, 16, true) // BitsPerSample
  writeAscii(36, 'data')
  view.setUint32(40, dataByteLen, true)

  let offset = 44
  for (let i = 0; i < samples16k.length; i++) {
    const s = Math.max(-1, Math.min(1, samples16k[i]!))
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true)
    offset += 2
  }
  return new Uint8Array(buffer)
}

function uint8ToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000
  let binary = ''
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length))
    binary += String.fromCharCode(...slice)
  }
  return btoa(binary)
}

export function useVoiceControl(workspace: Record<string, any>) {
  const voiceHudOpen = ref(false)
  const voiceCapsuleCollapsed = ref(false)
  const voiceListening = ref(false)
  const voiceVadSpeaking = ref(false)
  const voiceProcessing = ref(false)
  const voiceSpeaking = ref(false)
  const voiceAudioLevel = ref(0)
  const voiceLastEngine = ref<'windows-native' | 'openai-compatible' | 'gemini-native' | ''>('')
  const voiceLiveTranscript = ref('')
  const voiceManualInput = ref('')
  const voiceLastReply = ref('点按麦克风即可直接开口说中文操控（说完停顿约 0.8 秒自动执行，按 Esc 随时急停接管）。')
  const voiceRecentSteps = ref<VoiceCommandStepTrace[]>([])
  const voiceSettings = ref<VoiceSettings>({ ...DEFAULT_VOICE_SETTINGS })
  const skydivePointer = ref<SkydivePointerTarget>({
    visible: false,
    x: 0,
    y: 0,
    top: 0,
    left: 0,
    width: 0,
    height: 0,
    label: ''
  })

  let mediaStream: MediaStream | null = null
  let audioContext: AudioContext | null = null
  let sourceNode: MediaStreamAudioSourceNode | null = null
  let processorNode: ScriptProcessorNode | null = null
  let silentGainNode: GainNode | null = null
  let activeAudioPlayer: HTMLAudioElement | null = null
  let pointerHideTimer: ReturnType<typeof setTimeout> | null = null
  let sessionGeneration = 0

  // Open-Skydive VAD buffers & adaptive noise state
  let noiseFloor = 0.006
  let consecutiveSpeechFrames = 0
  let preRollChunks: Float32Array[] = []
  let preRollSampleCount = 0
  let speechChunks: Float32Array[] = []
  let speechSampleCount = 0
  let silenceAccumulatedMs = 0
  let utteranceStartedAt = 0

  const pendingConfirmation = computed(() => {
    const list = workspace.pendingToolConfirmations?.value ?? []
    return list.length > 0 ? list[list.length - 1] : null
  })

  function aimSkydivePointer(selector: string, label: string) {
    if (typeof document === 'undefined') return
    const candidates = selector.split(',').map(s => s.trim()).filter(Boolean)
    let targetEl: Element | null = null
    for (const sel of candidates) {
      const found = document.querySelector(sel)
      if (found) {
        const rect = found.getBoundingClientRect()
        if (rect.width > 8 && rect.height > 8) {
          targetEl = found
          break
        }
      }
    }
    if (!targetEl) return
    const rect = targetEl.getBoundingClientRect()
    if (pointerHideTimer) clearTimeout(pointerHideTimer)
    skydivePointer.value = {
      visible: true,
      x: Math.round(rect.left + Math.min(rect.width * 0.42, 180)),
      y: Math.round(rect.top + Math.min(rect.height * 0.25, 48)),
      top: Math.max(2, Math.round(rect.top - 2)),
      left: Math.max(2, Math.round(rect.left - 2)),
      width: Math.round(rect.width + 4),
      height: Math.round(rect.height + 4),
      label
    }
    pointerHideTimer = setTimeout(() => {
      skydivePointer.value = { ...skydivePointer.value, visible: false }
    }, 1250)
  }

  function buildContextSnapshot(): VoiceCommandContext {
    return {
      hasBook: Boolean(workspace.current?.value),
      bookTitle: String(workspace.current?.value?.title ?? ''),
      activeTabKind: String(workspace.activeTab?.value?.kind ?? ''),
      activeRelativePath: String(workspace.activeTab?.value?.relativePath ?? ''),
      chapterId: typeof workspace.selectedId?.value === 'number' ? workspace.selectedId.value : null,
      selectedText: String(workspace.manuscriptSelection?.value?.text ?? '').slice(0, 4000),
      splitActive: Boolean(workspace.splitTab?.value),
      themeId: String(workspace.themeChoice?.value ?? 'astryx-light')
    }
  }

  async function loadVoiceSettings() {
    const desktop = workspace.desktop?.value ?? workspace.desktop
    if (!desktop?.voice?.getSettings) return
    try {
      voiceSettings.value = await desktop.voice.getSettings()
    } catch {
      // Keep default settings
    }
  }

  async function saveVoiceSettings(next: VoiceSettings) {
    const desktop = workspace.desktop?.value ?? workspace.desktop
    if (!desktop?.voice?.saveSettings) return
    voiceSettings.value = await desktop.voice.saveSettings(next)
    return voiceSettings.value
  }

  function stopSpeaking() {
    if (activeAudioPlayer) {
      activeAudioPlayer.pause()
      activeAudioPlayer = null
    }
    if (
      typeof window !== 'undefined' &&
      'speechSynthesis' in window &&
      (window.speechSynthesis.speaking || window.speechSynthesis.pending)
    ) {
      try {
        window.speechSynthesis.cancel()
      } catch {
        // Ignore platform TTS teardown errors
      }
    }
    voiceSpeaking.value = false
  }

  async function speakFeedback(text: string): Promise<void> {
    if (!voiceSettings.value.speakReplies || !text.trim()) return
    stopSpeaking()
    const desktop = workspace.desktop?.value ?? workspace.desktop
    try {
      if (desktop?.voice?.synthesize && voiceSettings.value.engine !== 'web-speech' && voiceSettings.value.engine !== 'local-system') {
        const res = await desktop.voice.synthesize({ text: text.slice(0, 500) })
        if (!res.useBrowserSpeech && res.audioBase64) {
          await new Promise<void>(resolve => {
            const audio = new Audio(`data:${res.mimeType || 'audio/mpeg'};base64,${res.audioBase64}`)
            activeAudioPlayer = audio
            voiceSpeaking.value = true
            const finish = () => {
              voiceSpeaking.value = false
              if (activeAudioPlayer === audio) activeAudioPlayer = null
              resolve()
            }
            audio.onended = finish
            audio.onerror = finish
            void audio.play().catch(finish)
          })
          return
        }
      }
    } catch {
      // Fallback to native SpeechSynthesis
    }

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      await new Promise<void>(resolve => {
        const safetyTimer = setTimeout(() => {
          voiceSpeaking.value = false
          resolve()
        }, 8_000)
        try {
          const utter = new SpeechSynthesisUtterance(text.slice(0, 320))
          utter.lang = 'zh-CN'
          utter.rate = 1.1
          voiceSpeaking.value = true
          const done = () => {
            clearTimeout(safetyTimer)
            voiceSpeaking.value = false
            resolve()
          }
          utter.onend = done
          utter.onerror = done
          window.speechSynthesis.speak(utter)
        } catch {
          clearTimeout(safetyTimer)
          voiceSpeaking.value = false
          resolve()
        }
      })
    }
  }

  async function dispatchVoiceOrTextCommand(rawText: string) {
    const transcript = rawText.trim()
    if (!transcript || voiceProcessing.value) return
    const desktop = workspace.desktop?.value ?? workspace.desktop
    if (!desktop?.voice?.executeCommand) return

    const activeSession = sessionGeneration
    voiceHudOpen.value = true
    voiceLiveTranscript.value = transcript
    voiceProcessing.value = true
    try {
      const result = await desktop.voice.executeCommand({
        transcript,
        context: buildContextSnapshot()
      })
      if (activeSession !== sessionGeneration) return
      voiceLastReply.value = result.reply
      if (result.steps.length > 0) {
        voiceRecentSteps.value = result.steps.slice(-6)
      }
      if (desktop.toolBus?.pendingConfirmations && workspace.pendingToolConfirmations) {
        workspace.pendingToolConfirmations.value = await desktop.toolBus.pendingConfirmations()
      }
      await speakFeedback(result.reply)
    } catch (err) {
      if (activeSession !== sessionGeneration) return
      const msg = err instanceof Error ? err.message : '指令执行失败，请重试。'
      voiceLastReply.value = msg
      notificationStore.error(msg)
    } finally {
      if (activeSession === sessionGeneration) {
        voiceProcessing.value = false
      }
    }
  }

  async function submitManualVoiceInput() {
    const text = voiceManualInput.value.trim()
    if (!text) return
    voiceManualInput.value = ''
    await dispatchVoiceOrTextCommand(text)
  }

  async function confirmPendingAction(token: string) {
    const desktop = workspace.desktop?.value ?? workspace.desktop
    if (!desktop?.toolBus?.confirm) return
    voiceProcessing.value = true
    try {
      const res = await desktop.toolBus.confirm(token)
      voiceLastReply.value = res.summary
      voiceRecentSteps.value = [
        ...voiceRecentSteps.value.slice(-5),
        { tool: res.tool, title: '已确认执行', status: 'completed', summary: res.summary }
      ]
      if (workspace.pendingToolConfirmations) {
        workspace.pendingToolConfirmations.value = await desktop.toolBus.pendingConfirmations()
      }
      await speakFeedback(res.summary)
    } catch (err) {
      voiceLastReply.value = err instanceof Error ? err.message : '确认操作失败'
    } finally {
      voiceProcessing.value = false
    }
  }

  async function cancelPendingAction(token: string) {
    const desktop = workspace.desktop?.value ?? workspace.desktop
    if (!desktop?.toolBus?.cancelConfirmation) return
    await desktop.toolBus.cancelConfirmation(token)
    if (workspace.pendingToolConfirmations) {
      workspace.pendingToolConfirmations.value = await desktop.toolBus.pendingConfirmations()
    }
    voiceLastReply.value = '已取消该操作，原稿保持不变。'
  }

  function resetVadSegment() {
    voiceVadSpeaking.value = false
    consecutiveSpeechFrames = 0
    speechChunks = []
    speechSampleCount = 0
    silenceAccumulatedMs = 0
    utteranceStartedAt = 0
  }

  function cleanupAudioCapture(disarmMain = true) {
    resetVadSegment()
    preRollChunks = []
    preRollSampleCount = 0
    voiceAudioLevel.value = 0
    if (processorNode) {
      processorNode.onaudioprocess = null
      try {
        processorNode.disconnect()
      } catch {
        // Ignore
      }
      processorNode = null
    }
    if (silentGainNode) {
      try {
        silentGainNode.disconnect()
      } catch {
        // Ignore
      }
      silentGainNode = null
    }
    if (sourceNode) {
      try {
        sourceNode.disconnect()
      } catch {
        // Ignore
      }
      sourceNode = null
    }
    if (mediaStream) {
      for (const track of mediaStream.getTracks()) track.stop()
      mediaStream = null
    }
    if (audioContext) {
      void audioContext.close().catch(() => {})
      audioContext = null
    }
    if (disarmMain) {
      const desktop = workspace.desktop?.value ?? workspace.desktop
      void desktop?.voice?.setMicArmed?.(false)?.catch?.(() => {})
    }
  }

  async function transcribeAndExecuteWavSegment(chunks16k: Float32Array[], totalSamples: number) {
    if (totalSamples < Math.round(TARGET_SAMPLE_RATE * 0.16)) return
    const merged = new Float32Array(totalSamples)
    let cursor = 0
    for (const c of chunks16k) {
      merged.set(c, cursor)
      cursor += c.length
    }
    const wavBytes = encodePcm16Wav(merged, TARGET_SAMPLE_RATE)
    const audioBase64 = uint8ToBase64(wavBytes)
    const desktop = workspace.desktop?.value ?? workspace.desktop
    if (!desktop?.voice?.transcribe) return

    const activeSession = sessionGeneration
    voiceProcessing.value = true
    voiceLiveTranscript.value = '正在识别语音…'
    try {
      const res = await desktop.voice.transcribe({
        audioBase64,
        mimeType: 'audio/wav',
        language: 'zh'
      })
      if (activeSession !== sessionGeneration) return
      voiceLastEngine.value = res.engine
      voiceProcessing.value = false
      const recognized = res.text.trim()
      if (recognized) {
        await dispatchVoiceOrTextCommand(recognized)
      } else {
        voiceLiveTranscript.value = ''
        voiceLastReply.value = voiceListening.value
          ? '未识别到清晰语句，仍在聆听中，请直接开口说话…'
          : '未识别到清晰语句，请靠近麦克风重试或输入口令。'
      }
    } catch (err) {
      if (activeSession !== sessionGeneration) return
      voiceProcessing.value = false
      voiceLiveTranscript.value = ''
      voiceLastReply.value = err instanceof Error ? err.message : '语音识别失败，请检查麦克风或切换本机离线引擎。'
    }
  }

  function flushCurrentSpeechNow(keepListeningAfter: boolean) {
    const capturedChunks = speechChunks
    const capturedCount = speechSampleCount
    resetVadSegment()
    if (!keepListeningAfter) {
      voiceListening.value = false
      cleanupAudioCapture(true)
    }
    if (capturedCount >= Math.round(TARGET_SAMPLE_RATE * 0.16)) {
      void transcribeAndExecuteWavSegment(capturedChunks, capturedCount)
    }
  }

  async function startListening() {
    stopSpeaking()
    sessionGeneration++
    const currentSession = sessionGeneration
    voiceHudOpen.value = true
    await loadVoiceSettings()

    if (!navigator.mediaDevices?.getUserMedia) {
      voiceLastReply.value = '当前环境未检测到音频输入设备，可直接在下方输入框键入口令操控工作台。'
      return
    }

    const desktop = workspace.desktop?.value ?? workspace.desktop
    try {
      // Explicitly arm foreground microphone lease in main process before getUserMedia!
      await desktop?.voice?.setMicArmed?.(true)
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1
        }
      })
      if (currentSession !== sessionGeneration) {
        for (const t of stream.getTracks()) t.stop()
        void desktop?.voice?.setMicArmed?.(false)
        return
      }

      mediaStream = stream
      const ctx = new AudioContext()
      if (ctx.state === 'suspended') {
        await ctx.resume().catch(() => {})
      }
      audioContext = ctx
      sourceNode = ctx.createMediaStreamSource(stream)
      processorNode = ctx.createScriptProcessor(2048, 1, 1)
      silentGainNode = ctx.createGain()
      silentGainNode.gain.value = 0

      noiseFloor = 0.006
      resetVadSegment()
      preRollChunks = []
      preRollSampleCount = 0

      processorNode.onaudioprocess = event => {
        if (!voiceListening.value) return
        // Acoustic echo & self-trigger suppression: pause VAD accumulation while processing or speaking TTS
        if (voiceProcessing.value || voiceSpeaking.value) {
          voiceAudioLevel.value = 0.08
          return
        }

        const raw = event.inputBuffer.getChannelData(0)
        const chunk16k = downsampleTo16kMono(raw, ctx.sampleRate)
        if (!chunk16k.length) return

        let sumSq = 0
        for (let i = 0; i < chunk16k.length; i++) {
          const v = chunk16k[i]!
          sumSq += v * v
        }
        const rms = Math.sqrt(sumSq / chunk16k.length)
        const chunkMs = (chunk16k.length / TARGET_SAMPLE_RATE) * 1000
        voiceAudioLevel.value = Math.min(1, rms * 11.5)

        const onsetThreshold = Math.max(0.015, noiseFloor * 2.55)
        const sustainThreshold = Math.max(0.01, noiseFloor * 1.65)

        if (!voiceVadSpeaking.value) {
          // Adapt ambient noise floor gently during quiet intervals
          if (rms < onsetThreshold) {
            noiseFloor = noiseFloor * 0.94 + rms * 0.06
          }
          preRollChunks.push(chunk16k)
          preRollSampleCount += chunk16k.length
          while (preRollSampleCount > PRE_ROLL_SAMPLES && preRollChunks.length > 1) {
            const dropped = preRollChunks.shift()!
            preRollSampleCount -= dropped.length
          }

          if (rms >= onsetThreshold) {
            consecutiveSpeechFrames++
            if (consecutiveSpeechFrames >= 2) {
              voiceVadSpeaking.value = true
              utteranceStartedAt = Date.now()
              silenceAccumulatedMs = 0
              speechChunks = [...preRollChunks]
              speechSampleCount = preRollSampleCount
              preRollChunks = []
              preRollSampleCount = 0
              voiceLiveTranscript.value = '检测到说话…（说完停顿自动执行）'
            }
          } else {
            consecutiveSpeechFrames = 0
          }
        } else {
          speechChunks.push(chunk16k)
          speechSampleCount += chunk16k.length

          if (rms >= sustainThreshold) {
            silenceAccumulatedMs = 0
          } else {
            silenceAccumulatedMs += chunkMs
          }

          const speechElapsedMs = Date.now() - utteranceStartedAt
          if (
            (silenceAccumulatedMs >= VAD_SILENCE_COMMIT_MS && speechElapsedMs >= VAD_MIN_SPEECH_MS) ||
            speechElapsedMs >= VAD_MAX_UTTERANCE_MS
          ) {
            flushCurrentSpeechNow(Boolean(voiceSettings.value.continuousMode))
          }
        }
      }

      sourceNode.connect(processorNode)
      processorNode.connect(silentGainNode)
      silentGainNode.connect(ctx.destination)

      voiceListening.value = true
      voiceLiveTranscript.value = voiceSettings.value.continuousMode
        ? '免提聆听已开启，请直接开口说指令…'
        : '正在聆听，说完停顿或再次点按麦克风即可执行…'
    } catch (err) {
      cleanupAudioCapture(true)
      voiceListening.value = false
      const detail = err instanceof Error && err.name === 'NotFoundError'
        ? '未检测到可用麦克风硬件设备'
        : '无法打开麦克风（请确认窗口处于前台且系统未禁用麦克风权限）'
      voiceLastReply.value = `${detail}；你仍可在下方输入框直接打字操控全工作台。`
    }
  }

  function stopListening() {
    if (voiceVadSpeaking.value && speechSampleCount >= Math.round(TARGET_SAMPLE_RATE * 0.18)) {
      flushCurrentSpeechNow(false)
      return
    }
    voiceListening.value = false
    voiceLiveTranscript.value = ''
    cleanupAudioCapture(true)
  }

  /** Open-Skydive Esc instant takeover: immediately aborts mic, TTS, pointer, and in-flight voice work. */
  function emergencyStopVoice() {
    sessionGeneration++
    stopSpeaking()
    voiceListening.value = false
    voiceProcessing.value = false
    voiceLiveTranscript.value = ''
    cleanupAudioCapture(true)
    skydivePointer.value = { ...skydivePointer.value, visible: false }
    voiceLastReply.value = '已按 Esc 急停并交还全部控制权。'
  }

  function toggleVoiceListening() {
    if (voiceListening.value) {
      stopListening()
    } else {
      void startListening()
    }
  }

  function toggleVoiceHud(open?: boolean) {
    const next = open ?? !voiceHudOpen.value
    voiceHudOpen.value = next
    if (!next && voiceListening.value) {
      voiceListening.value = false
      cleanupAudioCapture(true)
    }
  }

  function handleVoiceHotkey(event: KeyboardEvent) {
    if (event.isComposing) return
    if (
      event.key === 'Escape' &&
      voiceHudOpen.value &&
      (voiceListening.value || voiceSpeaking.value || voiceProcessing.value)
    ) {
      event.preventDefault()
      event.stopPropagation()
      emergencyStopVoice()
      return
    }
    const mod = event.ctrlKey || event.metaKey
    if (mod && event.shiftKey && event.key.toLowerCase() === 'v') {
      event.preventDefault()
      if (!voiceHudOpen.value) {
        voiceHudOpen.value = true
      }
      toggleVoiceListening()
    }
  }

  onMounted(() => {
    void loadVoiceSettings()
    window.addEventListener('keydown', handleVoiceHotkey, true)
  })

  onBeforeUnmount(() => {
    window.removeEventListener('keydown', handleVoiceHotkey, true)
    if (pointerHideTimer) clearTimeout(pointerHideTimer)
    stopSpeaking()
    cleanupAudioCapture(true)
  })

  return {
    voiceHudOpen,
    voiceCapsuleCollapsed,
    voiceListening,
    voiceVadSpeaking,
    voiceProcessing,
    voiceSpeaking,
    voiceAudioLevel,
    voiceLastEngine,
    voiceLiveTranscript,
    voiceManualInput,
    voiceLastReply,
    voiceRecentSteps,
    voiceSettings,
    skydivePointer,
    pendingConfirmation,
    aimSkydivePointer,
    loadVoiceSettings,
    saveVoiceSettings,
    toggleVoiceHud,
    toggleVoiceListening,
    stopListening,
    emergencyStopVoice,
    stopSpeaking,
    dispatchVoiceOrTextCommand,
    submitManualVoiceInput,
    confirmPendingAction,
    cancelPendingAction
  }
}
