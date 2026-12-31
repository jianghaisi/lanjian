<script setup lang="ts">
import { computed } from 'vue'
import WorkbenchIcon from '../../../ui/WorkbenchIcon.vue'
import { useWorkspace } from '../../../app/workspace-context'

const workspace = useWorkspace()
const {
  current,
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
  toggleVoiceHud,
  toggleVoiceListening,
  emergencyStopVoice,
  stopSpeaking,
  dispatchVoiceOrTextCommand,
  submitManualVoiceInput,
  confirmPendingAction,
  cancelPendingAction,
  executeUiAction
} = workspace

const quickPrompts = computed(() =>
  current.value
    ? ['打开总纲', '新建一章', '向右分屏', '检查当前正文', '打开模型商店']
    : ['查看书架', '打开设置', '打开模型商店', '打开插件市场', '切换深色主题']
)

const waveBars = computed(() => {
  const base = voiceListening.value
    ? Math.max(voiceVadSpeaking?.value ? 0.36 : 0.16, Number(voiceAudioLevel.value || 0.2))
    : voiceSpeaking.value
      ? 0.42
      : 0.1
  return Array.from({ length: 14 }, (_, idx) => {
    const wave = Math.sin((idx + 1) * 0.88) * 0.38 + 0.65
    return Math.round(Math.min(22, Math.max(3, base * wave * 22)))
  })
})

const statusLabel = computed(() => {
  if (voiceProcessing.value) return '正在识别与执行…'
  if (voiceSpeaking.value) return '正在播报…'
  if (voiceListening.value && voiceVadSpeaking?.value) return '检测到人声 · 停顿即执行'
  if (voiceListening.value) return voiceSettings.value.continuousMode ? '免提聆听中' : '正在聆听'
  return 'Skydive 待命'
})

const engineTag = computed(() => {
  if (voiceLastEngine?.value === 'windows-native') return '本机离线中文 ASR'
  if (voiceLastEngine?.value === 'gemini-native') return 'Gemini 音频转写'
  if (voiceLastEngine?.value === 'openai-compatible') return '云端 Whisper/ASR'
  if (voiceSettings.value.engine === 'local-system' || voiceSettings.value.engine === 'web-speech') return '本机离线中文 ASR'
  return '自动双引擎 (云端/本机离线)'
})

function toggleSpeakReplies() {
  void workspace.saveVoiceSettings?.({
    ...voiceSettings.value,
    speakReplies: !voiceSettings.value.speakReplies
  })
}

function toggleContinuousVad() {
  void workspace.saveVoiceSettings?.({
    ...voiceSettings.value,
    continuousMode: !voiceSettings.value.continuousMode
  })
}

function openVoiceSettings() {
  void executeUiAction?.({ action: 'layout-control', target: 'settings', section: 'advanced' })
}
</script>

<template>
  <Teleport to="body">
    <!-- Open-Skydive "The Pointer": Blue Virtual Pointer & Pulsing Target Highlight Frame -->
    <div
      v-if="skydivePointer?.visible"
      class="skydive-pointer-layer"
      aria-hidden="true"
      data-testid="skydive-target-pointer"
    >
      <div
        class="skydive-target-ring"
        :style="{
          top: `${skydivePointer.top}px`,
          left: `${skydivePointer.left}px`,
          width: `${skydivePointer.width}px`,
          height: `${skydivePointer.height}px`
        }"
      />
      <div
        class="skydive-blue-cursor"
        :style="{
          transform: `translate3d(${skydivePointer.x}px, ${skydivePointer.y}px, 0)`
        }"
      >
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden="true">
          <path
            d="M4.5 3.5L19.5 11.2L12.2 13.4L9.8 20.5L4.5 3.5Z"
            fill="#007acc"
            stroke="#ffffff"
            stroke-width="1.6"
            stroke-linejoin="round"
          />
        </svg>
        <span class="skydive-cursor-badge">{{ skydivePointer.label }}</span>
      </div>
    </div>

    <!-- Open-Skydive "The Capsule": Floating Agent Island & Full-Duplex Voice Console -->
    <aside
      v-if="voiceHudOpen"
      class="skydive-hud"
      :class="{
        'is-collapsed': voiceCapsuleCollapsed && !pendingConfirmation,
        'is-listening': voiceListening,
        'is-speaking-vad': voiceVadSpeaking,
        'is-processing': voiceProcessing
      }"
      role="region"
      aria-label="Skydive 实时语音项目操控台"
      data-testid="skydive-voice-hud"
    >
      <!-- Top Capsule Bar: Always visible in both Compact Capsule & Expanded Console modes -->
      <header class="skydive-hud-top">
        <button
          type="button"
          class="skydive-mic-orb"
          :class="{ active: voiceListening, vad: voiceVadSpeaking }"
          :title="voiceListening ? '点击结束当前说话 (或按 Esc 急停)' : '点击开启麦克风直接说中文操控 (Ctrl+Shift+V)'"
          data-testid="skydive-mic-button"
          @click="toggleVoiceListening"
        >
          <WorkbenchIcon :name="voiceProcessing ? 'loader' : voiceListening ? 'radio' : 'mic'" :size="15" />
        </button>

        <div class="skydive-waveform" aria-hidden="true">
          <i v-for="(h, i) in waveBars" :key="i" :style="{ height: `${h}px` }" />
        </div>

        <div class="skydive-status-stack">
          <span class="skydive-state-label" data-testid="skydive-state-label">{{ statusLabel }}</span>
          <small class="skydive-engine-pill">{{ current ? `《${current.title}》` : '书架全局' }} · {{ engineTag }}</small>
        </div>

        <div class="skydive-top-actions">
          <button
            v-if="voiceListening || voiceProcessing || voiceSpeaking"
            type="button"
            class="skydive-esc-pill"
            title="立即中断监听、播报与当前动作 (Esc)"
            data-testid="skydive-esc-stop"
            @click="emergencyStopVoice"
          >
            <span>Esc 急停</span>
          </button>

          <button
            type="button"
            class="skydive-icon-btn"
            :class="{ active: voiceSettings.continuousMode }"
            :title="voiceSettings.continuousMode ? '免提连续 VAD 已开启（说完停顿自动执行，点击切换单句模式）' : '单句模式（点击开启免提连续对话）'"
            data-testid="skydive-vad-toggle"
            @click="toggleContinuousVad"
          >
            <WorkbenchIcon name="radio" :size="13" />
          </button>

          <button
            type="button"
            class="skydive-icon-btn"
            :title="voiceSettings.speakReplies ? '语音播报已开启（点击静音）' : '语音播报已静音（点击开启）'"
            data-testid="skydive-tts-toggle"
            @click="voiceSpeaking ? stopSpeaking() : toggleSpeakReplies()"
          >
            <WorkbenchIcon :name="voiceSettings.speakReplies ? 'volume' : 'volume-off'" :size="13" />
          </button>

          <button
            type="button"
            class="skydive-icon-btn"
            :title="voiceCapsuleCollapsed ? '展开语音操控台' : '收起为迷你随行胶囊'"
            data-testid="skydive-capsule-toggle"
            @click="voiceCapsuleCollapsed = !voiceCapsuleCollapsed"
          >
            <WorkbenchIcon :name="voiceCapsuleCollapsed ? 'chevron-up' : 'chevron-down'" :size="13" />
          </button>

          <button
            type="button"
            class="skydive-icon-btn"
            title="语音与 MCP 协议设置"
            data-testid="skydive-open-settings"
            @click="openVoiceSettings"
          >
            <WorkbenchIcon name="settings" :size="13" />
          </button>

          <button
            type="button"
            class="skydive-icon-btn"
            aria-label="关闭语音操控台"
            data-testid="skydive-close-btn"
            @click="toggleVoiceHud(false)"
          >
            <WorkbenchIcon name="close" :size="14" />
          </button>
        </div>
      </header>

      <!-- Expanded Body (hidden when shrunk into sleek Capsule, unless a safety confirmation gate is pending) -->
      <template v-if="!voiceCapsuleCollapsed || pendingConfirmation">
        <div class="skydive-transcript-box">
          <p v-if="voiceLiveTranscript" class="skydive-user-utterance" data-testid="skydive-transcript">
            <WorkbenchIcon name="mic" :size="12" />
            <span>{{ voiceLiveTranscript }}</span>
          </p>
          <p class="skydive-agent-reply" data-testid="skydive-reply">{{ voiceLastReply }}</p>
        </div>

        <div v-if="voiceRecentSteps.length" class="skydive-steps-row" data-testid="skydive-tool-steps">
          <span
            v-for="(step, idx) in voiceRecentSteps"
            :key="`${step.tool}-${idx}`"
            class="skydive-step-pill"
            :data-status="step.status"
            :title="step.summary"
          >
            <WorkbenchIcon
              :name="step.status === 'completed' ? 'check-circle' : step.status === 'confirmation-required' ? 'alert' : 'x-circle'"
              :size="11"
            />
            <b>{{ step.title }}</b>
          </span>
        </div>

        <div v-if="pendingConfirmation" class="skydive-confirm-gate" role="alert" data-testid="skydive-confirm-gate">
          <div class="skydive-confirm-copy">
            <b>
              <WorkbenchIcon name="lock" :size="12" />
              <span>待确认：{{ pendingConfirmation.summary }}</span>
            </b>
            <small>{{ pendingConfirmation.impact }}（可直接对着麦克风说“确认”或“取消”）</small>
          </div>
          <div class="skydive-confirm-btns">
            <button
              type="button"
              class="skydive-btn subtle"
              :disabled="voiceProcessing"
              data-testid="skydive-gate-cancel"
              @click="cancelPendingAction(pendingConfirmation.confirmToken)"
            >
              取消
            </button>
            <button
              type="button"
              class="skydive-btn primary"
              :disabled="voiceProcessing"
              data-testid="skydive-gate-confirm"
              @click="confirmPendingAction(pendingConfirmation.confirmToken)"
            >
              确认执行
            </button>
          </div>
        </div>

        <div class="skydive-quick-chips">
          <button
            v-for="chip in quickPrompts"
            :key="chip"
            type="button"
            class="skydive-chip"
            :disabled="voiceProcessing"
            @click="dispatchVoiceOrTextCommand(chip)"
          >
            {{ chip }}
          </button>
        </div>

        <form class="skydive-input-bar" @submit.prevent="submitManualVoiceInput">
          <input
            v-model="voiceManualInput"
            type="text"
            :disabled="voiceProcessing"
            placeholder="也可直接键入自然语言口令（如：打开世界观 / 分屏对照总纲 / 新建一章）…"
            aria-label="输入语音操控口令"
            data-testid="skydive-command-input"
          />
          <button
            type="submit"
            class="skydive-send-btn"
            :disabled="voiceProcessing || !voiceManualInput.trim()"
            data-testid="skydive-command-submit"
          >
            <WorkbenchIcon name="arrow-right" :size="13" />
            <span>执行</span>
          </button>
        </form>
      </template>
    </aside>
  </Teleport>
</template>

<style scoped>
.skydive-pointer-layer {
  position: fixed;
  inset: 0;
  z-index: 2200;
  pointer-events: none;
}
.skydive-target-ring {
  position: fixed;
  border: 2px solid #007acc;
  border-radius: 6px;
  background: rgba(0, 122, 204, 0.07);
  box-shadow: 0 0 0 3px rgba(0, 122, 204, 0.18);
  animation: skydive-ring-pulse 1.2s ease-out forwards;
}
.skydive-blue-cursor {
  position: fixed;
  top: 0;
  left: 0;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  transition: transform 220ms cubic-bezier(0.2, 0.85, 0.3, 1);
  filter: drop-shadow(0 3px 8px rgba(0, 0, 0, 0.35));
}
.skydive-cursor-badge {
  padding: 2px 8px;
  border-radius: 999px;
  background: #007acc;
  color: #ffffff;
  font: 600 11px/1.4 var(--sans);
  white-space: nowrap;
}
@keyframes skydive-ring-pulse {
  0% {
    opacity: 0;
    transform: scale(0.985);
  }
  22% {
    opacity: 1;
    transform: scale(1);
  }
  100% {
    opacity: 0;
    transform: scale(1.005);
  }
}

.skydive-hud {
  position: fixed;
  left: 50%;
  bottom: 34px;
  transform: translateX(-50%);
  z-index: 1260;
  width: min(580px, calc(100vw - 28px));
  padding: 11px 13px;
  border: 1px solid var(--vsc-border-strong, var(--line-strong));
  border-radius: 10px;
  background: color-mix(in srgb, var(--vsc-bg-editor, var(--surface)) 96%, transparent);
  backdrop-filter: blur(16px);
  color: var(--vsc-fg, var(--ink));
  box-shadow: 0 14px 44px rgba(0, 0, 0, 0.34);
  display: grid;
  gap: 9px;
  font: 400 12.5px/1.5 var(--sans);
  transition: width 160ms ease, border-radius 160ms ease, padding 160ms ease;
}
.skydive-hud.is-collapsed {
  width: min(460px, calc(100vw - 28px));
  padding: 7px 11px;
  border-radius: 999px;
}
.skydive-hud.is-listening {
  border-color: #007acc;
  box-shadow: 0 0 0 1px rgba(0, 122, 204, 0.35), 0 14px 44px rgba(0, 0, 0, 0.34);
}
.skydive-hud.is-speaking-vad {
  border-color: var(--vsc-accent, var(--jade));
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--jade) 40%, transparent), 0 14px 44px rgba(0, 0, 0, 0.36);
}
.skydive-hud-top {
  display: flex;
  align-items: center;
  gap: 9px;
}
.skydive-mic-orb {
  width: 32px;
  height: 32px;
  flex: none;
  display: grid;
  place-items: center;
  border-radius: 50%;
  border: 1px solid var(--vsc-border, var(--line));
  background: var(--vsc-bg-sidebar, var(--surface-raised));
  color: var(--vsc-fg, var(--ink));
  cursor: pointer;
  transition: background-color 140ms ease, border-color 140ms ease, transform 140ms ease;
}
.skydive-mic-orb:hover,
.skydive-mic-orb.active {
  background: #007acc;
  border-color: #007acc;
  color: #ffffff;
}
.skydive-mic-orb.vad {
  background: var(--vsc-accent, var(--jade));
  border-color: var(--vsc-accent, var(--jade));
  transform: scale(1.06);
}
.skydive-waveform {
  height: 22px;
  display: inline-flex;
  align-items: center;
  gap: 2.5px;
  flex: none;
}
.skydive-waveform i {
  width: 2.5px;
  border-radius: 2px;
  background: var(--vsc-fg-muted, var(--muted));
  transition: height 80ms ease;
}
.is-listening .skydive-waveform i {
  background: #007acc;
}
.is-speaking-vad .skydive-waveform i {
  background: var(--vsc-accent, var(--jade));
}
.skydive-status-stack {
  min-width: 0;
  flex: 1;
  display: grid;
  line-height: 1.25;
}
.skydive-state-label {
  font-weight: 600;
  font-size: 12px;
  color: var(--vsc-fg, var(--ink));
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.skydive-engine-pill {
  font-size: 10.5px;
  color: var(--vsc-fg-muted, var(--muted));
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.skydive-top-actions {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  flex: none;
}
.skydive-esc-pill {
  height: 24px;
  padding: 0 8px;
  border-radius: 4px;
  border: 1px solid color-mix(in srgb, var(--danger, #c94a3c) 55%, var(--vsc-border, var(--line)));
  background: color-mix(in srgb, var(--danger, #c94a3c) 14%, transparent);
  color: var(--danger, #c94a3c);
  font: 600 11px/1 var(--sans);
  cursor: pointer;
}
.skydive-icon-btn {
  width: 25px;
  height: 25px;
  display: grid;
  place-items: center;
  border: 1px solid transparent;
  border-radius: 4px;
  background: transparent;
  color: var(--vsc-fg-muted, var(--muted));
  cursor: pointer;
}
.skydive-icon-btn:hover,
.skydive-icon-btn.active {
  color: var(--vsc-fg, var(--ink));
  background: var(--vsc-hover, rgba(128, 128, 128, 0.14));
}
.skydive-icon-btn.active {
  color: #007acc;
}
.skydive-transcript-box {
  padding: 8px 10px;
  border-radius: 6px;
  border: 1px solid var(--vsc-border, var(--line));
  background: var(--vsc-bg-sidebar, var(--surface-raised));
  display: grid;
  gap: 4px;
}
.skydive-user-utterance {
  margin: 0;
  display: flex;
  align-items: center;
  gap: 6px;
  color: #007acc;
  font-weight: 600;
  font-size: 12px;
}
.skydive-agent-reply {
  margin: 0;
  color: var(--vsc-fg, var(--ink));
  font-size: 12px;
}
.skydive-steps-row {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}
.skydive-step-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 7px;
  border-radius: 4px;
  border: 1px solid var(--vsc-border, var(--line));
  background: var(--vsc-bg-sidebar, var(--surface-raised));
  font-size: 11px;
}
.skydive-step-pill[data-status='completed'] {
  color: var(--vsc-accent, var(--jade));
}
.skydive-step-pill[data-status='failed'] {
  color: var(--danger, #c94a3c);
}
.skydive-confirm-gate {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 10px;
  border-radius: 6px;
  border: 1px solid color-mix(in srgb, var(--warning, #d99b26) 55%, var(--vsc-border, var(--line)));
  background: color-mix(in srgb, var(--warning, #d99b26) 10%, var(--vsc-bg-sidebar, var(--surface-raised)));
}
.skydive-confirm-copy {
  display: grid;
  gap: 2px;
}
.skydive-confirm-copy b {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
}
.skydive-confirm-copy small {
  font-size: 11px;
  color: var(--vsc-fg-muted, var(--muted));
}
.skydive-confirm-btns {
  display: flex;
  gap: 6px;
}
.skydive-btn {
  height: 26px;
  padding: 0 10px;
  border-radius: 4px;
  border: 1px solid var(--vsc-border, var(--line));
  background: var(--vsc-bg-editor, var(--surface));
  color: var(--vsc-fg, var(--ink));
  font: 500 11.5px/1 var(--sans);
  cursor: pointer;
}
.skydive-btn.primary {
  background: #007acc;
  border-color: #007acc;
  color: #fff;
}
.skydive-quick-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}
.skydive-chip {
  height: 23px;
  padding: 0 8px;
  border-radius: 4px;
  border: 1px solid var(--vsc-border, var(--line));
  background: transparent;
  color: var(--vsc-fg-muted, var(--muted));
  font: 500 11.5px/1 var(--sans);
  cursor: pointer;
}
.skydive-chip:hover:not(:disabled) {
  color: var(--vsc-fg, var(--ink));
  border-color: #007acc;
}
.skydive-input-bar {
  display: flex;
  gap: 6px;
}
.skydive-input-bar input {
  flex: 1;
  min-width: 0;
  height: 30px;
  padding: 0 10px;
  border-radius: 4px;
  border: 1px solid var(--vsc-border, var(--line));
  background: var(--vsc-bg-input, var(--surface));
  color: var(--vsc-fg, var(--ink));
  font: 12px var(--sans);
}
.skydive-input-bar input:focus {
  outline: none;
  border-color: #007acc;
}
.skydive-send-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 30px;
  padding: 0 11px;
  border-radius: 4px;
  border: 1px solid #007acc;
  background: #007acc;
  color: #fff;
  font: 500 12px/1 var(--sans);
  cursor: pointer;
}
.skydive-send-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
</style>
