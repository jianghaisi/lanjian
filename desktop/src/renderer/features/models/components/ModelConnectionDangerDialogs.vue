<script setup lang="ts">
import DialogTransition from '../../../ui/DialogTransition.vue'
import StudioIcon from '../../../ui/StudioIcon.vue'
import { useWorkspace } from '../../../app/workspace-context'

/** 删除模型连接、清除凭据前的确认框。 */
const workspace = useWorkspace()
const {
  aiConnectionDeletePreview,
  ai,
  connectionOptionLabel,
  confirmRemoveAiConnection,
  aiCredentialClearPreview,
  confirmClearAiCredential
} = workspace
</script>

<template>
<DialogTransition @escape="aiConnectionDeletePreview = null">

<div v-if="aiConnectionDeletePreview" class="modal-backdrop ai-settings-danger-backdrop" @click.self="aiConnectionDeletePreview = null">

  <section class="ai-settings-danger-dialog" role="alertdialog" aria-modal="true" aria-labelledby="ai-connection-delete-title" aria-describedby="ai-connection-delete-description">

    <header><div><p class="eyebrow">模型接口 · 保存后生效</p><h2 id="ai-connection-delete-title">移除“{{ aiConnectionDeletePreview.connectionName }}”？</h2></div><button type="button" aria-label="关闭移除接口确认" @click="aiConnectionDeletePreview = null"><StudioIcon name="close" :size="18"/></button></header>

    <p id="ai-connection-delete-description">接口地址和安全存储中的密钥会在保存后移除。请先确认受影响的模型任务要改到哪个接口。</p>

    <div v-if="aiConnectionDeletePreview.affected.length" class="ai-settings-impact"><b>受影响的分配</b><span v-for="item in aiConnectionDeletePreview.affected" :key="item">{{ item }}</span></div>

    <div v-else class="ai-settings-impact quiet"><b>没有任务正在使用此接口</b><span>保存后只移除接口与对应密钥。</span></div>

    <label>改用接口<select v-model="aiConnectionDeletePreview.fallbackConnectionId" data-testid="ai-connection-delete-fallback"><option v-for="connection in ai.connections.filter((item: any) => item.id !== aiConnectionDeletePreview.connectionId)" :key="connection.id" :value="connection.id">{{ connectionOptionLabel(connection) }}</option></select></label>

    <footer><button class="text-action" type="button" @click="aiConnectionDeletePreview = null">继续保留</button><button class="trash-confirm" type="button" data-testid="confirm-remove-ai-connection" @click="confirmRemoveAiConnection">确认移除接口</button></footer>

  </section>

</div>

</DialogTransition>

<DialogTransition @escape="aiCredentialClearPreview = null">

<div v-if="aiCredentialClearPreview" class="modal-backdrop ai-settings-danger-backdrop" @click.self="aiCredentialClearPreview = null">

  <section class="ai-settings-danger-dialog compact" role="alertdialog" aria-modal="true" aria-labelledby="ai-credential-clear-title" aria-describedby="ai-credential-clear-description">

    <header><div><p class="eyebrow">安全存储 · 保存后生效</p><h2 id="ai-credential-clear-title">清除“{{ aiCredentialClearPreview.connectionName }}”的密钥？</h2></div><button type="button" aria-label="关闭清除密钥确认" @click="aiCredentialClearPreview = null"><StudioIcon name="close" :size="18"/></button></header>

    <p id="ai-credential-clear-description">接口地址和任务分配会保留，但在重新填写密钥前，这个接口无法生成内容。</p>

    <footer><button class="text-action" type="button" @click="aiCredentialClearPreview = null">取消</button><button class="trash-confirm" type="button" data-testid="confirm-clear-ai-credential" @click="confirmClearAiCredential">确认清除密钥</button></footer>

  </section>

</div>

</DialogTransition>
</template>
