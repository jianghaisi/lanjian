<script setup lang="ts">
import { computed, defineAsyncComponent } from 'vue'
import AnnotatedDocumentEditor from '../../document-review/AnnotatedDocumentEditor.vue'
import UiButton from '../../../ui/UiButton.vue'
import StudioIcon from '../../../ui/StudioIcon.vue'
import GenerationPreviewPanel from '../../../ui/GenerationPreviewPanel.vue'
import ArchivePageHeader from '../../../ui/ArchivePageHeader.vue'
import { useWorkspace } from '../../../app/workspace-context'

/** 本书设定页：世界观、人物、境界与力量、金手指与系统模板。只做自动保存，页面仅显示落盘状态。 */
const workspace = useWorkspace()
const {
  active,
  current,
  foundation,
  foundationSectionRunning,
  foundationGenerationPreview,
  foundationSaveState,
  saveFoundation,
  requestWorldViewDraft,
  busy,
  generateFoundationSection,
  toast,
  characterChoiceOpen,
  addRealm,
  powerSystem,
  realms,
  cheatSystem,
  systemTemplate
} = workspace
const foundationSaveLabel = computed(() => {
  switch (foundationSaveState.value) {
    case 'pending': return '即将自动保存'
    case 'saving': return '正在保存…'
    case 'saved': return '已保存'
    case 'error': return '保存失败'
    default: return ''
  }
})
const CharacterWorkbench = defineAsyncComponent(() => import('./CharacterWorkbench.vue'))
</script>

<template>
<div v-if="active === 'world'" class="planning-document-workspace world-foundation-workspace"><AnnotatedDocumentEditor :work-item-id="current.id" kind="total" document-label="世界观" title-prefix="本书设定" :document-title="current.title" v-model="foundation.worldView" :preview-content="foundationSectionRunning === 'worldView' && foundationGenerationPreview?.transport === 'stream' ? foundationGenerationPreview.content : null" :document-key="`${current?.path}:world-foundation`" aria-label="世界观正文" :save-state="foundationSaveState === 'saving' ? 'saving' : foundationSaveState === 'error' ? 'error' : 'saved'" :saved-label="foundationSaveLabel" @save="saveFoundation" placeholder="写下时代背景、空间范围、社会秩序、力量规则、核心矛盾，以及绝不能被正文违反的边界……"><template #toolbar-actions><UiButton class="ai-function-button" variant="secondary" size="sm" type="button" data-testid="draft-foundation-world-view" :disabled="Boolean(foundationSectionRunning)" @click="requestWorldViewDraft"><StudioIcon name="spark" :size="15"/>AI 起草</UiButton></template></AnnotatedDocumentEditor></div>
<GenerationPreviewPanel v-if="foundationSectionRunning === 'characters'" :preview="foundationGenerationPreview" label="人物名单" /><CharacterWorkbench v-if="active === 'characters'" :characters="foundation.characters || []" :busy="busy" :save-character="saveFoundation" :drafting="foundationSectionRunning === 'characters'" :generate-characters="(mode: 'replace' | 'append') => generateFoundationSection('characters', mode)" @deleted="toast = $event" @request-generation="characterChoiceOpen = true" />

<div v-if="active === 'realms'" class="structured-editor narrow archive-page" data-testid="realm-config-page"><GenerationPreviewPanel v-if="foundationSectionRunning === 'realms'" :preview="foundationGenerationPreview" label="境界" />
  <ArchivePageHeader eyebrow="03 / POWER SYSTEM · 本书设定" title="力量与境界">
    <template #context><label class="inline-preference"><input v-assist-field="{ id: 'AppShell.foundation.useRealms', read: () => foundation.useRealms, write: value => { foundation.useRealms = Boolean(value) }, identity: () => foundation }" v-model="foundation.useRealms" type="checkbox">启用境界等级</label></template>
    <div class="foundation-actions"><UiButton class="ai-function-button" variant="secondary" size="sm" type="button" data-testid="draft-foundation-realms" :disabled="Boolean(foundationSectionRunning)" @click="generateFoundationSection('realms')"><StudioIcon name="spark" :size="15"/>{{ foundationSectionRunning === 'realms' ? '正在起草…' : 'AI 起草境界' }}</UiButton><UiButton variant="secondary" size="sm" type="button" data-testid="add-realm-level" @click="addRealm"><StudioIcon name="plus" :size="15"/>添加境界</UiButton><small class="foundation-save-state" :data-state="foundationSaveState" role="status">{{ foundationSaveLabel }}</small></div>
  </ArchivePageHeader>
  <section class="power-system-overview"><label>力量体系总述<textarea v-assist-field="{ id: 'AppShell.powerSystem.overview', read: () => powerSystem.overview, write: value => { powerSystem.overview = String(value) }, identity: () => powerSystem }" v-model="powerSystem.overview" placeholder="描述力量来源、成长代价、职业路径或能力边界……"></textarea></label></section>
  <div class="realm-list"><section v-for="(item, index) in realms" :key="item.id" class="realm-row"><b>{{ Number(index) + 1 }}</b><input v-assist-field="{ id: 'Realm.name', read: () => item.name, write: value => { item.name = String(value) }, identity: () => item }" v-model="item.name" :aria-label="`第 ${Number(index) + 1} 层境界名称`" placeholder="境界名称"><textarea v-assist-field="{ id: 'Realm.description', read: () => item.description, write: value => { item.description = String(value) }, identity: () => item }" v-model="item.description" :aria-label="`第 ${Number(index) + 1} 层境界边界`" placeholder="能力边界、突破条件、典型表现"></textarea><UiButton variant="danger" icon-only type="button" :aria-label="`删除第 ${Number(index) + 1} 层境界`" @click="realms.splice(index, 1)"><StudioIcon name="close" :size="16"/></UiButton></section></div>
</div>

<div v-if="active === 'system'" class="document-editor system-config-editor archive-page" data-testid="system-ui-config-page"><GenerationPreviewPanel v-if="foundationSectionRunning === 'systemTemplate'" :preview="foundationGenerationPreview" label="系统模板" /><ArchivePageHeader eyebrow="03 / SYSTEM TEMPLATE · 本书设定" title="金手指与系统界面"><template #context><label class="inline-preference"><input v-assist-field="{ id: 'AppShell.foundation.useSystem', read: () => foundation.useSystem, write: value => { foundation.useSystem = Boolean(value) }, identity: () => foundation }" v-model="foundation.useSystem" type="checkbox">启用系统界面</label></template><div class="foundation-actions"><UiButton class="ai-function-button" variant="secondary" size="sm" type="button" data-testid="draft-foundation-system-template" :disabled="Boolean(foundationSectionRunning)" @click="generateFoundationSection('systemTemplate')"><StudioIcon name="spark" :size="15"/>{{ foundationSectionRunning === 'systemTemplate' ? '正在起草…' : 'AI 起草模板' }}</UiButton><small class="foundation-save-state" :data-state="foundationSaveState" role="status">{{ foundationSaveLabel }}</small></div></ArchivePageHeader><section class="power-system-overview"><label>金手指 / 特殊优势总述<textarea v-assist-field="{ id: 'AppShell.cheatSystem.overview', read: () => cheatSystem.overview, write: value => { cheatSystem.overview = String(value) }, identity: () => cheatSystem }" v-model="cheatSystem.overview" placeholder="描述主角独有的知识、天赋、道具、系统或信息差，以及限制、代价和不能做到的事……"></textarea></label></section><div class="system-template-workbench"><label class="system-template-editor">系统界面固定模板<textarea v-assist-field="{ id: 'AppShell.systemTemplate', read: () => systemTemplate, write: value => { systemTemplate = String(value) } }" v-model="systemTemplate" class="longform code-like" aria-label="系统界面模板"></textarea><small v-if="!foundation.useSystem">未启用：生成时不使用系统弹窗。</small><small v-else>正文出现系统提示时必须严格套用此模板，不得临时更换排列或标题。</small></label><section class="system-template-preview" aria-label="系统界面模板预览"><header><span>固定样式预览</span><small>预览保留占位符。</small></header><pre>{{ systemTemplate || '模板尚未填写' }}</pre></section></div></div>
</template>
