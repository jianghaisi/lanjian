<script setup lang="ts">
import { ref, watch } from 'vue'
import WorkbenchIcon from '../../../ui/WorkbenchIcon.vue'
import type {
  PluginRegistryFeedEntry,
  PluginRegistryFeedInput
} from '../../../../contracts/writing-plugins/discover-contracts'

const props = defineProps<{
  open: boolean
  busy: boolean
  feeds: PluginRegistryFeedEntry[]
  errorMessage?: string
}>()

const emit = defineEmits<{
  close: []
  installUrl: [payload: { url: string; expectedDigest?: string }]
  chooseLocalPackage: []
  saveFeeds: [feeds: PluginRegistryFeedInput[]]
  refreshFeeds: []
}>()

const activeTab = ref<'url' | 'local' | 'feeds'>('url')
const packageUrl = ref('')
const expectedDigest = ref('')
const draftFeeds = ref<PluginRegistryFeedInput[]>([])
const newFeedName = ref('')
const newFeedUrl = ref('')

watch(
  () => [props.open, props.feeds] as const,
  ([isOpen, list]) => {
    if (isOpen) {
      draftFeeds.value = list.map(f => ({
        name: f.name,
        url: f.url,
        enabled: f.enabled
      }))
    }
  },
  { immediate: true }
)

function submitUrlInstall() {
  const url = packageUrl.value.trim()
  if (!url) return
  const digest = expectedDigest.value.trim()
  emit('installUrl', { url, ...(digest ? { expectedDigest: digest } : {}) })
}

function addFeedRow() {
  const url = newFeedUrl.value.trim()
  if (!url) return
  const name = newFeedName.value.trim() || '社区插件源'
  if (!draftFeeds.value.some(f => f.url === url)) {
    draftFeeds.value.push({ name, url, enabled: true })
  }
  newFeedName.value = ''
  newFeedUrl.value = ''
}

function removeFeedRow(index: number) {
  draftFeeds.value.splice(index, 1)
}
</script>

<template>
  <div v-if="open" class="magpie-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="magpie-install-title" data-testid="magpie-install-modal" @click.self="emit('close')">
    <section class="magpie-modal-card">
      <header class="magpie-modal-header">
        <div>
          <h3 id="magpie-install-title">添加插件或订阅源</h3>
          <small>支持从 HTTPS / GitHub Release 链接、本地 ZIP 插件包或远程 JSON 注册表安装，所有包均经过 SHA-256 与权限核验</small>
        </div>
        <button type="button" class="magpie-icon-btn" aria-label="关闭安装窗口" @click="emit('close')">
          <WorkbenchIcon name="close" :size="15" />
        </button>
      </header>

      <nav class="magpie-modal-tabs" role="tablist">
        <button type="button" role="tab" :class="{ active: activeTab === 'url' }" :aria-selected="activeTab === 'url'" data-testid="magpie-modal-tab-url" @click="activeTab = 'url'">
          <WorkbenchIcon name="globe" :size="13" />
          <span>从 URL / GitHub 安装</span>
        </button>
        <button type="button" role="tab" :class="{ active: activeTab === 'local' }" :aria-selected="activeTab === 'local'" data-testid="magpie-modal-tab-local" @click="activeTab = 'local'">
          <WorkbenchIcon name="folder-open" :size="13" />
          <span>从本地包安装</span>
        </button>
        <button type="button" role="tab" :class="{ active: activeTab === 'feeds' }" :aria-selected="activeTab === 'feeds'" data-testid="magpie-modal-tab-feeds" @click="activeTab = 'feeds'">
          <WorkbenchIcon name="layers" :size="13" />
          <span>远程注册表源 ({{ draftFeeds.length }})</span>
        </button>
      </nav>

      <p v-if="errorMessage" role="alert" class="magpie-modal-error">{{ errorMessage }}</p>

      <!-- 1. Install from HTTPS / GitHub Release URL -->
      <form v-if="activeTab === 'url'" class="magpie-modal-body" @submit.prevent="submitUrlInstall">
        <label class="magpie-field">
          <span>插件包 HTTPS 链接（支持 GitHub Releases `.zip` 下载直链）</span>
          <input
            v-model="packageUrl"
            type="url"
            required
            placeholder="https://github.com/org/plugin/releases/download/v1.0.0/plugin.zip"
            data-testid="magpie-url-install-input"
          >
        </label>
        <label class="magpie-field">
          <span>期望 SHA-256 摘要（可选，64 位十六进制，用于防篡改强校验）</span>
          <input
            v-model="expectedDigest"
            type="text"
            maxlength="64"
            placeholder="留空则自动计算并在下一步安装预览中展示包摘要"
            data-testid="magpie-url-digest-input"
          >
        </label>
        <footer class="magpie-modal-footer">
          <button type="button" class="magpie-btn subtle" :disabled="busy" @click="emit('close')">取消</button>
          <button type="submit" class="magpie-btn primary" :disabled="busy || !packageUrl.trim()" data-testid="magpie-url-install-submit">
            <WorkbenchIcon :name="busy ? 'loader' : 'download'" :size="13" />
            <span>{{ busy ? '正在下载并核验…' : '下载并预览权限' }}</span>
          </button>
        </footer>
      </form>

      <!-- 2. Install from Local ZIP Package -->
      <div v-else-if="activeTab === 'local'" class="magpie-modal-body">
        <div class="magpie-local-dropcard">
          <WorkbenchIcon name="upload" :size="24" />
          <b>选择本机 `.zip` 写作插件安装包</b>
          <p>选择文件后不会立即执行代码，系统会先校验清单结构与能力请求，由你确认后再安装。</p>
          <button type="button" class="magpie-btn primary" :disabled="busy" data-testid="magpie-choose-local-zip" @click="emit('chooseLocalPackage')">
            <WorkbenchIcon name="folder-open" :size="13" />
            <span>浏览并选择本地安装包…</span>
          </button>
        </div>
      </div>

      <!-- 3. Manage Remote JSON Registry Feeds -->
      <div v-else class="magpie-modal-body">
        <div class="magpie-feed-add-row">
          <input v-model="newFeedName" type="text" maxlength="80" placeholder="源名称（如：喜鹊精选源）" data-testid="magpie-feed-name-input">
          <input v-model="newFeedUrl" type="url" placeholder="https://example.com/lanjian-plugins-registry.json" data-testid="magpie-feed-url-input">
          <button type="button" class="magpie-btn" :disabled="!newFeedUrl.trim()" data-testid="magpie-feed-add-btn" @click="addFeedRow">
            <WorkbenchIcon name="plus" :size="13" />
            <span>添加源</span>
          </button>
        </div>

        <div v-if="!draftFeeds.length" class="magpie-feed-empty">
          当前仅启用官方内置插件目录。添加任意符合规范的 HTTPS JSON 注册表地址后，即可在“发现市场”自动聚合社区与团队插件。
        </div>

        <ul v-else class="magpie-feed-list">
          <li v-for="(feedItem, idx) in draftFeeds" :key="feedItem.url" class="magpie-feed-row">
            <label class="magpie-feed-toggle">
              <input v-model="feedItem.enabled" type="checkbox">
              <div>
                <b>{{ feedItem.name }}</b>
                <small>{{ feedItem.url }}</small>
              </div>
            </label>
            <button type="button" class="magpie-icon-btn danger" aria-label="移除该源" @click="removeFeedRow(idx)">
              <WorkbenchIcon name="trash" :size="13" />
            </button>
          </li>
        </ul>

        <footer class="magpie-modal-footer">
          <button type="button" class="magpie-btn subtle" :disabled="busy" @click="emit('refreshFeeds')">
            <WorkbenchIcon name="refresh" :size="13" />
            <span>立即刷新已保存源</span>
          </button>
          <button type="button" class="magpie-btn primary" :disabled="busy" data-testid="magpie-feed-save-btn" @click="emit('saveFeeds', draftFeeds)">
            <WorkbenchIcon name="check" :size="13" />
            <span>保存并同步注册表</span>
          </button>
        </footer>
      </div>
    </section>
  </div>
</template>

<style scoped>
.magpie-modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 1120;
  display: grid;
  place-items: center;
  padding: 20px;
  background: color-mix(in srgb, #000 45%, transparent);
}
.magpie-modal-card {
  width: min(640px, 100%);
  max-height: calc(100dvh - 48px);
  overflow-y: auto;
  border: 1px solid var(--vsc-border-strong, var(--line-strong));
  border-radius: var(--vsc-radius-md, 8px);
  background: var(--vsc-bg-editor, var(--surface));
  color: var(--vsc-fg, var(--ink));
  box-shadow: var(--vsc-shadow-popover, 0 20px 56px rgba(0, 0, 0, 0.28));
  display: flex;
  flex-direction: column;
}
.magpie-modal-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
  padding: 16px 18px 12px;
  border-bottom: 1px solid var(--vsc-border, var(--line));
}
.magpie-modal-header h3 {
  margin: 0 0 4px;
  font-size: 15px;
  font-weight: 600;
}
.magpie-modal-header small {
  color: var(--vsc-fg-muted, var(--muted));
  font-size: 12px;
  line-height: 1.5;
}
.magpie-modal-tabs {
  display: flex;
  gap: 4px;
  padding: 8px 18px 0;
  border-bottom: 1px solid var(--vsc-border, var(--line));
  background: var(--vsc-bg-sidebar, var(--surface-raised));
}
.magpie-modal-tabs button {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 12px;
  border: 0;
  border-bottom: 2px solid transparent;
  background: transparent;
  color: var(--vsc-fg-muted, var(--muted));
  font-size: 12.5px;
  cursor: pointer;
}
.magpie-modal-tabs button.active {
  color: var(--jade);
  border-bottom-color: var(--jade);
  font-weight: 600;
}
.magpie-modal-error {
  margin: 12px 18px 0;
  padding: 8px 12px;
  border: 1px solid color-mix(in srgb, var(--color-danger) 40%, var(--line));
  border-radius: 5px;
  background: color-mix(in srgb, var(--color-danger) 8%, var(--surface));
  color: var(--color-danger);
  font-size: 12.5px;
}
.magpie-modal-body {
  display: grid;
  gap: 14px;
  padding: 16px 18px 18px;
}
.magpie-field {
  display: grid;
  gap: 6px;
  font-size: 12.5px;
}
.magpie-field span {
  color: var(--vsc-fg-muted, var(--muted));
}
.magpie-field input,
.magpie-feed-add-row input {
  min-height: 34px;
  padding: 0 10px;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: var(--vsc-radius-sm, 5px);
  background: var(--vsc-bg-input, var(--surface-raised));
  color: var(--vsc-fg, var(--ink));
  font-size: 12.5px;
}
.magpie-local-dropcard {
  display: grid;
  justify-items: center;
  gap: 10px;
  padding: 28px 20px;
  border: 1px dashed var(--vsc-border-strong, var(--line-strong));
  border-radius: 6px;
  background: var(--vsc-bg-sidebar, var(--surface-raised));
  text-align: center;
}
.magpie-local-dropcard b {
  font-size: 14px;
}
.magpie-local-dropcard p {
  margin: 0;
  max-width: 440px;
  color: var(--vsc-fg-muted, var(--muted));
  font-size: 12px;
  line-height: 1.6;
}
.magpie-feed-add-row {
  display: grid;
  grid-template-columns: 150px minmax(0, 1fr) auto;
  gap: 8px;
}
.magpie-feed-empty {
  padding: 18px 14px;
  border: 1px dashed var(--vsc-border, var(--line));
  border-radius: 6px;
  color: var(--vsc-fg-muted, var(--muted));
  font-size: 12px;
  line-height: 1.6;
}
.magpie-feed-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 8px;
}
.magpie-feed-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 12px;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: 5px;
  background: var(--vsc-bg-sidebar, var(--surface-raised));
}
.magpie-feed-toggle {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}
.magpie-feed-toggle b {
  display: block;
  font-size: 12.5px;
}
.magpie-feed-toggle small {
  display: block;
  color: var(--vsc-fg-muted, var(--muted));
  font-size: 11.5px;
  overflow-wrap: anywhere;
}
.magpie-modal-footer {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding-top: 6px;
}
.magpie-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 30px;
  padding: 0 12px;
  border: 1px solid var(--vsc-border, var(--line));
  border-radius: var(--vsc-radius-sm, 5px);
  background: var(--vsc-bg-sidebar, var(--surface-raised));
  color: var(--vsc-fg, var(--ink));
  font-size: 12.5px;
  cursor: pointer;
}
.magpie-btn:hover:not(:disabled) {
  border-color: var(--jade);
  color: var(--jade);
}
.magpie-btn.primary {
  background: var(--jade);
  border-color: var(--jade);
  color: var(--color-surface, #fff);
}
.magpie-btn.primary:hover:not(:disabled) {
  background: var(--jade-deep, var(--jade));
  color: var(--color-surface, #fff);
}
.magpie-icon-btn {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border: 1px solid transparent;
  border-radius: 4px;
  background: transparent;
  color: var(--vsc-fg-muted, var(--muted));
  cursor: pointer;
}
.magpie-icon-btn:hover {
  border-color: var(--vsc-border, var(--line));
  color: var(--vsc-fg, var(--ink));
}
.magpie-icon-btn.danger:hover {
  color: var(--color-danger);
}
</style>
