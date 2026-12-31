<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import WorkbenchIcon from '../../ui/WorkbenchIcon.vue'
import { notificationStore } from '../../ui/feedback/notification-store'
import { useWorkspace } from '../workspace-context'
import type { LanjianToolDefinition, McpServerStatus } from '../../../contracts/mcp/tool-bus-contracts'
import type { VoiceEngineMode, VoiceSettings } from '../../../contracts/assistant/voice-contracts'

const workspace = useWorkspace()
const { desktop, ai, oneOffGlobalConnections, saveVoiceSettings, toggleVoiceHud, refreshMcpStatusBadge } = workspace
const desktopApi = computed(() => (desktop && 'value' in desktop ? desktop.value : desktop))

const mcpStatus = ref<McpServerStatus | null>(null)
const tools = ref<LanjianToolDefinition[]>([])
const busy = ref(false)
const showToolsDrawer = ref(false)
const draftVoice = ref<VoiceSettings>({
  enabled: true,
  engine: 'auto',
  connectionId: '',
  sttModel: 'whisper-1',
  ttsModel: 'tts-1',
  ttsVoice: 'alloy',
  speakReplies: true,
  continuousMode: false,
  shortcut: 'Ctrl+Shift+V'
})

const cloudAudioConnections = computed(() => {
  const globals = (oneOffGlobalConnections?.value ?? []).filter(
    (c: any) => c.enabled && (c.protocol === 'openai-compatible' || c.protocol === 'gemini-native')
  )
  if (globals.length) return globals
  return (ai.value?.connections ?? []).filter((c: any) => c.kind !== 'local')
})

async function loadMcpAndVoice() {
  const api = desktopApi.value
  if (!api?.mcp) return
  try {
    const [status, toolList, vSettings] = await Promise.all([
      api.mcp.status(),
      api.toolBus.list(),
      api.voice.getSettings()
    ])
    mcpStatus.value = status
    tools.value = toolList
    draftVoice.value = { ...vSettings }
  } catch {
    // Ignore in hosted fallback
  }
}

async function toggleMcpEnabled() {
  const currentStatus = mcpStatus.value
  const api = desktopApi.value
  if (!currentStatus || !api?.mcp || busy.value) return
  busy.value = true
  try {
    const updated = await api.mcp.updateConfig({
      enabled: !currentStatus.enabled,
      preferredPort: currentStatus.port
    })
    mcpStatus.value = updated
    await refreshMcpStatusBadge?.()
    notificationStore.success(updated.running ? `MCP 本地服务已启动 (${updated.url})` : 'MCP 本地服务已停用')
  } catch (err) {
    notificationStore.error(err instanceof Error ? err.message : '更新 MCP 状态失败')
  } finally {
    busy.value = false
  }
}

async function rotateMcpToken() {
  const api = desktopApi.value
  if (!api?.mcp || busy.value) return
  busy.value = true
  try {
    mcpStatus.value = await api.mcp.rotateToken()
    notificationStore.success('已生成新的本地 MCP Bearer 鉴权令牌')
  } catch (err) {
    notificationStore.error(err instanceof Error ? err.message : '轮换令牌失败')
  } finally {
    busy.value = false
  }
}

async function copySnippet(kind: 'stdio' | 'http') {
  if (!mcpStatus.value) return
  const text = kind === 'stdio' ? mcpStatus.value.clientConfigSnippets.stdioJson : mcpStatus.value.clientConfigSnippets.httpJson
  try {
    await navigator.clipboard.writeText(text)
    notificationStore.success(kind === 'stdio' ? '已复制 stdio 模式 MCP 客户端配置 JSON' : '已复制 Streamable HTTP 模式 MCP 配置 JSON')
  } catch {
    notificationStore.info('请手动选中下方配置代码块复制')
  }
}

async function handleSaveVoice() {
  if (busy.value) return
  busy.value = true
  try {
    const saved = await saveVoiceSettings({ ...draftVoice.value })
    if (saved) draftVoice.value = { ...saved }
    notificationStore.success('Skydive 语音操控设置已保存')
  } catch (err) {
    notificationStore.error(err instanceof Error ? err.message : '保存语音设置失败')
  } finally {
    busy.value = false
  }
}

onMounted(() => {
  void loadMcpAndVoice()
})
</script>

<template>
  <!-- 1. Full-Project Tool Bus & Dual-Channel MCP Server Section -->
  <section class="settings-section settings-page-section mcp-voice-section" data-testid="settings-page-mcp-voice">
    <header class="mcp-section-header">
      <div>
        <b>全项目 Tool 总线与标准 MCP 协议服务</b>
        <small>
          将书架、作品定义、全树 `.md` 文档读写修补、卷章管理、按需正文审校、模型/插件及工作台 UI 控制统一暴露为标准 MCP 工具与资源（仅绑定 `127.0.0.1` + Bearer 鉴权 + 覆写确认门禁）。
        </small>
      </div>
      <span v-if="mcpStatus" class="mcp-status-badge" :class="{ active: mcpStatus.running }" data-testid="mcp-running-badge">
        {{ mcpStatus.running ? `运行中 · 127.0.0.1:${mcpStatus.port}` : '已停用' }}
      </span>
    </header>

    <div v-if="mcpStatus" class="mcp-overview-card">
      <div class="mcp-metrics-row">
        <div class="mcp-metric">
          <span>已注册全项目 Tool</span>
          <b>{{ mcpStatus.toolCount }} 项</b>
        </div>
        <div class="mcp-metric">
          <span>动态暴露 `.md` 资源</span>
          <b>{{ mcpStatus.resourceCount }} 份</b>
        </div>
        <div class="mcp-metric wide">
          <span>本地 HTTP 端点</span>
          <code>{{ mcpStatus.url }}</code>
        </div>
      </div>

      <div class="mcp-actions-row">
        <button type="button" class="mcp-btn" :disabled="busy" data-testid="mcp-toggle-btn" @click="toggleMcpEnabled">
          <WorkbenchIcon :name="mcpStatus.enabled ? 'close' : 'check'" :size="13" />
          <span>{{ mcpStatus.enabled ? '停用本地 MCP 服务' : '启用本地 MCP 服务' }}</span>
        </button>
        <button type="button" class="mcp-btn" :disabled="busy" data-testid="mcp-copy-stdio" @click="copySnippet('stdio')">
          <WorkbenchIcon name="copy" :size="13" />
          <span>复制 stdio 配置 JSON（推荐）</span>
        </button>
        <button type="button" class="mcp-btn" :disabled="busy" data-testid="mcp-copy-http" @click="copySnippet('http')">
          <WorkbenchIcon name="copy" :size="13" />
          <span>复制 HTTP 配置 JSON</span>
        </button>
        <button type="button" class="mcp-btn" :disabled="busy" data-testid="mcp-rotate-token" @click="rotateMcpToken">
          <WorkbenchIcon name="refresh" :size="13" />
          <span>轮换鉴权令牌</span>
        </button>
        <button type="button" class="mcp-btn" data-testid="mcp-toggle-tools-list" @click="showToolsDrawer = !showToolsDrawer">
          <WorkbenchIcon name="command" :size="13" />
          <span>{{ showToolsDrawer ? '收起工具清单' : `查看全部 ${tools.length} 个工具` }}</span>
        </button>
      </div>

      <details class="mcp-snippet-details">
        <summary>展开查看 Claude Code / Cursor / Antigravity / Codex 标准接入片段</summary>
        <pre data-testid="mcp-stdio-snippet">{{ mcpStatus.clientConfigSnippets.stdioJson }}</pre>
      </details>

      <div v-if="showToolsDrawer" class="mcp-tools-catalog" data-testid="mcp-tools-catalog">
        <article v-for="t in tools" :key="t.name" class="mcp-tool-item">
          <div>
            <code>{{ t.name }}</code>
            <span class="mcp-tier-tag" :data-tier="t.safetyTier">
              {{ t.safetyTier === 'gated' ? '二级门禁' : '直连瞬时' }}
            </span>
          </div>
          <b>{{ t.title }}</b>
          <small>{{ t.description }}</small>
        </article>
      </div>
    </div>

    <!-- 2. Skydive Real-Time Voice Control Settings -->
    <div class="mcp-voice-divider" />
    <header class="mcp-section-header">
      <div>
        <b>Open-Skydive 实时 AI 语音操控（`Ctrl+Shift+V` · `Esc` 秒级急停）</b>
        <small>内置 16kHz 自适应 VAD 自动断句（说完停顿即执行）、蓝色目标预瞄高亮与可折叠随行胶囊；支持云端高精识别与零配置 Windows 本机离线中文识别双保险。</small>
      </div>
      <button type="button" class="mcp-btn primary" data-testid="settings-launch-skydive" @click="toggleVoiceHud(true)">
        <WorkbenchIcon name="mic" :size="13" />
        <span>唤醒 Skydive 语音胶囊</span>
      </button>
    </header>

    <form class="mcp-voice-form" @submit.prevent="handleSaveVoice">
      <label>
        <span>语音识别引擎 (ASR)</span>
        <select v-model="draftVoice.engine" data-testid="voice-engine-select">
          <option value="auto">自动双引擎（已配云端接口优先 · Windows 本机离线中文兜底）</option>
          <option value="local-system">仅使用 Windows 本机离线中文语音识别（零配置 · 免联网）</option>
          <option value="openai-compatible">OpenAI 兼容语音接口 (Whisper / 硅基 SenseVoice / Groq)</option>
          <option value="gemini-native">Gemini 原生多模态音频直传转写</option>
        </select>
      </label>

      <label>
        <span>指定云端全局 API 接口</span>
        <select v-model="draftVoice.connectionId" data-testid="voice-connection-select">
          <option value="">自动选用当前已启用全局接口</option>
          <option v-for="conn in cloudAudioConnections" :key="conn.id" :value="conn.id">
            {{ conn.name }} ({{ conn.protocol || conn.kind || conn.id }})
          </option>
        </select>
      </label>

      <label>
        <span>云端语音转写模型名 (STT)</span>
        <input v-model="draftVoice.sttModel" type="text" placeholder="whisper-1 / FunAudioLLM/SenseVoiceSmall / gemini-2.5-flash" data-testid="voice-stt-model">
      </label>

      <label>
        <span>语音播报模型与音色 (TTS)</span>
        <div class="mcp-inline-pair">
          <input v-model="draftVoice.ttsModel" type="text" placeholder="tts-1">
          <input v-model="draftVoice.ttsVoice" type="text" placeholder="alloy">
        </div>
      </label>

      <div class="mcp-switches-row">
        <label class="mcp-checkbox">
          <input v-model="draftVoice.speakReplies" type="checkbox" data-testid="voice-speak-replies">
          <span>执行完语音操作后自动播报简短结果反馈</span>
        </label>
        <label class="mcp-checkbox">
          <input v-model="draftVoice.continuousMode" type="checkbox" data-testid="voice-continuous-mode">
          <span>启用免提连续语音监听模式</span>
        </label>
      </div>

      <div class="mcp-form-footer">
        <small>在应用内也可以直接通过 `window.lanjianTools.invoke(toolName, args)` 快速调用任意项目能力。</small>
        <button type="submit" class="mcp-btn primary" :disabled="busy" data-testid="voice-save-btn">
          <WorkbenchIcon name="check" :size="13" />
          <span>保存语音操控设置</span>
        </button>
      </div>
    </form>
  </section>
</template>

<style scoped>
.mcp-voice-section {
  display: grid;
  gap: 0.75rem;
}
.mcp-section-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
}
.mcp-status-badge {
  padding: 0.15rem 0.625rem;
  border-radius: 999px;
  border: 1px solid var(--vsc-border, var(--line));
  font: 500 var(--form-help, 0.75rem) / 1.35 var(--sans);
  color: var(--vsc-fg-muted, var(--muted));
}
.mcp-status-badge.active {
  border-color: color-mix(in srgb, var(--jade) 35%, var(--line));
  background: color-mix(in srgb, var(--jade) 10%, transparent);
  color: var(--jade);
  font-weight: 600;
}
.mcp-overview-card {
  display: grid;
  gap: 0.75rem;
  padding: 0.875rem 1rem;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: var(--radius-panel, 0.375rem);
  background: var(--vsc-bg-sidebar, var(--surface-raised));
}
.mcp-metrics-row {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(9.5rem, 1fr));
  gap: 0.625rem;
}
.mcp-metric {
  padding: 0.5rem 0.625rem;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: var(--radius-control, 0.25rem);
  background: var(--vsc-bg-editor, var(--surface));
  display: grid;
  gap: 0.2rem;
}
.mcp-metric span {
  font: 400 var(--form-help, 0.75rem) / 1.4 var(--sans);
  color: var(--vsc-fg-muted, var(--muted));
}
.mcp-metric b,
.mcp-metric code {
  font-size: var(--form-text, 0.8125rem);
  overflow-wrap: anywhere;
}
.mcp-actions-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}
.mcp-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
  min-height: var(--form-control-height, 2rem);
  padding: 0 0.75rem;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: var(--radius-control, 0.25rem);
  background: var(--vsc-bg-editor, var(--surface));
  color: var(--vsc-fg, var(--ink));
  font: 500 var(--form-text, 0.8125rem) / 1.3 var(--sans);
  cursor: pointer;
}
.mcp-btn:hover:not(:disabled) {
  border-color: var(--jade);
  color: var(--jade);
}
.mcp-btn.primary {
  background: var(--jade);
  border-color: var(--jade);
  color: var(--color-surface);
}
.mcp-btn.primary:hover:not(:disabled) {
  background: var(--jade-deep, var(--jade));
  color: var(--color-surface);
}
.mcp-snippet-details summary {
  cursor: pointer;
  font: 500 var(--form-help, 0.75rem) / 1.45 var(--sans);
  color: var(--jade);
}
.mcp-snippet-details pre {
  margin: 0.5rem 0 0;
  padding: 0.625rem 0.75rem;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: var(--radius-control, 0.25rem);
  background: var(--vsc-bg-editor, var(--surface));
  font-size: var(--form-help, 0.75rem);
  overflow-x: auto;
}
.mcp-tools-catalog {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 16rem), 1fr));
  gap: 0.5rem;
  max-height: 20rem;
  overflow-y: auto;
  padding-top: 0.25rem;
}
.mcp-tool-item {
  padding: 0.5rem 0.625rem;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: var(--radius-control, 0.25rem);
  background: var(--vsc-bg-editor, var(--surface));
  display: grid;
  gap: 0.2rem;
}
.mcp-tool-item > div {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.375rem;
}
.mcp-tool-item code {
  font-size: var(--form-help, 0.75rem);
  color: var(--jade);
}
.mcp-tier-tag {
  font: 500 var(--form-help, 0.75rem) / 1.3 var(--sans);
  padding: 0.08rem 0.4rem;
  border-radius: 999px;
  border: 1px solid var(--vsc-border, var(--line));
  color: var(--vsc-fg-muted, var(--muted));
}
.mcp-tier-tag[data-tier='gated'] {
  border-color: color-mix(in srgb, var(--jade) 45%, var(--line));
  color: var(--vsc-fg, var(--ink));
}
.mcp-tool-item b {
  font: 600 var(--form-text, 0.8125rem) / 1.35 var(--sans);
}
.mcp-tool-item small {
  font: 400 var(--form-help, 0.75rem) / 1.45 var(--sans);
  color: var(--vsc-fg-muted, var(--muted));
}
.mcp-voice-divider {
  height: 1px;
  background: var(--vsc-border, var(--line));
  margin: 0.25rem 0;
}
.mcp-voice-form {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.75rem;
}
.mcp-voice-form > label {
  display: grid;
  gap: 0.3rem;
  font: 500 var(--form-text, 0.8125rem) / 1.4 var(--sans);
  color: var(--vsc-fg, var(--ink));
}
.mcp-voice-form select,
.mcp-voice-form input[type='text'] {
  min-height: var(--form-control-height, 2rem);
  padding: 0 0.625rem;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: var(--radius-control, 0.25rem);
  background: var(--vsc-bg-input, var(--surface));
  color: var(--vsc-fg, var(--ink));
  font: 400 var(--form-text, 0.8125rem) / 1.4 var(--sans);
}
.mcp-inline-pair {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.5rem;
}
.mcp-switches-row,
.mcp-form-footer {
  grid-column: 1 / -1;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
}
.mcp-checkbox {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  font: 400 var(--form-text, 0.8125rem) / 1.4 var(--sans);
  color: var(--vsc-fg, var(--ink));
}
.mcp-form-footer small {
  color: var(--vsc-fg-muted, var(--muted));
  font: 400 var(--form-help, 0.75rem) / 1.5 var(--sans);
}
@media (max-width: 720px) {
  .mcp-voice-form {
    grid-template-columns: 1fr;
  }
}
</style>
