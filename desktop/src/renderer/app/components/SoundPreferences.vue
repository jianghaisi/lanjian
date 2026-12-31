<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useUiSounds } from '../composables/useUiSounds'
import type { SoundPreferences } from '../composables/useSoundPreferences'
import type { SoundId } from '../services/ui-sound-catalog'

const props = withDefaults(defineProps<{ active?: boolean }>(), { active: true })
const { store, player, feedback } = useUiSounds()
const { preferences, error, update, reset } = store
const root = ref<HTMLElement | null>(null)
const notice = ref('')
const previewPlaying = ref(false)
const preview = player.scope()
let host: HTMLDialogElement | null = null
let previewRequest = 0

function stop() {
  previewRequest++
  previewPlaying.value = false
  preview.stop()
}

function apply(patch: Partial<SoundPreferences>) {
  stop()
  notice.value = update(patch) ? '音效偏好已保存。' : ''
  if (notice.value && !('volume' in patch)) {
    feedback.play(Object.values(patch)[0] ? 'on' : 'off')
  }
}

function resetToDefaults() {
  stop()
  const ok = update({
    enabled: true,
    volume: 0.6,
    boot: false,
    loading: true,
    interaction: true,
    hover: false,
    waiting: false
  })
  notice.value = ok ? '已恢复推荐的界面音效设置。' : ''
}

async function audition(id: SoundId) {
  stop()
  const ticket = previewRequest
  if (!preferences.value.enabled || !preferences.value.volume) {
    notice.value = '请先开启界面音效并调高音量后再试听。'
    return
  }
  if (!props.active || (host && !host.open)) return
  previewPlaying.value = true
  await player.preload([id])
  if (ticket !== previewRequest) return
  const played = await preview.play(id)
  if (ticket === previewRequest) {
    previewPlaying.value = false
    notice.value = played ? '试听完成。' : '未能播放音效，请检查对应分类开关或系统音频输出设备。'
  }
}

function restoreCorrupted() {
  stop()
  notice.value = reset() ? '原异常记录已备份，已恢复默认音效配置。' : ''
  if (notice.value) feedback.play('warning')
}

function hostChanged() {
  if (!host?.open) stop()
}

watch(() => props.active, active => {
  if (!active) stop()
})
watch(preferences, stop, { deep: true, flush: 'sync' })

onMounted(() => {
  host = root.value?.closest('dialog') ?? null
  host?.addEventListener('toggle', hostChanged)
  host?.addEventListener('close', hostChanged)
})

onBeforeUnmount(() => {
  stop()
  preview.dispose()
  host?.removeEventListener('toggle', hostChanged)
  host?.removeEventListener('close', hostChanged)
})
</script>

<template>
  <section
    ref="root"
    class="sound-preferences settings-card"
    data-testid="sound-preferences"
    data-sound="none"
    aria-label="界面音效"
  >
    <header class="sound-header">
      <div>
        <h3>界面音效</h3>
        <p class="sound-description">为切换作品、后台生成完成与按钮点击提供克制的轻反馈；码字输入与自动保存全程保持静音。</p>
      </div>
      <button type="button" data-testid="sound-reset-recommended" @click="resetToDefaults">恢复推荐值</button>
    </header>

    <div class="sound-rows">
      <label class="sound-row">
        <div class="sound-copy">
          <b>启用界面提示音效</b>
          <small>关闭后工作台交互完全静音（不影响 Skydive 语音助手的回答播报）。</small>
        </div>
        <span class="sound-toggle-wrap">
          <input
            type="checkbox"
            :checked="preferences.enabled"
            data-testid="sound-enabled"
            @change="apply({ enabled: ($event.target as HTMLInputElement).checked })"
          />
          <span>{{ preferences.enabled ? '已开启' : '已静音' }}</span>
        </span>
      </label>

      <div class="sound-row">
        <div class="sound-copy">
          <label for="ui-sound-volume"><b>提示音量</b></label>
          <small>拖动滑杆实时调节音量，可点击右侧试听实际响度。</small>
        </div>
        <div class="sound-volume-controls">
          <input
            id="ui-sound-volume"
            type="range"
            min="0"
            max="100"
            step="1"
            :disabled="!preferences.enabled"
            :value="Math.round(preferences.volume * 100)"
            data-testid="sound-volume"
            @input="apply({ volume: Number(($event.target as HTMLInputElement).value) / 100 })"
          />
          <output>{{ Math.round(preferences.volume * 100) }}%</output>
          <button
            type="button"
            :disabled="!preferences.enabled || !preferences.volume"
            data-testid="sound-preview-click"
            @click="audition('U02')"
          >
            试听按键音
          </button>
          <button
            type="button"
            :disabled="!preferences.enabled || !preferences.volume"
            data-testid="sound-preview-loading"
            @click="audition('L01')"
          >
            试听完成音
          </button>
          <button
            v-if="previewPlaying"
            type="button"
            data-testid="sound-preview-stop"
            @click="stop(); notice = '试听已停止。'"
          >
            停止
          </button>
        </div>
      </div>

      <label class="sound-row">
        <div class="sound-copy">
          <b>作品载入与后台任务提示音</b>
          <small>进入作品或 AI 后台生成任务完成时播放轻柔提示。</small>
        </div>
        <span class="sound-toggle-wrap">
          <input
            type="checkbox"
            :disabled="!preferences.enabled"
            :checked="preferences.loading"
            data-testid="sound-loading"
            @change="apply({ loading: ($event.target as HTMLInputElement).checked })"
          />
          <span>{{ preferences.loading ? '开启' : '关闭' }}</span>
        </span>
      </label>

      <label class="sound-row">
        <div class="sound-copy">
          <b>按钮与开关交互反馈音</b>
          <small>点击主要操作按钮与切换开关时的短促触感音。</small>
        </div>
        <span class="sound-toggle-wrap">
          <input
            type="checkbox"
            :disabled="!preferences.enabled"
            :checked="preferences.interaction"
            data-testid="sound-interaction"
            @change="apply({ interaction: ($event.target as HTMLInputElement).checked })"
          />
          <span>{{ preferences.interaction ? '开启' : '关闭' }}</span>
        </span>
      </label>

      <div class="sound-row">
        <div class="sound-copy">
          <b>可选细微环境音（默认关闭）</b>
          <small>鼠标掠过控件的微弱提示音与长耗时等待氛围音，专注码字建议保持关闭。</small>
        </div>
        <div class="sound-optional-checks">
          <label class="sound-toggle-wrap">
            <input
              type="checkbox"
              :disabled="!preferences.enabled"
              :checked="preferences.hover"
              data-testid="sound-hover"
              @change="apply({ hover: ($event.target as HTMLInputElement).checked })"
            />
            <span>悬停提示</span>
          </label>
          <label class="sound-toggle-wrap">
            <input
              type="checkbox"
              :disabled="!preferences.enabled"
              :checked="preferences.waiting"
              data-testid="sound-waiting"
              @change="apply({ waiting: ($event.target as HTMLInputElement).checked })"
            />
            <span>等待氛围</span>
          </label>
        </div>
      </div>
    </div>

    <p v-if="notice" role="status" class="sound-notice">{{ notice }}</p>
    <div v-if="error" role="status" class="sound-error">
      <p>{{ error }}</p>
      <button type="button" @click="restoreCorrupted">备份并恢复默认声音设置</button>
    </div>
  </section>
</template>

<style scoped>
.sound-preferences {
  color: var(--color-ink);
  min-width: 0;
}
.sound-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}
.sound-header > div {
  display: grid;
  gap: 0.15rem;
  min-width: 0;
}
h3 {
  margin: 0;
  font: 600 var(--form-heading, 1rem) / 1.35 var(--sans);
  color: var(--color-ink);
}
.sound-description {
  margin: 0;
  font: 400 var(--form-help, 0.75rem) / 1.5 var(--sans);
  color: var(--color-muted);
}
.sound-rows {
  display: grid;
  gap: 0.5rem;
}
.sound-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.5rem 0.625rem;
  border: 1px solid var(--color-line);
  border-radius: var(--radius-panel);
  background: var(--color-surface);
}
.sound-copy {
  display: grid;
  gap: 0.125rem;
  flex: 1 1 15rem;
  min-width: 0;
}
.sound-copy b {
  font: 600 var(--form-text, 0.8125rem) / 1.35 var(--sans);
  color: var(--color-ink);
}
.sound-copy small {
  font: 400 var(--form-help, 0.75rem) / 1.45 var(--sans);
  color: var(--color-muted);
}
.sound-toggle-wrap {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  font: 500 var(--form-help, 0.75rem) / 1.35 var(--sans);
  cursor: pointer;
}
.sound-toggle-wrap input {
  inline-size: 1rem;
  block-size: 1rem;
  accent-color: var(--color-jade);
}
.sound-volume-controls,
.sound-optional-checks {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}
.sound-volume-controls input[type='range'] {
  inline-size: 9.5rem;
  min-width: 6rem;
  accent-color: var(--color-jade);
}
.sound-volume-controls output {
  min-inline-size: 2.6rem;
  text-align: end;
  font: 600 var(--form-help, 0.75rem) / 1.2 var(--sans);
  font-variant-numeric: tabular-nums;
  color: var(--color-jade);
}
button {
  box-sizing: border-box;
  min-block-size: var(--form-control-height, 1.875rem);
  padding: 0 0.625rem;
  border: 1px solid var(--color-line);
  border-radius: var(--radius-panel);
  background: var(--color-surface);
  color: var(--color-ink);
  font: 500 var(--form-help, 0.75rem) / 1.35 var(--sans);
  cursor: pointer;
}
button:hover:not(:disabled) {
  border-color: var(--color-jade);
}
:is(button, input):focus-visible {
  outline: 2px solid var(--color-jade);
  outline-offset: 2px;
}
.sound-notice {
  margin: 0.5rem 0 0;
  font: 400 var(--form-help, 0.75rem) / 1.5 var(--sans);
  color: var(--color-jade);
}
.sound-error {
  margin: 0.5rem 0 0;
  font: 400 var(--form-help, 0.75rem) / 1.5 var(--sans);
  color: var(--color-danger);
}
</style>
