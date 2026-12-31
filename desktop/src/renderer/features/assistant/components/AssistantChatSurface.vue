<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import type { ReadingPosition } from '../services/assistant-memory'
import type { AssistantTurn } from '../services/assistant-presentation'
import { useAssistantChatPosition } from '../composables/use-assistant-chat-position'

const props = defineProps<{
  turns: AssistantTurn[]
  busy: boolean
  position?: ReadingPosition
  restoreRevision?: number
  visible?: boolean
  scopeEpoch: number
  loading: boolean
}>()

const emit = defineEmits<{ position: [value: ReadingPosition] }>()

const scroll = shallowRef<HTMLElement>()
const content = shallowRef<HTMLElement>()
const atBottom = ref(true)

const { ready } = useAssistantChatPosition(
  scroll,
  () => ({
    scope: props.scopeEpoch,
    revision: props.restoreRevision ?? 0,
    visible: props.visible !== false,
    loading: props.loading,
    position: props.turns.length ? props.position : { top: 0, atBottom: false }
  }),
  (value) => {
    atBottom.value = value.atBottom
    emit('position', value)
  }
)

function measureAtBottom(): boolean {
  const el = scroll.value
  if (!el || !el.clientHeight) return true
  return el.scrollHeight - el.scrollTop - el.clientHeight < 48
}

function handleScroll() {
  atBottom.value = measureAtBottom()
}

function pinToBottom(behavior: ScrollBehavior = 'instant') {
  const el = scroll.value
  if (!el) return
  el.scrollTo({ top: el.scrollHeight, behavior })
  atBottom.value = true
}

watch(
  ready,
  (isReady) => {
    if (isReady) atBottom.value = measureAtBottom()
  },
  { flush: 'post' }
)

watch(
  () => props.turns.length,
  async (next, prev) => {
    if (!ready.value || !next) {
      if (!next) atBottom.value = true
      return
    }
    if (next > prev && atBottom.value) {
      await nextTick()
      pinToBottom('instant')
    } else {
      atBottom.value = measureAtBottom()
    }
  }
)

let observer: ResizeObserver | undefined
watch(
  content,
  (el) => {
    observer?.disconnect()
    observer = undefined
    if (!el || typeof ResizeObserver === 'undefined') return
    observer = new ResizeObserver(() => {
      if (ready.value && props.turns.length > 0 && atBottom.value && props.visible !== false) {
        const scroller = scroll.value
        if (scroller) scroller.scrollTop = scroller.scrollHeight
      }
    })
    observer.observe(el)
  },
  { immediate: true }
)

onBeforeUnmount(() => {
  observer?.disconnect()
})
</script>

<template>
  <div class="assistant-surface-host">
    <div class="lanjian-chat-surface">
      <div
        ref="scroll"
        class="lanjian-chat-scroll"
        data-testid="copilot-chat-view-scroll"
        @scroll.passive="handleScroll"
      >
        <div ref="content" class="lanjian-chat-scroll-content" data-testid="copilot-scroll-content">
          <slot />
        </div>
      </div>

      <div v-if="turns.length && !atBottom" class="lanjian-chat-latest-wrap">
        <button
          class="assistant-latest"
          type="button"
          data-testid="assistant-latest"
          @click="pinToBottom('smooth')"
        >
          ↓ 回到最新
        </button>
      </div>

      <div class="lanjian-chat-composer" data-testid="copilot-input-overlay">
        <slot name="composer" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.assistant-surface-host {
  height: 100%;
  min-height: 0;
  flex: 1;
}

.lanjian-chat-surface {
  position: relative;
  display: grid;
  grid-template-rows: minmax(0, 1fr) auto;
  height: 100%;
  min-height: 0;
  flex: 1;
}

.lanjian-chat-scroll {
  grid-row: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  overscroll-behavior: contain;
  scrollbar-gutter: stable;
  scrollbar-width: thin;
}

.lanjian-chat-scroll-content {
  min-height: 100%;
}

.lanjian-chat-latest-wrap {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 84px;
  z-index: 3;
  display: flex;
  justify-content: center;
  pointer-events: none;
}

.assistant-latest {
  pointer-events: auto;
  padding: 6px 12px;
  border: 1px solid var(--vsc-border-strong, var(--line-strong));
  background: var(--vsc-bg-editor, var(--surface));
  color: var(--vsc-fg, var(--ink));
  box-shadow: 0 2px 8px rgb(0 0 0 / 0.12);
  border-radius: 10px;
  font: 500 12px/1.5 var(--vsc-font-sans, var(--sans));
  cursor: pointer;
}

.lanjian-chat-composer {
  grid-row: 2;
  position: relative;
  min-width: 0;
  z-index: 2;
}
</style>
