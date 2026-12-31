import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdir, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { AppError } from '../../../core/errors/app-error'

type PendingRequest = {
  resolve: (text: string) => void
  reject: (err: Error) => void
  timer: ReturnType<typeof setTimeout>
}

const POWERSHELL_ASR_WORKER = `
[Console]::InputEncoding = [System.Text.Encoding]::UTF8
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Speech

$installed = [System.Speech.Recognition.SpeechRecognitionEngine]::InstalledRecognizers()
$chosen = $installed | Where-Object { $_.Culture.Name -like 'zh-*' } | Select-Object -First 1
if (-not $chosen) {
  $chosen = $installed | Select-Object -First 1
}
if (-not $chosen) {
  Write-Output '{"id":"__boot__","ok":false,"error":"NO_RECOGNIZER"}'
  exit 0
}

$engine = New-Object System.Speech.Recognition.SpeechRecognitionEngine($chosen.Id)

[string[]]$commands = @(
  '打开总纲', '查看总纲', '分屏对照总纲', '打开作品定义', '打开世界观', '打开人物设定', '打开角色设定',
  '打开境界', '打开力量体系', '打开金手指', '打开系统模板', '打开灵感便签', '打开自备资料', '打开联网采风',
  '打开纪事', '打开时间线', '打开地图', '返回书架', '回到书架', '打开书架', '查看书架',
  '打开设置', '进入设置', '打开插件市场', '打开扩展市场', '打开模型超市', '打开模型商店', '打开本地模型',
  '打开语音设置', '向右分屏', '开启分屏', '关闭分屏', '取消分屏',
  '收起侧边栏', '打开侧边栏', '隐藏侧栏', '显示侧栏', '打开底部面板', '收起底部面板', '打开审校面板',
  '开启专注模式', '退出专注模式',
  '切换深色主题', '切换浅色主题', '切换宣纸主题', '切换墨夜主题',
  '新建一章', '创建一章', '添加新章', '新建一卷', '创建一卷',
  '检查当前正文', '检查正文', '审校当前正文', '立即备份', '备份作品', '更新本地模型', '切换国内镜像',
  '确认', '确定', '确认执行', '同意', '取消', '不要', '算了',
  '打开第一卷', '打开第二卷', '打开第三卷', '打开第四卷', '打开第五卷',
  '打开第一章', '打开第二章', '打开第三章', '打开第四章', '打开第五章', '打开第六章', '打开第七章', '打开第八章', '打开第九章', '打开第十章',
  '分屏对照第一章章纲', '分屏对照第二章章纲', '分屏对照第三章章纲'
)
$choices = New-Object System.Speech.Recognition.Choices
$choices.Add($commands)
$gb = New-Object System.Speech.Recognition.GrammarBuilder
$gb.Culture = $chosen.Culture
$gb.Append($choices)
$cmdGrammar = New-Object System.Speech.Recognition.Grammar($gb)
$cmdGrammar.Name = 'LanjianCommands'
$cmdGrammar.Priority = 10
$cmdGrammar.Weight = 1.0
$engine.LoadGrammar($cmdGrammar)

try {
  $dictation = New-Object System.Speech.Recognition.DictationGrammar
  $dictation.Name = 'FreeDictation'
  $dictation.Priority = 1
  $dictation.Weight = 0.72
  $engine.LoadGrammar($dictation)
} catch {
  # Command grammar remains active even if dictation pack is absent
}

Write-Output ('{"id":"__boot__","ok":true,"culture":"' + $chosen.Culture.Name + '"}')

while (($line = [Console]::ReadLine()) -ne $null) {
  if ([string]::IsNullOrWhiteSpace($line)) { continue }
  $reqId = ''
  try {
    $req = $line | ConvertFrom-Json
    $reqId = [string]$req.id
    if ($req.cmd -eq 'quit') { break }
    $wavPath = [string]$req.wav
    if (-not (Test-Path -LiteralPath $wavPath)) {
      $out = @{ id = $reqId; ok = $false; error = 'WAV_MISSING' } | ConvertTo-Json -Compress
      Write-Output $out
      continue
    }
    $engine.SetInputToWaveFile($wavPath)
    $segments = New-Object System.Collections.Generic.List[string]
    while ($true) {
      $res = $engine.Recognize()
      if ($null -eq $res) { break }
      if (-not [string]::IsNullOrWhiteSpace($res.Text)) {
        $segments.Add($res.Text.Trim())
      }
      if ($segments.Count -ge 6) { break }
    }
    $engine.SetInputToNull()
    $joined = ($segments -join '')
    $out = @{ id = $reqId; ok = $true; text = $joined } | ConvertTo-Json -Compress
    Write-Output $out
  } catch {
    try { $engine.SetInputToNull() } catch {}
    $msg = $_.Exception.Message
    $out = @{ id = $reqId; ok = $false; error = $msg } | ConvertTo-Json -Compress
    Write-Output $out
  }
}
$engine.Dispose()
`

/**
 * Warm persistent Windows native offline speech-to-text worker (`System.Speech.Recognition`).
 * Zero API keys and zero internet required; recognizes 16kHz PCM WAV in ~60-150ms once booted.
 */
export class WindowsNativeAsr {
  private child: ChildProcessWithoutNullStreams | null = null
  private bootPromise: Promise<void> | null = null
  private pending = new Map<string, PendingRequest>()
  private idleTimer: ReturnType<typeof setTimeout> | null = null
  private tempDirPromise: Promise<string> | null = null

  private ensureTempDir(): Promise<string> {
    if (!this.tempDirPromise) {
      const dir = join(tmpdir(), 'lanjian-skydive-wav')
      this.tempDirPromise = mkdir(dir, { recursive: true }).then(() => dir)
    }
    return this.tempDirPromise
  }

  private scheduleIdleShutdown(): void {
    if (this.idleTimer) clearTimeout(this.idleTimer)
    this.idleTimer = setTimeout(() => {
      if (this.pending.size === 0) {
        this.shutdown()
      }
    }, 180_000)
    this.idleTimer.unref?.()
  }

  private ensureBooted(): Promise<void> {
    if (process.platform !== 'win32') {
      return Promise.reject(
        new AppError('FEATURE_UNAVAILABLE', '本机离线语音引擎仅支持 Windows 平台，请配置 OpenAI 兼容或 Gemini 语音接口。', {
          recoverable: true
        })
      )
    }
    if (this.bootPromise && this.child && !this.child.killed) {
      return this.bootPromise
    }

    this.bootPromise = new Promise<void>((resolve, reject) => {
      const encoded = Buffer.from(POWERSHELL_ASR_WORKER, 'utf16le').toString('base64')
      const proc = spawn('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand', encoded], {
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'pipe']
      })
      this.child = proc

      let booted = false
      const bootTimer = setTimeout(() => {
        if (!booted) {
          this.shutdown()
          reject(new AppError('FEATURE_UNAVAILABLE', '启动 Windows 本机离线语音引擎超时。', { recoverable: true }))
        }
      }, 10_000)

      const rl = createInterface({ input: proc.stdout })
      rl.on('line', raw => {
        const trimmed = raw.trim()
        if (!trimmed.startsWith('{')) return
        let msg: { id?: string; ok?: boolean; text?: string; error?: string }
        try {
          msg = JSON.parse(trimmed)
        } catch {
          return
        }
        if (msg.id === '__boot__') {
          clearTimeout(bootTimer)
          if (msg.ok) {
            booted = true
            resolve()
          } else {
            this.shutdown()
            reject(
              new AppError(
                'FEATURE_UNAVAILABLE',
                '当前 Windows 未安装离线语音识别语言包（可在系统设置 → 时间和语言 → 语音中启用中文语音识别，或配置云端 API）。',
                { recoverable: true }
              )
            )
          }
          return
        }
        if (!msg.id) return
        const req = this.pending.get(msg.id)
        if (!req) return
        clearTimeout(req.timer)
        this.pending.delete(msg.id)
        if (msg.ok) {
          req.resolve(typeof msg.text === 'string' ? msg.text.trim() : '')
        } else {
          req.reject(new AppError('FEATURE_UNAVAILABLE', `本机语音识别失败：${msg.error || '未知音频格式'}`, { recoverable: true }))
        }
      })

      proc.on('exit', () => {
        clearTimeout(bootTimer)
        this.child = null
        this.bootPromise = null
        if (!booted) {
          reject(new AppError('FEATURE_UNAVAILABLE', 'Windows 离线语音识别子进程意外退出。', { recoverable: true }))
        }
        for (const [, req] of this.pending) {
          clearTimeout(req.timer)
          req.reject(new AppError('FEATURE_UNAVAILABLE', '语音识别进程已关闭，请重试。', { recoverable: true }))
        }
        this.pending.clear()
      })

      proc.on('error', err => {
        clearTimeout(bootTimer)
        this.shutdown()
        reject(new AppError('FEATURE_UNAVAILABLE', `无法启动 Windows 语音服务：${err.message}`, { recoverable: true }))
      })
    })

    return this.bootPromise
  }

  /** Pre-warms the offline speech engine when user arms the microphone so utterance turnaround is <120ms. */
  warmUp(): void {
    if (process.platform !== 'win32') return
    this.scheduleIdleShutdown()
    void this.ensureBooted().catch(() => {})
  }

  async transcribeWav(wavBytes: Buffer): Promise<string> {
    if (wavBytes.byteLength < 48 || wavBytes.subarray(0, 4).toString('ascii') !== 'RIFF') {
      throw new AppError('VALIDATION_ERROR', '离线语音引擎需要标准 WAV PCM 音频流。', { recoverable: true })
    }
    await this.ensureBooted()
    this.scheduleIdleShutdown()

    const dir = await this.ensureTempDir()
    const id = randomUUID()
    const wavPath = join(dir, `${id}.wav`)
    await writeFile(wavPath, wavBytes)

    try {
      return await new Promise<string>((resolve, reject) => {
        if (!this.child || this.child.killed) {
          reject(new AppError('FEATURE_UNAVAILABLE', '离线语音引擎未就绪，请重试。', { recoverable: true }))
          return
        }
        const timer = setTimeout(() => {
          this.pending.delete(id)
          reject(new AppError('FEATURE_UNAVAILABLE', '本机离线语音识别超时，请靠近麦克风重试。', { recoverable: true }))
        }, 8_000)
        this.pending.set(id, { resolve, reject, timer })
        this.child.stdin.write(JSON.stringify({ id, wav: wavPath }) + '\n', 'utf8')
      })
    } finally {
      await unlink(wavPath).catch(() => {})
    }
  }

  shutdown(): void {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer)
      this.idleTimer = null
    }
    const proc = this.child
    this.child = null
    this.bootPromise = null
    if (proc && !proc.killed) {
      try {
        proc.stdin.write(JSON.stringify({ id: '__quit__', cmd: 'quit' }) + '\n')
      } catch {
        // Ignore broken pipe
      }
      try {
        proc.kill()
      } catch {
        // Ignore
      }
    }
  }
}
