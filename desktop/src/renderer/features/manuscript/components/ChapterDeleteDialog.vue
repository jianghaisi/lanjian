<script setup lang="ts">
import DialogTransition from '../../../ui/DialogTransition.vue'
import UiButton from '../../../ui/UiButton.vue'
import { useWorkspace } from '../../../app/workspace-context'

/** 删除章节前的确认框。 */
const workspace = useWorkspace()
const {
  cancelChapterDelete,
  showDeleteConfirm,
  chapterDeleteTarget,
  selectedId,
  chapterTitle,
  busy,
  deleteChapter
} = workspace
</script>

<template>
<DialogTransition @escape="cancelChapterDelete">

<div v-if="showDeleteConfirm && chapterDeleteTarget" class="modal-backdrop delete-backdrop" @click.self="cancelChapterDelete">

  <section class="delete-sheet" role="alertdialog" aria-modal="true" aria-labelledby="delete-title" aria-describedby="delete-description">

    <div class="delete-seal" aria-hidden="true">移</div>

    <p class="eyebrow">收卷入篓 · 尚可取回</p>

    <h2 id="delete-title">删除第 {{ chapterDeleteTarget.position }} 章《{{ chapterDeleteTarget.id === selectedId ? chapterTitle : chapterDeleteTarget.title }}》？</h2>

    <p id="delete-description">章节会从正文目录移入本书回收站，不会永久销毁。之后可以在章节栏的回收站中找到并恢复。</p>

    <dl><div><dt>正文</dt><dd>保留在章节回收站</dd></div><div><dt>章纲与历史</dt><dd>继续保留</dd></div></dl>

    <footer><UiButton variant="secondary" @click="cancelChapterDelete">继续保留</UiButton><UiButton variant="danger" :disabled="busy" @click="deleteChapter">移入回收站</UiButton></footer>

  </section>

</div>

</DialogTransition>
</template>
