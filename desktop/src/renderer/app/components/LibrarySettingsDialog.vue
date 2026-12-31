<script setup lang="ts">
import { defineAsyncComponent } from 'vue'
import StudioIcon from '../../ui/StudioIcon.vue'
import LibrarySettingsSections from '../../features/library/components/LibrarySettingsSections.vue'
import { useWorkspace } from '../workspace-context'

/** 作品库首页的设置对话框：外观、背景壁纸、声音与模型连接。 */
const workspace = useWorkspace()
const {
  current,
  closeLibraryModels,
  desktop,
  libraryModelsOpen,
  themeChoice,
  themeError,
  selectTheme,
  saveAppearancePreferences,
  interfaceFontSize,
  setInterfaceFontSize,
  modelSettingsDirty,
  localAppearanceDialog
} = workspace
const ThemeSelector = defineAsyncComponent(() => import('./ThemeSelector.vue'))
const AppearanceVisualSettings = defineAsyncComponent(() => import('./AppearanceVisualSettings.vue'))
const AppearanceReadingSettings = defineAsyncComponent(() => import('./AppearanceReadingSettings.vue'))
const SoundPreferences = defineAsyncComponent(() => import('./SoundPreferences.vue'))
const ModelConnectionsSettings = defineAsyncComponent(() => import('../../features/models/components/ModelConnectionsSettings.vue'))
</script>

<template>
  <dialog
    v-if="!current"
    ref="localAppearanceDialog"
    class="local-appearance-dialog library-preferences-dialog"
    aria-label="作品库设置"
    data-sound-dialog
    @cancel="closeLibraryModels"
  >
    <header>
      <h2>作品库设置</h2>
      <button class="control-button secondary" type="button" aria-label="关闭外观设置" @click="closeLibraryModels">
        <StudioIcon name="close" :size="18" />
      </button>
    </header>

    <LibrarySettingsSections :models="desktop.app.platform !== 'browser'" :requested-section="libraryModelsOpen ? 'models' : 'appearance'">
      <template #appearance="{ active: appearanceActive }">
        <ThemeSelector :model-value="themeChoice" :error="themeError" @update:model-value="selectTheme" />
        <AppearanceVisualSettings :theme="themeChoice" @update:theme="selectTheme" @save="saveAppearancePreferences(false)" />
        <AppearanceReadingSettings :interface-font-size="interfaceFontSize" @update:interface-font-size="setInterfaceFontSize" @save="saveAppearancePreferences(false)" />
        <SoundPreferences :active="appearanceActive" />
      </template>

      <template #models>
        <ModelConnectionsSettings :local-api="desktop.localModels" :api="desktop.modelConnections" @dirty="modelSettingsDirty = $event" />
      </template>
    </LibrarySettingsSections>
  </dialog>
</template>
