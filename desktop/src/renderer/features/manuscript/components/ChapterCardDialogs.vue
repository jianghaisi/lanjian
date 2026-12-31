<script setup lang="ts">
import DialogTransition from '../../../ui/DialogTransition.vue'
import StudioIcon from '../../../ui/StudioIcon.vue'
import { useWorkspace } from '../../../app/workspace-context'

/** 章节卡采用与编辑对话框。 */
const workspace = useWorkspace()
const {
  chapterCardSaving,
  chapterCardAdoption,
  chapterPlanning,
  chapterCardAdoptionFields,
  confirmChapterCardAdoption,
  chapterCardOpen,
  current,
  selectedId,
  selectedChapterPosition,
  chapterLifecycleLabels,
  chapterLifecycleActions,
  saveChapterCard,
  chapterDerivativeEntries,
  chapterCardDraft,
  bookProfile,
  chapterSummaryStatus,
  chapterSummaryDraft,
  saveChapterSummary
} = workspace
</script>

<template>
<DialogTransition @escape="!chapterCardSaving && (chapterCardAdoption = null)">

<div v-if="chapterCardAdoption && chapterPlanning" class="modal-backdrop chapter-card-adoption-backdrop" @click.self="!chapterCardSaving && (chapterCardAdoption = null)">

  <section class="chapter-card-adoption-sheet" role="alertdialog" aria-modal="true" aria-labelledby="chapter-card-adoption-title" data-testid="chapter-card-adoption-preview">

    <header><div><p class="eyebrow">讨论留在候选 · 选择后才进章卡</p><h2 id="chapter-card-adoption-title">采用“{{ chapterCardAdoption.option.title }}”的哪些部分？</h2><small>{{ chapterCardAdoption.option.rationale }}</small></div><button type="button" aria-label="关闭章卡候选核对" :disabled="chapterCardSaving" @click="chapterCardAdoption = null"><StudioIcon name="close" :size="18"/></button></header>

    <div class="chapter-card-reading">

    <div class="chapter-card-adoption-notice"><i>候</i><p><b>正文不会改变，正式章卡也不会被整张覆盖</b><span>逐项选择要写入的栏位。已有文字默认不勾选；节拍和人物只补入并自动去重。采用后章卡会回到“草稿”，需要你再次确认。</span></p></div>

    <div class="chapter-card-adoption-fields">

      <label v-for="field in chapterCardAdoptionFields" :key="field.key" :class="{ selected: chapterCardAdoption.selected[field.key] }">

        <input v-model="chapterCardAdoption.selected[field.key]" type="checkbox" :disabled="chapterCardSaving">

        <span class="chapter-card-field-mark">{{ chapterCardAdoption.selected[field.key] ? '取' : '留' }}</span>

        <span class="chapter-card-field-name"><b>{{ field.label }}</b><small>{{ field.action }}</small></span>

        <span class="chapter-card-field-compare"><span><i>现在</i>{{ field.current || '尚未填写' }}</span><span class="proposed"><i>候选</i>{{ field.proposed }}</span></span>

      </label>

    </div>

    </div>

    <footer><span>未选择的内容仍保留在本次讨论中，不会改动章卡。</span><div><button class="text-action" type="button" :disabled="chapterCardSaving" @click="chapterCardAdoption = null">保留讨论，不采用</button><button class="seal-action small" type="button" data-testid="confirm-chapter-card-adoption" :disabled="chapterCardSaving || !chapterCardAdoptionFields.some((field: any) => chapterCardAdoption.selected[field.key])" @click="confirmChapterCardAdoption"><span>{{ chapterCardSaving ? '正在写入…' : '写入章卡草稿' }}</span><i>取</i></button></div></footer>

  </section>

</div>

</DialogTransition>

<DialogTransition @escape="!chapterCardSaving && (chapterCardOpen = false)" :reading-key="current && selectedId ? `${current.id}:${selectedId}` : undefined">

<div v-if="chapterCardOpen && chapterPlanning" class="modal-backdrop chapter-card-backdrop" @click.self="!chapterCardSaving && (chapterCardOpen = false)">

  <section class="chapter-card-sheet" role="dialog" aria-modal="true" aria-labelledby="chapter-card-title" data-testid="chapter-card-sheet">

    <header>

      <div><p class="eyebrow">本章执行卡 · 创作计划</p><h2 id="chapter-card-title">第 {{ selectedChapterPosition }} 章怎么写</h2><small>核对目标、节拍与承接信息，保存后用于本章创作。</small></div>

      <button type="button" aria-label="关闭本章执行卡" :disabled="chapterCardSaving" @click="chapterCardOpen = false"><StudioIcon name="close" :size="18"/></button>

    </header>

    <div class="chapter-card-reading" data-dialog-reading>

    <div class="chapter-card-status-row">

      <span>章节状态</span><b>{{ chapterLifecycleLabels[chapterPlanning.lifecycleStatus] }}</b>

      <button v-for="action in chapterLifecycleActions" :key="action.value" class="text-action compact" type="button" :disabled="chapterCardSaving" @click="saveChapterCard(action.value)">{{ action.label }}</button>

    </div>

    <section class="chapter-derived-status" aria-label="本章派生资料状态" data-testid="chapter-derived-status">

      <article v-for="entry in chapterDerivativeEntries" :key="entry.id" :class="`status-${entry.state}`" :data-testid="`chapter-derived-${entry.id}`">

        <i aria-hidden="true">{{ entry.state === 'stale' ? '旧' : entry.state === 'current' ? '今' : '待' }}</i>

        <span><b>{{ entry.label }}</b><small>{{ entry.summary }}</small></span>

      </article>

    </section>

    <form class="chapter-card-form" @submit.prevent>

      <label class="wide"><span>本章目标</span><textarea v-assist-field="{ id: 'AppShell.chapterCardDraft.goal', read: () => chapterCardDraft.goal, write: value => { chapterCardDraft.goal = String(value) }, identity: () => chapterCardDraft }" v-model="chapterCardDraft.goal" maxlength="2000" placeholder="本章必须完成什么变化？"></textarea></label>

      <label><span>进入状态</span><textarea v-assist-field="{ id: 'AppShell.chapterCardDraft.entryState', read: () => chapterCardDraft.entryState, write: value => { chapterCardDraft.entryState = String(value) }, identity: () => chapterCardDraft }" v-model="chapterCardDraft.entryState" maxlength="2000" placeholder="开场时人物、地点与局面"></textarea></label>

      <label><span>退出变化</span><textarea v-assist-field="{ id: 'AppShell.chapterCardDraft.exitChange', read: () => chapterCardDraft.exitChange, write: value => { chapterCardDraft.exitChange = String(value) }, identity: () => chapterCardDraft }" v-model="chapterCardDraft.exitChange" maxlength="2000" placeholder="章末相较开场改变了什么"></textarea></label>

      <label class="wide"><span>节拍 / 场景（每行一项）</span><textarea v-assist-field="{ id: 'AppShell.chapterCardDraft.beatsText', read: () => chapterCardDraft.beatsText, write: value => { chapterCardDraft.beatsText = String(value) }, identity: () => chapterCardDraft }" v-model="chapterCardDraft.beatsText" maxlength="25000" placeholder="发现异常\n追踪线索\n被迫作出选择"></textarea></label>

      <label><span>核心冲突</span><textarea v-assist-field="{ id: 'AppShell.chapterCardDraft.conflict', read: () => chapterCardDraft.conflict, write: value => { chapterCardDraft.conflict = String(value) }, identity: () => chapterCardDraft }" v-model="chapterCardDraft.conflict" maxlength="2000"></textarea></label>

      <label><span>章末钩子</span><textarea v-assist-field="{ id: 'AppShell.chapterCardDraft.hook', read: () => chapterCardDraft.hook, write: value => { chapterCardDraft.hook = String(value) }, identity: () => chapterCardDraft }" v-model="chapterCardDraft.hook" maxlength="2000"></textarea></label>

      <label><span>出场人物</span><input v-assist-field="{ id: 'AppShell.chapterCardDraft.charactersText', read: () => chapterCardDraft.charactersText, write: value => { chapterCardDraft.charactersText = String(value) }, identity: () => chapterCardDraft }" v-model="chapterCardDraft.charactersText" maxlength="5000" placeholder="用顿号或逗号分隔"></label>

      <label><span>视角人物 / 人称</span><input v-assist-field="{ id: 'AppShell.chapterCardDraft.pointOfView', read: () => chapterCardDraft.pointOfView, write: value => { chapterCardDraft.pointOfView = String(value) }, identity: () => chapterCardDraft }" v-model="chapterCardDraft.pointOfView" maxlength="2000" :placeholder="bookProfile.defaultPov || '例如：第三人称限知，跟随主角'"></label>

      <label class="wide"><span>叙述距离</span><input v-assist-field="{ id: 'AppShell.chapterCardDraft.narrativeDistance', read: () => chapterCardDraft.narrativeDistance, write: value => { chapterCardDraft.narrativeDistance = String(value) }, identity: () => chapterCardDraft }" v-model="chapterCardDraft.narrativeDistance" maxlength="2000" :placeholder="bookProfile.narrativeDistance || '例如：近距离，贴近当下感受'"></label>

      <label class="wide"><span>章末承接摘要 <small>{{ chapterSummaryStatus }}</small></span><textarea v-assist-field="{ id: 'AppShell.chapterSummaryDraft', read: () => chapterSummaryDraft, write: value => { chapterSummaryDraft = String(value) }, identity: () => selectedId }" v-model="chapterSummaryDraft" maxlength="50000" placeholder="概括本章已发生的变化、未解线索与下一章必须承接的状态。"></textarea><button class="text-action compact" type="button" :disabled="chapterCardSaving || !chapterSummaryDraft.trim()" @click="saveChapterSummary">确认作为下一章上下文</button></label>

    </form>

    </div>

    <footer class="chapter-card-actions"><label class="chapter-card-confirm"><input v-model="chapterCardDraft.status" type="checkbox" true-value="confirmed" false-value="draft" :disabled="chapterCardSaving"><span>章卡内容已确认</span></label><div><button class="text-action" type="button" :disabled="chapterCardSaving" @click="chapterCardOpen = false">返回正文</button><button class="seal-action small" type="button" data-testid="save-chapter-card" :disabled="chapterCardSaving" @click="saveChapterCard()"><span>{{ chapterCardSaving ? '保存中…' : '保存章卡' }}</span><i>卡</i></button></div></footer>

  </section>

</div>

</DialogTransition>
</template>
