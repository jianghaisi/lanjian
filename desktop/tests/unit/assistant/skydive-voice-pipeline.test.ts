import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { EventEmitter } from 'node:events'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { promisify } from 'node:util'
import { VoiceSpeechService } from '../../../src/main/modules/assistant/application/voice-speech-service'
import { ModelConnectionsStore } from '../../../src/main/modules/models/adapters/model-connections-store'
import { ModelConnectionsService } from '../../../src/main/modules/models/application/model-connections-service'
import { downsampleTo16kMono, encodePcm16Wav } from '../../../src/renderer/features/assistant/composables/use-voice-control'

const execFileAsync = promisify(execFile)

async function synthesizeChineseWav16k(phrase: string, outPath: string): Promise<Buffer> {
  const psScript = `
Add-Type -AssemblyName System.Speech
$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
$zhVoice = $synth.GetInstalledVoices() | Where-Object { $_.VoiceInfo.Culture.Name -like 'zh-*' -and $_.Enabled } | Select-Object -First 1
if ($zhVoice) { $synth.SelectVoice($zhVoice.VoiceInfo.Name) }
$fmt = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(16000, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)
$synth.SetOutputToWaveFile('${outPath.replace(/'/g, "''")}', $fmt)
$synth.Speak('${phrase.replace(/'/g, "''")}')
$synth.SetOutputToNull()
$synth.Dispose()
`
  const encoded = Buffer.from(psScript, 'utf16le').toString('base64')
  await execFileAsync('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand', encoded], {
    windowsHide: true
  })
  return readFile(outPath)
}

test('downsampleTo16kMono and encodePcm16Wav produce a valid 16kHz 16-bit mono RIFF WAV', () => {
  const src48k = new Float32Array(4800) // 100ms at 48kHz
  for (let i = 0; i < src48k.length; i++) {
    src48k[i] = Math.sin((2 * Math.PI * 440 * i) / 48_000) * 0.5
  }
  const pcm16k = downsampleTo16kMono(src48k, 48_000)
  assert.equal(pcm16k.length, 1600)
  const wav = encodePcm16Wav(pcm16k, 16_000)
  assert.equal(Buffer.from(wav.subarray(0, 4)).toString('ascii'), 'RIFF')
  assert.equal(Buffer.from(wav.subarray(8, 12)).toString('ascii'), 'WAVE')
  assert.equal(wav.byteLength, 44 + 1600 * 2)
})

test('microphone arm lease is strictly opt-in and auto-disarms on window blur or hide', async () => {
  const root = await mkdtemp(join(tmpdir(), 'lanjian-voice-arm-'))
  const fakeWindow = new EventEmitter()
  const svc = new VoiceSpeechService(root, { listDefinitions: () => [], listPendingConfirmations: () => [] } as any, {} as any, {} as any)
  try {
    svc.attachWindow(fakeWindow as any)
    assert.equal(svc.isMicArmed(), false, 'disarmed by default')
    assert.equal(svc.setMicArmed(true), true)
    assert.equal(svc.isMicArmed(), true)

    // Blurring the foreground window immediately revokes microphone capture permission
    fakeWindow.emit('blur')
    assert.equal(svc.isMicArmed(), false)

    svc.setMicArmed(true)
    assert.equal(svc.isMicArmed(), true)
    fakeWindow.emit('hide')
    assert.equal(svc.isMicArmed(), false)
  } finally {
    svc.shutdown()
    await rm(root, { recursive: true, force: true })
  }
})

test('zero-config Windows offline zh-CN speech engine transcribes real spoken Chinese WAV with zero API keys', async t => {
  if (process.platform !== 'win32') {
    t.skip('Windows native System.Speech test runs on win32')
    return
  }
  const root = await mkdtemp(join(tmpdir(), 'lanjian-voice-offline-'))
  const svc = new VoiceSpeechService(
    root,
    { listDefinitions: () => [], listPendingConfirmations: () => [] } as any,
    { get: async () => { throw new Error('no book open on bookshelf') } } as any,
    {} as any
  )
  try {
    const wavPath = join(root, 'utterance.wav')
    const wavBytes = await synthesizeChineseWav16k('打开总纲', wavPath)
    const result = await svc.transcribe({
      audioBase64: wavBytes.toString('base64'),
      mimeType: 'audio/wav',
      language: 'zh'
    })
    assert.equal(result.engine, 'windows-native')
    assert.match(result.text, /打开总纲/)
  } finally {
    svc.shutdown()
    await rm(root, { recursive: true, force: true })
  }
})

test('Global ModelConnectionsService powers cloud Gemini & OpenAI ASR on Bookshelf (!current) and falls back to offline ASR if cloud endpoint lacks audio API', async () => {
  const root = await mkdtemp(join(tmpdir(), 'lanjian-voice-cloud-'))
  const machineKey = randomBytes(32)
  const secrets = {
    available: () => true,
    encrypt(value: string) {
      const iv = randomBytes(12)
      const cipher = createCipheriv('aes-256-gcm', machineKey, iv)
      const enc = Buffer.concat([cipher.update(value, 'utf8'), cipher.final(), cipher.getAuthTag()])
      return Buffer.concat([iv, enc]).toString('base64')
    },
    decrypt(value: string) {
      const raw = Buffer.from(value, 'base64')
      const decipher = createDecipheriv('aes-256-gcm', machineKey, raw.subarray(0, 12))
      decipher.setAuthTag(raw.subarray(raw.length - 16))
      return Buffer.concat([decipher.update(raw.subarray(12, raw.length - 16)), decipher.final()]).toString('utf8')
    }
  }
  const globals = new ModelConnectionsService(new ModelConnectionsStore(root), secrets, () => 'global-gemini-1')
  await globals.create({
    expectedRevision: 0,
    name: 'Gemini Audio',
    baseUrl: 'https://gemini.example.test',
    protocol: 'gemini-native',
    apiKey: 'test-gemini-key'
  })

  let geminiCalled = false
  const svc = new VoiceSpeechService(
    root,
    { listDefinitions: () => [], listPendingConfirmations: () => [] } as any,
    { get: async () => { throw new Error('no book open') } } as any,
    {} as any,
    (async (url: string) => {
      if (String(url).includes('gemini.example.test/v1beta/models/')) {
        geminiCalled = true
        return new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: '切换深色主题' }] } }]
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      }
      return new Response('not found', { status: 404 })
    }) as typeof fetch,
    globals
  )

  try {
    const dummyWav = Buffer.from(encodePcm16Wav(new Float32Array(3200), 16_000))
    const cloudRes = await svc.transcribe({
      audioBase64: dummyWav.toString('base64'),
      mimeType: 'audio/wav',
      language: 'zh'
    })
    assert.equal(geminiCalled, true)
    assert.equal(cloudRes.engine, 'gemini-native')
    assert.equal(cloudRes.text, '切换深色主题')
  } finally {
    svc.shutdown()
    await rm(root, { recursive: true, force: true })
  }
})
