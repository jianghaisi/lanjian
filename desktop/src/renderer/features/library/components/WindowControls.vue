<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'

const controls = window.novelDesktop?.app.windowControls
const maximized = ref(false)
const modalHost = shallowRef<HTMLDialogElement | null>(null)
const controlGroup = ref<HTMLElement | null>(null)

watch(modalHost, async target => {
  await nextTick()
  if (target?.open && modalHost.value === target && controlGroup.value?.isConnected) controlGroup.value.showPopover()
})

let modalObserver: MutationObserver | undefined
function syncModalHost() {
  const dialogs = Array.from(document.querySelectorAll<HTMLDialogElement>('dialog[open]')).filter(dialog => dialog.matches(':modal'))
  modalHost.value = dialogs.at(-1) ?? null
}

let unsubscribe: (() => void) | undefined
onMounted(() => {
  unsubscribe = controls?.onMaximized(value => {
    maximized.value = value
  })
  syncModalHost()
  modalObserver = new MutationObserver(syncModalHost)
  modalObserver.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['open'] })
})
onBeforeUnmount(() => {
  unsubscribe?.()
  modalObserver?.disconnect()
})
</script>

<template>
  <div class="window-controls-slot">
    <Teleport :to="modalHost || 'body'" :disabled="!modalHost">
      <div
        ref="controlGroup"
        class="window-controls"
        :popover="modalHost ? 'manual' : undefined"
        :class="{ 'is-modal': modalHost }"
        role="group"
        aria-label="窗口控制"
        data-testid="window-controls"
      >
        <button type="button" aria-label="最小化窗口" title="最小化" @click="controls?.minimize()">
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8h9" /></svg>
        </button>
        <button
          type="button"
          :aria-label="maximized ? '还原窗口' : '最大化窗口'"
          :title="maximized ? '还原' : '最大化'"
          @click="controls?.toggleMaximize()"
        >
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path v-if="maximized" d="M5.5 3.5h7v7M3.5 5.5h7v7h-7z" />
            <rect v-else x="3.5" y="3.5" width="9" height="9" />
          </svg>
        </button>
        <button type="button" class="window-close" aria-label="关闭应用窗口" title="关闭" @click="controls?.close()">
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 4 8 8m0-8-8 8" /></svg>
        </button>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.window-controls-slot {
  flex: 0 0 138px;
  width: 138px;
  height: var(--vsc-titlebar-height, 36px);
  margin-left: 4px;
}

.window-controls {
  position: relative;
  display: flex;
  align-items: stretch;
  width: 138px;
  height: var(--vsc-titlebar-height, 36px);
  background: transparent;
  color: var(--vsc-fg-secondary, var(--ink));
  -webkit-app-region: no-drag;
}

.window-controls.is-modal {
  position: fixed;
  inset: 0 0 auto auto;
  margin: 0;
  padding: 0;
  border: 0;
  overflow: visible;
  z-index: 1;
  animation: none !important;
  transform: none !important;
  translate: none !important;
}

:global(body:has(.window-controls-slot) dialog[open]) {
  top: 36px;
  max-height: calc(100dvh - 68px);
}

:global(body:has(.window-controls-slot) dialog::backdrop) {
  clip-path: inset(36px 0 0);
}

.window-controls button {
  display: grid;
  place-items: center;
  flex: 1;
  height: 100%;
  min-width: 0;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  color: inherit;
  cursor: pointer;
  -webkit-app-region: no-drag;
  transition: background-color 100ms ease, color 100ms ease;
}

.window-controls svg {
  width: 14px;
  height: 14px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.1;
  pointer-events: none;
}

.window-controls button:hover {
  background: var(--vsc-hover, rgba(128, 128, 128, 0.14));
  color: var(--vsc-fg, var(--ink));
}

.window-controls button:focus-visible {
  outline: 2px solid var(--vsc-accent, var(--jade));
  outline-offset: -3px;
}

.window-controls .window-close:hover {
  background: #e81123;
  color: #ffffff;
}
</style>
