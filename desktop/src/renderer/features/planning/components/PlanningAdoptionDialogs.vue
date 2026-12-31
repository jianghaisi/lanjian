<script setup lang="ts">
import DialogTransition from '../../../ui/DialogTransition.vue'
import StudioIcon from '../../../ui/StudioIcon.vue'
import { useWorkspace } from '../../../app/workspace-context'

/** 谋篇候选采用前的预览确认框（总纲、卷结构、卷纲、详细章纲）。 */
const workspace = useWorkspace()
const {
  planningAdoptionPreview,
  planningAdoptionBusy,
  confirmPlanningTotalAdoption,
  planningVolumeStructurePreview,
  confirmPlanningVolumeStructure,
  planningVolumeOutlinePreview,
  confirmPlanningVolumeOutlineAdoption,
  planningChapterDetailPreview,
  confirmPlanningChapterDetailAdoption
} = workspace
</script>

<template>
<DialogTransition @escape="planningAdoptionPreview = null">

<div v-if="planningAdoptionPreview" class="modal-backdrop planning-adoption-backdrop" @click.self="planningAdoptionPreview = null">

  <section class="planning-adoption-sheet" role="alertdialog" aria-modal="true" aria-labelledby="planning-adoption-title" data-testid="planning-adoption-preview">

    <header><div><p class="eyebrow">候选转正 · 先看影响</p><h2 id="planning-adoption-title">采用《{{ planningAdoptionPreview.candidate.title }}》为正式总纲？</h2><small>系统会再次核对候选和正式总纲；预览后若任一内容变化，本次采用会自动中止。</small></div><button type="button" aria-label="关闭影响预览" @click="planningAdoptionPreview = null"><StudioIcon name="close" :size="18"/></button></header>

    <div class="adoption-impact-strip">

      <div><span>正式总纲</span><b>{{ planningAdoptionPreview.current.exists ? `版本 ${planningAdoptionPreview.current.revision}` : '尚未建立' }}</b></div>

      <div><span>已有章纲</span><b>{{ planningAdoptionPreview.affected.chapterOutlines }} 份</b></div>

      <div><span>已确认卷纲</span><b>{{ planningAdoptionPreview.affected.confirmedVolumes }} 份</b></div>

    </div>

    <p v-if="planningAdoptionPreview.affected.totalConfirmation || planningAdoptionPreview.affected.confirmedVolumes || planningAdoptionPreview.affected.chapterOutlines" class="adoption-warning">采用后，旧总纲确认和依赖它的卷纲、章纲可能转为“需复核”；内容不会被删除。</p>

    <div class="adoption-compare">

      <article><span>当前正式总纲 · {{ planningAdoptionPreview.current.characterCount }} 字符</span><pre>{{ planningAdoptionPreview.current.excerpt || '尚无正式总纲' }}</pre></article>

      <article class="candidate"><span>准备采用 · {{ planningAdoptionPreview.candidate.characterCount }} 字符</span><pre>{{ planningAdoptionPreview.candidate.excerpt }}</pre></article>

    </div>

    <footer><span>本次只更新总纲；不会自动确认，也不会生成卷纲、章纲或正文。</span><div><button class="text-action" type="button" @click="planningAdoptionPreview = null">继续修改候选</button><button class="seal-action small" type="button" data-testid="confirm-total-adoption" :disabled="planningAdoptionBusy" @click="confirmPlanningTotalAdoption"><span>{{ planningAdoptionPreview.changes ? '采用为正式总纲' : '标记当前总纲已采用' }}</span><i>采</i></button></div></footer>

  </section>

</div>

</DialogTransition>

<DialogTransition @escape="planningVolumeStructurePreview = null">

<div v-if="planningVolumeStructurePreview" class="modal-backdrop planning-adoption-backdrop" @click.self="planningVolumeStructurePreview = null">

  <section class="planning-adoption-sheet volume-structure-sheet" role="alertdialog" aria-modal="true" aria-labelledby="volume-structure-title" data-testid="volume-structure-preview">

    <header><div><p class="eyebrow">篇卷立目 · 保留旧稿</p><h2 id="volume-structure-title">按候选建立 {{ planningVolumeStructurePreview.actions.length }} 卷目录？</h2><small>只同步卷号和卷名。已有卷纲正文、事件归属与候选内容都不会被覆盖或删除。</small></div><button type="button" aria-label="关闭篇卷预览" @click="planningVolumeStructurePreview = null"><StudioIcon name="close" :size="18"/></button></header>

    <div class="adoption-impact-strip"><div><span>待新建</span><b>{{ planningVolumeStructurePreview.actions.filter((item: any) => item.action === 'create').length }} 卷</b></div><div><span>待改名</span><b>{{ planningVolumeStructurePreview.actions.filter((item: any) => item.action === 'rename').length }} 卷</b></div><div><span>保留额外篇卷</span><b>{{ planningVolumeStructurePreview.preservedExtraVolumes.length }} 卷</b></div></div>

    <p class="adoption-warning">篇卷结构属于总纲的一部分。实际发生新建或改名后，总纲确认会转为“需复核”；这是预期的安全门禁。</p>

    <div v-if="planningVolumeStructurePreview.conflicts.length" class="structure-conflicts"><b>暂不能建立</b><span v-for="item in planningVolumeStructurePreview.conflicts" :key="item">{{ item }}</span></div>

    <ol class="volume-structure-actions"><li v-for="item in planningVolumeStructurePreview.actions" :key="item.order" :class="item.action"><i>{{ String(item.order).padStart(2, '0') }}</i><span><b>{{ item.toTitle }}</b><small>{{ item.action === 'create' ? '新建篇卷目录' : item.action === 'rename' ? `由“${item.fromTitle}”改名；原卷纲正文保留` : '卷号与卷名已经一致' }}</small></span><em>{{ item.action === 'create' ? '新建' : item.action === 'rename' ? '改名' : '保留' }}</em></li></ol>

    <p v-if="planningVolumeStructurePreview.preservedExtraVolumes.length" class="preserved-volumes">当前书稿额外篇卷将原样保留：{{ planningVolumeStructurePreview.preservedExtraVolumes.map((item: any) => `第 ${item.order} 卷《${item.title}》`).join('、') }}</p>

    <footer><span>本次不写任何卷纲正文；完成后先复核并确认总纲，再逐卷采用候选卷纲。</span><div><button class="text-action" type="button" @click="planningVolumeStructurePreview = null">继续修改候选</button><button class="seal-action small" type="button" data-testid="confirm-volume-structure" :disabled="planningAdoptionBusy || planningVolumeStructurePreview.conflicts.length > 0" @click="confirmPlanningVolumeStructure"><span>{{ planningVolumeStructurePreview.changes ? '建立篇卷目录' : '记录目录已一致' }}</span><i>卷</i></button></div></footer>

  </section>

</div>

</DialogTransition>

<DialogTransition @escape="planningVolumeOutlinePreview = null">

<div v-if="planningVolumeOutlinePreview" class="modal-backdrop planning-adoption-backdrop" @click.self="planningVolumeOutlinePreview = null">

  <section class="planning-adoption-sheet volume-outline-adoption-sheet" role="alertdialog" aria-modal="true" aria-labelledby="volume-outline-adoption-title" data-testid="volume-outline-adoption-preview">

    <header><div><p class="eyebrow">逐卷转正 · 父级已锁定</p><h2 id="volume-outline-adoption-title">采用第 {{ planningVolumeOutlinePreview.order }} 卷《{{ planningVolumeOutlinePreview.candidate.title }}》？</h2><small>系统会再次核对已确认总纲、候选卷纲与正式卷纲；任一版本变化都会中止。</small></div><button type="button" aria-label="关闭卷纲影响预览" @click="planningVolumeOutlinePreview = null"><StudioIcon name="close" :size="18"/></button></header>

    <div class="adoption-impact-strip"><div><span>正式卷纲</span><b>{{ planningVolumeOutlinePreview.current.exists ? `版本 ${planningVolumeOutlinePreview.current.revision}` : '尚未写入' }}</b></div><div><span>本卷已有章纲</span><b>{{ planningVolumeOutlinePreview.affected.chapterOutlines }} 份</b></div><div><span>原确认状态</span><b>{{ planningVolumeOutlinePreview.affected.volumeConfirmation ? '将需复核' : '尚未确认' }}</b></div></div>

    <p class="adoption-warning">本次只更新这一卷的正式卷纲正文。其他篇卷、事件归属、章纲和正文都不会被改写。</p>

    <div class="adoption-compare"><article class="current"><span>当前正式卷纲 · {{ planningVolumeOutlinePreview.current.characterCount }} 字符</span><pre>{{ planningVolumeOutlinePreview.current.excerpt || '尚无正式卷纲' }}</pre></article><article class="candidate"><span>准备采用 · {{ planningVolumeOutlinePreview.candidate.characterCount }} 字符</span><pre>{{ planningVolumeOutlinePreview.candidate.excerpt }}</pre></article></div>

    <footer><span>采用不等于确认；完成后仍需在大纲页复核并正式确认本卷，才能恢复下游章纲门禁。</span><div><button class="text-action" type="button" @click="planningVolumeOutlinePreview = null">继续修改候选</button><button class="seal-action small" type="button" data-testid="confirm-volume-outline-adoption" :disabled="planningAdoptionBusy" @click="confirmPlanningVolumeOutlineAdoption"><span>{{ planningVolumeOutlinePreview.changes ? '采用本卷卷纲' : '记录本卷已采用' }}</span><i>采</i></button></div></footer>

  </section>

</div>

</DialogTransition>

<DialogTransition @escape="planningChapterDetailPreview = null">

<div v-if="planningChapterDetailPreview" class="modal-backdrop planning-adoption-backdrop" @click.self="planningChapterDetailPreview = null">

  <section class="planning-adoption-sheet chapter-detail-adoption-sheet" role="alertdialog" aria-modal="true" aria-labelledby="chapter-detail-adoption-title" data-testid="chapter-detail-adoption-preview">

    <header><div><p class="eyebrow">逐章转正 · 三重指纹复核</p><h2 id="chapter-detail-adoption-title">采用第 {{ planningChapterDetailPreview.chapterId }} 章《{{ planningChapterDetailPreview.candidate.title }}》？</h2><small>系统会在落笔前再次核对总纲、卷纲、详细章纲候选与当前正式章纲；任何一处变化都会中止。</small></div><button type="button" aria-label="关闭章纲影响预览" @click="planningChapterDetailPreview = null"><StudioIcon name="close" :size="18"/></button></header>

    <div class="adoption-impact-strip"><div><span>当前正式章纲</span><b>{{ planningChapterDetailPreview.current.exists ? `${planningChapterDetailPreview.current.characterCount} 字符` : '尚未写入' }}</b></div><div><span>剧情节拍</span><b>{{ planningChapterDetailPreview.candidate.beatCount }} 项</b></div></div>

    <p class="adoption-warning">本次只写第 {{ planningChapterDetailPreview.chapterId }} 章并登记为第 {{ planningChapterDetailPreview.volume }} 卷；不会覆盖其他章、自动确认、创建正文或启动模型。</p>

    <div class="adoption-compare"><article class="current"><span>当前正式章纲</span><pre>{{ planningChapterDetailPreview.current.excerpt || '尚无正式章纲' }}</pre></article><article class="candidate"><span>准备采用 · {{ planningChapterDetailPreview.candidate.characterCount }} 字符</span><pre>{{ planningChapterDetailPreview.candidate.excerpt }}</pre></article></div>

    <footer><span>本次只更新本章章纲；正文会使用当前已保存的章纲内容。</span><div><button class="text-action" type="button" @click="planningChapterDetailPreview = null">继续修改候选</button><button class="seal-action small" type="button" data-testid="confirm-chapter-detail-adoption" :disabled="planningAdoptionBusy" @click="confirmPlanningChapterDetailAdoption"><span>{{ planningChapterDetailPreview.changes ? '采用本章章纲' : '记录本章已采用' }}</span><i>章</i></button></div></footer>

  </section>

</div>

</DialogTransition>
</template>
