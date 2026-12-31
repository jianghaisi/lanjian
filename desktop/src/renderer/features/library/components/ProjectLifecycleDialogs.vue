<script setup lang="ts">
import { computed } from 'vue'
import LibraryDialogTransition from './LibraryDialogTransition.vue'
import StudioIcon from '../../../ui/StudioIcon.vue'
import DialogTransition from '../../../ui/DialogTransition.vue'
import {
  channelForGenre,
  genreChannels,
  genresForChannel,
  subgenresForGenre,
  type GenreChannel
} from '../../../../contracts/worldbuilding/genre-catalog'
import { useWorkspace } from '../../../app/workspace-context'

/** 新建作品与移入回收站的对话框。 */
const workspace = useWorkspace()
const {
  busy,
  closeCreateProject,
  showCreate,
  createProject,
  partialCreation,
  createErrors,
  createForm,
  desktop,
  chooseCreateFolder,
  projectTrashTarget,
  trashProject,
  projectTrashConfirmation,
  // 模板里的 ref="createNameInput" 只会绑定到本组件 setup 中的同名 ref。
  createNameInput
} = workspace
const activeCreateChannel = computed<GenreChannel>(() => channelForGenre(createForm.value.genre))
const createGenreOptions = computed(() => genresForChannel(activeCreateChannel.value))
const createSubgenreOptions = computed(() => subgenresForGenre(createForm.value.genre).map(([label]) => label))
function changeCreateGenre() {
  if (!createSubgenreOptions.value.includes(createForm.value.subgenre)) createForm.value.subgenre = ''
}
function selectCreateChannel(channel: GenreChannel) {
  const list = genresForChannel(channel)
  if (!list.some((item) => item.id === createForm.value.genre)) {
    createForm.value.genre = list[0]?.id ?? '玄幻'
  }
  changeCreateGenre()
}
</script>

<template>
<LibraryDialogTransition @escape="!busy && closeCreateProject()">

<div v-if="showCreate" class="modal-backdrop" @click.self="closeCreateProject">

  <form class="modal create-book-modal" role="dialog" aria-modal="true" aria-labelledby="create-project-title" novalidate @submit.prevent="createProject">

    <header><div><h2 id="create-project-title">新建作品</h2></div><button type="button" aria-label="关闭" :disabled="busy" @click="closeCreateProject"><StudioIcon name="close" :size="18"/></button></header>

    <div class="create-book-fields">

    <p v-if="partialCreation" role="alert">{{ partialCreation.message }} 这次只重试原创建操作，不使用下面修改后的书名或位置。</p>

    <label :class="{ invalid: createErrors.name }"><span>作品名 <em>必填</em></span><input v-assist-field="{ id: 'AppShell.createForm.name', read: () => createForm.name, write: value => { createForm.name = String(value); createErrors.name = '' }, identity: () => createForm }" ref="createNameInput" v-model="createForm.name" required :aria-invalid="Boolean(createErrors.name)" :aria-describedby="createErrors.name ? 'create-name-error' : undefined" placeholder="作品名" @input="createErrors.name = ''"><small v-if="createErrors.name" id="create-name-error" class="field-error" role="alert">{{ createErrors.name }}</small></label>

    <div class="create-book-channel-row" data-testid="create-book-channel" role="group" aria-label="作品频道">
      <span class="create-book-channel-label">频道</span>
      <div class="vsc-genre-channel-tabs">
        <button
          v-for="ch in genreChannels"
          :key="ch.id"
          type="button"
          class="vsc-genre-channel-tab"
          :class="{ active: activeCreateChannel === ch.id }"
          :aria-pressed="activeCreateChannel === ch.id"
          :data-testid="`create-book-channel-${ch.id}`"
          @click="selectCreateChannel(ch.id)"
        >
          {{ ch.label }}
        </button>
      </div>
    </div>

    <div class="create-book-category-row" data-testid="create-book-category-row">
      <label><span>主类别</span><select v-model="createForm.genre" data-testid="create-book-genre" @change="changeCreateGenre"><option v-for="item in createGenreOptions" :key="item.id" :value="item.id">{{ item.label }}</option></select></label>
      <label><span>细分类</span><select v-model="createForm.subgenre" data-testid="create-book-subgenre"><option value="">暂不细分</option><option v-for="item in createSubgenreOptions" :key="item" :value="item">{{ item }}</option></select></label>
    </div>

    <label v-if="desktop?.app.platform !== 'browser'" :class="{ invalid: createErrors.parentPath }"><span>本地保存位置 <em>必填</em></span><div class="path-row"><input v-model="createForm.parentPath" readonly required :aria-invalid="Boolean(createErrors.parentPath)" :aria-describedby="createErrors.parentPath ? 'create-path-error' : undefined" placeholder="选择文件夹"><button type="button" class="text-action compact" data-testid="choose-create-folder" :disabled="busy" @click="chooseCreateFolder">选择</button></div><small v-if="createErrors.parentPath" id="create-path-error" class="field-error" role="alert">{{ createErrors.parentPath }}</small></label>

    </div>

    <footer><button type="button" class="text-action" :disabled="busy" @click="closeCreateProject">取消</button><button class="control-button primary" :disabled="busy"><StudioIcon name="plus" :size="16"/>{{ busy ? '正在创建…' : '创建空白作品' }}</button></footer>

  </form>

</div>

</LibraryDialogTransition>

<DialogTransition @escape="projectTrashTarget = null">

<div v-if="projectTrashTarget" class="modal-backdrop delete-backdrop" @click.self="projectTrashTarget = null">

  <form class="delete-sheet project-trash-sheet" role="alertdialog" aria-modal="true" aria-labelledby="project-trash-title" aria-describedby="project-trash-description" data-testid="project-trash-confirmation" @submit.prevent="trashProject">

    <h2 id="project-trash-title">把《{{ projectTrashTarget.title }}》移入{{ desktop.app.platform === 'browser' ? '回收站' : '系统回收站' }}？</h2>

    <p id="project-trash-description">{{ desktop.app.platform === 'browser' ? '作品将从书库移入回收站，正文、设定、素材和大纲都会保留，可以随时恢复。' : '这会移动整部作品目录，包括正文、设定、素材、大纲和本书配置；不会永久销毁，可以从 Windows 回收站恢复。' }}</p>

    <dl v-if="desktop.app.platform !== 'browser'"><div><dt>作品位置</dt><dd>{{ projectTrashTarget.path }}</dd></div><div><dt>本书模型密钥</dt><dd>从岚笺安全设置中移除，恢复作品后需要重新填写</dd></div></dl>

    <label class="project-trash-verification">输入作品名以确认<input v-model="projectTrashConfirmation" data-testid="project-trash-name" autocomplete="off" :placeholder="projectTrashTarget.title"></label>

    <footer><button class="text-action" type="button" @click="projectTrashTarget = null">继续保留</button><button class="trash-confirm" data-testid="confirm-trash-work-item" :disabled="busy || projectTrashConfirmation !== projectTrashTarget.title">{{ desktop.app.platform === 'browser' ? '移入回收站' : '移入系统回收站' }}</button></footer>

  </form>

</div>

</DialogTransition>
</template>
