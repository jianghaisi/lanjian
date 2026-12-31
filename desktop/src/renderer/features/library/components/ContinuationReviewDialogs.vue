<script setup lang="ts">
import DialogTransition from '../../../ui/DialogTransition.vue'
import StudioIcon from '../../../ui/StudioIcon.vue'
import { useWorkspace } from '../../../app/workspace-context'

/** 续写导入时逐项核对作品定义、既有情节、人物、设定与大纲的预览框。 */
const workspace = useWorkspace()
const {
  continuationProjectDefinitionPreview,
  busy,
  confirmContinuationProjectDefinitionAdoption,
  continuationExistingPlotPreview,
  continuationExistingPlotDraft,
  confirmContinuationExistingPlotAdoption,
  closeContinuationCharacterEditor,
  continuationCharacterEditorOpen,
  continuationCharacterDraft,
  continuationCharacterPreview,
  previewContinuationCharacterImpact,
  confirmContinuationCharacterAdoption,
  continuationWorldViewPreview,
  confirmContinuationWorldViewAdoption,
  continuationPowerSystemPreview,
  confirmContinuationPowerSystemAdoption,
  continuationCheatSystemPreview,
  confirmContinuationCheatSystemAdoption,
  continuationTotalOutlinePreview,
  confirmContinuationTotalOutlineAdoption,
  continuationVolumeOutlinePreview,
  confirmContinuationVolumeOutlineAdoption,
  continuationChapterOutlinePreview,
  confirmContinuationChapterOutlineAdoption
} = workspace
</script>

<template>
<DialogTransition @escape="continuationProjectDefinitionPreview = null">

<div v-if="continuationProjectDefinitionPreview" class="modal-backdrop planning-adoption-backdrop" @click.self="continuationProjectDefinitionPreview = null">

  <section class="planning-adoption-sheet continuation-definition-adoption-sheet" role="alertdialog" aria-modal="true" aria-labelledby="continuation-definition-adoption-title" data-testid="continuation-project-definition-preview">

    <header><div><p class="eyebrow">旧稿接续 · 一项一核</p><h2 id="continuation-definition-adoption-title">把候选写入本书核心设想？</h2><small>这不是整套迁移，也不会把模型判断直接变成正式大纲。当前只处理“作品定义”这一项。</small></div><button type="button" aria-label="关闭作品定义影响预览" @click="continuationProjectDefinitionPreview = null"><StudioIcon name="close" :size="18"/></button></header>

    <div class="continuation-impact-scope"><i>只改一处</i><div><b>核心设想</b><small>写入后仍可在作品定义中继续修改</small></div><span>其余 5 项保持原样</span></div>

    <div class="adoption-compare continuation-definition-compare"><article class="current"><span>当前核心设想</span><pre>{{ continuationProjectDefinitionPreview.currentCoreIdea || '尚未填写' }}</pre></article><article class="candidate"><span>准备采用的候选</span><pre>{{ continuationProjectDefinitionPreview.candidateCoreIdea || '候选为空' }}</pre></article></div>

    <section class="continuation-preserved"><header><b>明确不改动</b><span>采用时会再次核对</span></header><ul><li v-for="item in continuationProjectDefinitionPreview.preserved" :key="item"><i>✓</i><span>{{ item }}</span></li></ul></section>

    <p v-if="continuationProjectDefinitionPreview.reason" class="adoption-warning">{{ continuationProjectDefinitionPreview.reason }}</p>

    <footer><span>若候选或作品设置在预览后发生变化，本次采用会自动中止，请重新核对。</span><div><button class="text-action" type="button" @click="continuationProjectDefinitionPreview = null">返回继续修改</button><button class="seal-action small" type="button" data-testid="confirm-continuation-project-definition" :disabled="busy || !continuationProjectDefinitionPreview.canAdopt" @click="confirmContinuationProjectDefinitionAdoption"><span>只采用核心设想</span><i>定</i></button></div></footer>

  </section>

</div>

</DialogTransition>

<DialogTransition @escape="continuationExistingPlotPreview = null">

<div v-if="continuationExistingPlotPreview" class="modal-backdrop planning-adoption-backdrop" @click.self="continuationExistingPlotPreview = null">

  <section class="planning-adoption-sheet continuation-plot-adoption-sheet" role="alertdialog" aria-modal="true" aria-labelledby="continuation-plot-adoption-title" data-testid="continuation-existing-plot-preview">

    <header><div><p class="eyebrow">旧稿接续 · 逐事确认</p><h2 id="continuation-plot-adoption-title">把一项已有剧情写入正式纪事？</h2><small>模型摘要只作为起点。时间、人物、地点和事件必须由你逐项核对，确认后只新增这一条纪事。</small></div><button type="button" aria-label="关闭已有剧情确认" @click="continuationExistingPlotPreview = null"><StudioIcon name="close" :size="18"/></button></header>

    <div class="continuation-plot-fields">

      <label>时间<input v-assist-field="{ id: 'AppShell.continuationExistingPlotDraft.time', read: () => continuationExistingPlotDraft.time, write: value => { continuationExistingPlotDraft.time = String(value) }, identity: () => continuationExistingPlotDraft }" v-model="continuationExistingPlotDraft.time" data-testid="continuation-plot-time" placeholder="例如：入学第一天早晨"></label>

      <label>人物<input v-assist-field="{ id: 'AppShell.continuationExistingPlotDraft.characters', read: () => continuationExistingPlotDraft.characters, write: value => { continuationExistingPlotDraft.characters = String(value) }, identity: () => continuationExistingPlotDraft }" v-model="continuationExistingPlotDraft.characters" data-testid="continuation-plot-characters" placeholder="例如：林知夏、同桌"></label>

      <label>地点<input v-assist-field="{ id: 'AppShell.continuationExistingPlotDraft.location', read: () => continuationExistingPlotDraft.location, write: value => { continuationExistingPlotDraft.location = String(value) }, identity: () => continuationExistingPlotDraft }" v-model="continuationExistingPlotDraft.location" data-testid="continuation-plot-location" placeholder="例如：示例中学教室"></label>

      <label class="wide">事件<textarea v-assist-field="{ id: 'AppShell.continuationExistingPlotDraft.event', read: () => continuationExistingPlotDraft.event, write: value => { continuationExistingPlotDraft.event = String(value) }, identity: () => continuationExistingPlotDraft }" v-model="continuationExistingPlotDraft.event" data-testid="continuation-plot-event"></textarea></label>

    </div>

    <details v-if="continuationExistingPlotPreview.evidence.length" class="continuation-plot-evidence"><summary>核对 {{ continuationExistingPlotPreview.evidence.length }} 条原文证据</summary><blockquote v-for="item in continuationExistingPlotPreview.evidence" :key="`${item.fileName}:${item.excerpt}`"><b>{{ item.fileName }}</b><span>{{ item.excerpt }}</span></blockquote></details>

    <p v-if="continuationExistingPlotPreview.reason" class="adoption-warning">{{ continuationExistingPlotPreview.reason }}</p>

    <footer><span>若候选或正式纪事在预览后变化，本次确认会自动中止。人物卡、设定、大纲和正文不会改变。</span><div><button class="text-action" type="button" @click="continuationExistingPlotPreview = null">返回继续修改</button><button class="seal-action small" type="button" data-testid="confirm-continuation-existing-plot" :disabled="busy || !continuationExistingPlotPreview.canAdopt || !continuationExistingPlotDraft.time.trim() || !continuationExistingPlotDraft.characters.trim() || !continuationExistingPlotDraft.location.trim() || !continuationExistingPlotDraft.event.trim()" @click="confirmContinuationExistingPlotAdoption"><span>只确认这一项纪事</span><i>事</i></button></div></footer>

  </section>

</div>

</DialogTransition>

<DialogTransition @escape="closeContinuationCharacterEditor">

<div v-if="continuationCharacterEditorOpen" class="modal-backdrop planning-adoption-backdrop" @click.self="closeContinuationCharacterEditor">

  <section class="planning-adoption-sheet continuation-character-adoption-sheet" role="alertdialog" aria-modal="true" aria-labelledby="continuation-character-adoption-title" data-testid="continuation-character-editor">

    <header><div><p class="eyebrow">旧稿接续 · 逐人立传</p><h2 id="continuation-character-adoption-title">核对一位人物的稳定锚点</h2><small>只保存姓名、初始定位与人物弧方向。地点、关系、目标、实力和生死等动态状态仍由采用后的正文逐章结算。</small></div><button type="button" aria-label="关闭人物确认" @click="closeContinuationCharacterEditor"><StudioIcon name="close" :size="18"/></button></header>

    <div class="continuation-character-fields">

      <label>人物名<input v-assist-field="{ id: 'AppShell.continuationCharacterDraft.name', read: () => continuationCharacterDraft.name, write: value => { continuationCharacterDraft.name = String(value); continuationCharacterPreview = null }, identity: () => continuationCharacterDraft }" v-model="continuationCharacterDraft.name" data-testid="continuation-character-name" maxlength="120" placeholder="例如：林知夏" @input="continuationCharacterPreview = null"></label>

      <label>初始角色定位<input v-assist-field="{ id: 'AppShell.continuationCharacterDraft.role', read: () => continuationCharacterDraft.role, write: value => { continuationCharacterDraft.role = String(value); continuationCharacterPreview = null }, identity: () => continuationCharacterDraft }" v-model="continuationCharacterDraft.role" data-testid="continuation-character-role" maxlength="1000" placeholder="例如：努力维持普通生活的高中生" @input="continuationCharacterPreview = null"></label>

      <label class="wide">人物弧方向<textarea v-assist-field="{ id: 'AppShell.continuationCharacterDraft.arcSeed', read: () => continuationCharacterDraft.arcSeed, write: value => { continuationCharacterDraft.arcSeed = String(value); continuationCharacterPreview = null }, identity: () => continuationCharacterDraft }" v-model="continuationCharacterDraft.arcSeed" data-testid="continuation-character-arc" maxlength="5000" placeholder="写方向，不要把未来变化写成已经发生的事实" @input="continuationCharacterPreview = null"></textarea></label>

    </div>

    <div v-if="continuationCharacterPreview" class="continuation-character-impact" data-testid="continuation-character-preview">

      <i>{{ ({ create: '新', enrich: '补', update: '改', keep: '同' } as Record<string, string>)[continuationCharacterPreview.action] }}</i>

      <div><b>{{ ({ create: '建立新人物锚点', enrich: '补充现有人物锚点', update: '更新现有人物锚点', keep: '人物锚点内容一致' } as Record<string, string>)[continuationCharacterPreview.action] }}</b><small>已有 {{ continuationCharacterPreview.affected.existingAnchors }} 人 · 动态快照 {{ continuationCharacterPreview.affected.dynamicSnapshots }} 份 · 待核冲突 {{ continuationCharacterPreview.affected.pendingConflicts }} 项</small><p v-if="continuationCharacterPreview.current">当前：{{ continuationCharacterPreview.current.role || '未定定位' }}；{{ continuationCharacterPreview.current.arcSeed || '未定人物弧' }}</p></div>

      <em>正文状态不变</em>

    </div>

    <details v-if="continuationCharacterPreview?.evidence.length" class="continuation-plot-evidence"><summary>核对 {{ continuationCharacterPreview.evidence.length }} 条原文证据</summary><blockquote v-for="item in continuationCharacterPreview.evidence" :key="`${item.fileName}:${item.excerpt}`"><b>{{ item.fileName }}</b><span>{{ item.excerpt }}</span></blockquote></details>

    <p v-if="continuationCharacterPreview?.reason" class="adoption-warning">{{ continuationCharacterPreview.reason }}</p>

    <footer><span>{{ continuationCharacterPreview ? '预览后若候选或正式人物锚点发生变化，确认会自动中止。' : '先补齐三项内容并预览影响；不会从模型摘要中自动拆人物。' }}</span><div><button class="text-action" type="button" @click="closeContinuationCharacterEditor">返回候选</button><button v-if="!continuationCharacterPreview" class="ink-action compact-search" type="button" data-testid="preview-continuation-character" :disabled="busy || !continuationCharacterDraft.name.trim() || !continuationCharacterDraft.role.trim() || !continuationCharacterDraft.arcSeed.trim()" @click="previewContinuationCharacterImpact">预览人物影响</button><button v-else class="seal-action small" type="button" data-testid="confirm-continuation-character" :disabled="busy || !continuationCharacterPreview.canAdopt" @click="confirmContinuationCharacterAdoption"><span>只确认这一人</span><i>人</i></button></div></footer>

  </section>

</div>

</DialogTransition>

<DialogTransition @escape="continuationWorldViewPreview = null">

<div v-if="continuationWorldViewPreview" class="modal-backdrop planning-adoption-backdrop" @click.self="continuationWorldViewPreview = null">

  <section class="planning-adoption-sheet continuation-definition-adoption-sheet" role="alertdialog" aria-modal="true" aria-labelledby="continuation-world-view-adoption-title" data-testid="continuation-world-view-preview">

    <header><div><p class="eyebrow">旧稿接续 · 天地留白</p><h2 id="continuation-world-view-adoption-title">采用这段世界观开放描述？</h2><small>世界观可以先写大方向，再随创作继续生长；这里不会自动扩展成僵硬规则或结构化表格。</small></div><button type="button" aria-label="关闭世界观影响预览" @click="continuationWorldViewPreview = null"><StudioIcon name="close" :size="18"/></button></header>

    <div class="continuation-impact-scope"><i>只改一处</i><div><b>本书世界观</b><small>采用后仍可在设定页继续修改</small></div><span>其他正式内容保持原样</span></div>

    <p class="adoption-warning">只采用原稿中有证据的开放描述；力量体系、境界表、金手指、人物、纪事、三级大纲和正文都不会改变。</p>

    <div class="adoption-compare continuation-definition-compare"><article class="current"><span>当前本书世界观</span><pre>{{ continuationWorldViewPreview.currentWorldView || '尚未填写' }}</pre></article><article class="candidate"><span>准备采用的候选</span><pre>{{ continuationWorldViewPreview.candidateWorldView || '候选为空' }}</pre></article></div>

    <section class="continuation-preserved"><header><b>明确不改动</b><span>采用时会再次核对</span></header><ul><li v-for="item in continuationWorldViewPreview.preserved" :key="item"><i>✓</i><span>{{ item }}</span></li></ul></section>

    <details v-if="continuationWorldViewPreview.evidence.length" class="continuation-plot-evidence"><summary>核对 {{ continuationWorldViewPreview.evidence.length }} 条原文证据</summary><blockquote v-for="item in continuationWorldViewPreview.evidence" :key="`${item.fileName}:${item.excerpt}`"><b>{{ item.fileName }}</b><span>{{ item.excerpt }}</span></blockquote></details>

    <p v-if="continuationWorldViewPreview.reason" class="adoption-warning">{{ continuationWorldViewPreview.reason }}</p>

    <footer><span>若候选或本书设定在预览后发生变化，本次采用会自动中止，请重新核对。</span><div><button class="text-action" type="button" @click="continuationWorldViewPreview = null">返回继续修改</button><button class="seal-action small" type="button" data-testid="confirm-continuation-world-view" :disabled="busy || !continuationWorldViewPreview.canAdopt" @click="confirmContinuationWorldViewAdoption"><span>{{ continuationWorldViewPreview.changes ? '只采用世界观描述' : '记录世界观一致' }}</span><i>界</i></button></div></footer>

  </section>

</div>

</DialogTransition>

<DialogTransition @escape="continuationPowerSystemPreview = null">

<div v-if="continuationPowerSystemPreview" class="modal-backdrop planning-adoption-backdrop" @click.self="continuationPowerSystemPreview = null">

  <section class="planning-adoption-sheet power-system-adoption-sheet" role="alertdialog" aria-modal="true" aria-labelledby="continuation-power-system-adoption-title" data-testid="continuation-power-system-preview">

    <header><div><p class="eyebrow">旧稿接续 · 力量脉络</p><h2 id="continuation-power-system-adoption-title">采用这段力量体系总述？</h2><small>这里只保存可以继续修改的大方向，不会把摘要擅自拆成境界等级，也不会替作者开启修炼体系。</small></div><button type="button" aria-label="关闭力量体系影响预览" @click="continuationPowerSystemPreview = null"><StudioIcon name="close" :size="18"/></button></header>

    <div class="adoption-compare continuation-definition-compare"><article class="current"><span>当前力量体系总述</span><pre>{{ continuationPowerSystemPreview.currentOverview || '尚未填写' }}</pre></article><article class="candidate"><span>准备采用的候选</span><pre>{{ continuationPowerSystemPreview.candidateOverview || '候选为空' }}</pre></article></div>

    <section class="continuation-preserved"><header><b>境界配置保持独立</b><span>采用时不会改动</span></header><ul><li><i>✓</i><span>现有境界等级 {{ continuationPowerSystemPreview.preserved.realmLevels }} 项，原样保留</span></li><li><i>✓</i><span>境界系统{{ continuationPowerSystemPreview.preserved.realmsEnabled ? '保持启用' : '保持关闭' }}</span></li><li><i>✓</i><span>世界观、特殊优势、系统模板、大纲与正文全部保留</span></li></ul></section>

    <details v-if="continuationPowerSystemPreview.evidence.length" class="continuation-plot-evidence"><summary>核对 {{ continuationPowerSystemPreview.evidence.length }} 条原文证据</summary><blockquote v-for="item in continuationPowerSystemPreview.evidence" :key="`${item.fileName}:${item.excerpt}`"><b>{{ item.fileName }}</b><span>{{ item.excerpt }}</span></blockquote></details>

    <p v-if="continuationPowerSystemPreview.reason" class="adoption-warning">{{ continuationPowerSystemPreview.reason }}</p>

    <footer><span>若候选或力量体系总述在预览后变化，本次采用会自动中止，请重新核对。</span><div><button class="text-action" type="button" @click="continuationPowerSystemPreview = null">返回继续修改</button><button class="seal-action small" type="button" data-testid="confirm-continuation-power-system" :disabled="busy || !continuationPowerSystemPreview.canAdopt" @click="confirmContinuationPowerSystemAdoption"><span>{{ continuationPowerSystemPreview.changes ? '只采用体系总述' : '记录总述一致' }}</span><i>力</i></button></div></footer>

  </section>

</div>

</DialogTransition>

<DialogTransition @escape="continuationCheatSystemPreview = null">

<div v-if="continuationCheatSystemPreview" class="modal-backdrop planning-adoption-backdrop" @click.self="continuationCheatSystemPreview = null">

  <section class="planning-adoption-sheet power-system-adoption-sheet" role="alertdialog" aria-modal="true" aria-labelledby="continuation-cheat-system-adoption-title" data-testid="continuation-cheat-system-preview">

    <header><div><p class="eyebrow">旧稿接续 · 奇策留白</p><h2 id="continuation-cheat-system-adoption-title">采用这段特殊优势总述？</h2><small>这里只保存能力或特殊优势的大方向，不会替作者启用系统，也不会把摘要编成新的界面模板。</small></div><button type="button" aria-label="关闭特殊优势影响预览" @click="continuationCheatSystemPreview = null"><StudioIcon name="close" :size="18"/></button></header>

    <div class="adoption-compare continuation-definition-compare"><article class="current"><span>当前特殊优势总述</span><pre>{{ continuationCheatSystemPreview.currentOverview || '尚未填写' }}</pre></article><article class="candidate"><span>准备采用的候选</span><pre>{{ continuationCheatSystemPreview.candidateOverview || '候选为空' }}</pre></article></div>

    <section class="continuation-preserved"><header><b>系统配置保持独立</b><span>采用时不会改动</span></header><ul><li><i>✓</i><span>系统功能{{ continuationCheatSystemPreview.preserved.systemEnabled ? '保持启用' : '保持关闭' }}</span></li><li><i>✓</i><span>固定显示模板{{ continuationCheatSystemPreview.preserved.templateConfigured ? '已配置并原样保留' : '当前为空，仍保持为空' }}</span></li><li><i>✓</i><span>世界观、力量与境界、大纲和正文全部保留</span></li></ul></section>

    <details v-if="continuationCheatSystemPreview.evidence.length" class="continuation-plot-evidence"><summary>核对 {{ continuationCheatSystemPreview.evidence.length }} 条原文证据</summary><blockquote v-for="item in continuationCheatSystemPreview.evidence" :key="`${item.fileName}:${item.excerpt}`"><b>{{ item.fileName }}</b><span>{{ item.excerpt }}</span></blockquote></details>

    <p v-if="continuationCheatSystemPreview.reason" class="adoption-warning">{{ continuationCheatSystemPreview.reason }}</p>

    <footer><span>若候选或特殊优势总述在预览后变化，本次采用会自动中止，请重新核对。</span><div><button class="text-action" type="button" @click="continuationCheatSystemPreview = null">返回继续修改</button><button class="seal-action small" type="button" data-testid="confirm-continuation-cheat-system" :disabled="busy || !continuationCheatSystemPreview.canAdopt" @click="confirmContinuationCheatSystemAdoption"><span>{{ continuationCheatSystemPreview.changes ? '只采用优势总述' : '记录总述一致' }}</span><i>奇</i></button></div></footer>

  </section>

</div>

</DialogTransition>

<DialogTransition @escape="continuationTotalOutlinePreview = null">

<div v-if="continuationTotalOutlinePreview" class="modal-backdrop planning-adoption-backdrop" @click.self="continuationTotalOutlinePreview = null">

  <section class="planning-adoption-sheet" role="alertdialog" aria-modal="true" aria-labelledby="continuation-total-outline-adoption-title" data-testid="continuation-total-outline-preview">

    <header><div><p class="eyebrow">旧稿接续 · 总纲定稿</p><h2 id="continuation-total-outline-adoption-title">把旧稿总纲放入正式编辑区？</h2><small>这是总纲承接，不是自动确认。采用后仍待复核，作者确认前不会继续生成卷纲、章纲或正文。</small></div><button type="button" aria-label="关闭总纲影响预览" @click="continuationTotalOutlinePreview = null"><StudioIcon name="close" :size="18"/></button></header>

    <div class="adoption-impact-strip"><div><span>当前总纲版本</span><b>第 {{ continuationTotalOutlinePreview.affected.currentRevision }} 版</b></div><div><span>确认状态</span><b>{{ continuationTotalOutlinePreview.affected.totalConfirmed ? '已确认，改动后需重审' : '尚未确认' }}</b></div><div><span>下游内容</span><b>{{ continuationTotalOutlinePreview.affected.volumeOutlines }} 卷纲 · {{ continuationTotalOutlinePreview.affected.chapterOutlines }} 章纲</b></div></div>

    <p class="adoption-warning">只更新全书总纲正文。六类前置事实会在确认时再次核对；采用不会创建、删除或改写任何卷纲、章纲、章节正文。</p>

    <div class="adoption-compare"><article class="current"><span>当前正式总纲</span><pre>{{ continuationTotalOutlinePreview.currentOutline || '尚未填写' }}</pre></article><article class="candidate"><span>准备采用的旧稿候选</span><pre>{{ continuationTotalOutlinePreview.candidateOutline || '候选为空' }}</pre></article></div>

    <details v-if="continuationTotalOutlinePreview.evidence.length" class="continuation-plot-evidence"><summary>核对 {{ continuationTotalOutlinePreview.evidence.length }} 条原文证据</summary><blockquote v-for="item in continuationTotalOutlinePreview.evidence" :key="`${item.fileName}:${item.excerpt}`"><b>{{ item.fileName }}</b><span>{{ item.excerpt }}</span></blockquote></details>

    <p v-if="continuationTotalOutlinePreview.reason" class="adoption-warning">{{ continuationTotalOutlinePreview.reason }}</p>

    <footer><span>预览后若候选、正式总纲或任一前置事实发生变化，本次采用会自动中止。</span><div><button class="text-action" type="button" @click="continuationTotalOutlinePreview = null">返回继续修改</button><button class="seal-action small" type="button" data-testid="confirm-continuation-total-outline" :disabled="busy || !continuationTotalOutlinePreview.canAdopt" @click="confirmContinuationTotalOutlineAdoption"><span>{{ continuationTotalOutlinePreview.changes ? '只采用为正式总纲' : '记录总纲一致' }}</span><i>纲</i></button></div></footer>

  </section>

</div>

</DialogTransition>

<DialogTransition @escape="continuationVolumeOutlinePreview = null">

<div v-if="continuationVolumeOutlinePreview" class="modal-backdrop planning-adoption-backdrop" @click.self="continuationVolumeOutlinePreview = null">

  <section class="planning-adoption-sheet" role="alertdialog" aria-modal="true" aria-labelledby="continuation-volume-outline-adoption-title" data-testid="continuation-volume-outline-preview">

    <header><div><p class="eyebrow">旧稿接续 · 逐卷落点</p><h2 id="continuation-volume-outline-adoption-title">写入第 {{ continuationVolumeOutlinePreview.volume }} 卷《{{ continuationVolumeOutlinePreview.volumeTitle }}》？</h2><small>这是作者明确选择的目标卷。采用后仍待本卷复核，不会自动生成章纲或正文。</small></div><button type="button" aria-label="关闭卷纲影响预览" @click="continuationVolumeOutlinePreview = null"><StudioIcon name="close" :size="18"/></button></header>

    <div class="adoption-impact-strip"><div><span>目标卷版本</span><b>第 {{ continuationVolumeOutlinePreview.affected.currentRevision }} 版</b></div><div><span>确认状态</span><b>{{ continuationVolumeOutlinePreview.affected.volumeConfirmed ? '已确认，改动后需重审' : '尚未确认' }}</b></div><div><span>保持不变</span><b>{{ continuationVolumeOutlinePreview.affected.siblingVolumeOutlines }} 个其他卷纲 · {{ continuationVolumeOutlinePreview.affected.chapterOutlines }} 章纲</b></div></div>

    <p class="adoption-warning">父级总纲会在写入前再次核对。只替换当前选择卷的卷纲正文，不创建卷、不移动事件、不改章节内容。</p>

    <div class="adoption-compare"><article class="current"><span>当前正式卷纲</span><pre>{{ continuationVolumeOutlinePreview.currentOutline || '尚未填写' }}</pre></article><article class="candidate"><span>准备采用的旧稿候选</span><pre>{{ continuationVolumeOutlinePreview.candidateOutline || '候选为空' }}</pre></article></div>

    <details v-if="continuationVolumeOutlinePreview.evidence.length" class="continuation-plot-evidence"><summary>核对 {{ continuationVolumeOutlinePreview.evidence.length }} 条原文证据</summary><blockquote v-for="item in continuationVolumeOutlinePreview.evidence" :key="`${item.fileName}:${item.excerpt}`"><b>{{ item.fileName }}</b><span>{{ item.excerpt }}</span></blockquote></details>

    <p v-if="continuationVolumeOutlinePreview.reason" class="adoption-warning">{{ continuationVolumeOutlinePreview.reason }}</p>

    <footer><span>若候选、父级总纲或目标卷纲在预览后变化，本次采用会自动中止。</span><div><button class="text-action" type="button" @click="continuationVolumeOutlinePreview = null">返回重新选择</button><button class="seal-action small" type="button" data-testid="confirm-continuation-volume-outline" :disabled="busy || !continuationVolumeOutlinePreview.canAdopt" @click="confirmContinuationVolumeOutlineAdoption"><span>{{ continuationVolumeOutlinePreview.changes ? '只采用到本卷' : '记录本卷一致' }}</span><i>卷</i></button></div></footer>

  </section>

</div>

</DialogTransition>

<DialogTransition @escape="continuationChapterOutlinePreview = null">

<div v-if="continuationChapterOutlinePreview" class="modal-backdrop planning-adoption-backdrop" @click.self="continuationChapterOutlinePreview = null">

  <section class="planning-adoption-sheet" role="alertdialog" aria-modal="true" aria-labelledby="continuation-chapter-outline-adoption-title" data-testid="continuation-chapter-outline-preview">

    <header><div><p class="eyebrow">旧稿接续 · 逐章落点</p><h2 id="continuation-chapter-outline-adoption-title">写入第 {{ continuationChapterOutlinePreview.chapterPosition }} 章《{{ continuationChapterOutlinePreview.chapterTitle }}》？</h2><small>本章已明确归入第 {{ continuationChapterOutlinePreview.volume }} 卷《{{ continuationChapterOutlinePreview.volumeTitle }}》。采用后仍需章纲结构审核与 ChapterContract 确认。</small></div><button type="button" aria-label="关闭章纲影响预览" @click="continuationChapterOutlinePreview = null"><StudioIcon name="close" :size="18"/></button></header>

    <div class="adoption-impact-strip"><div><span>本章正文</span><b>保持 {{ continuationChapterOutlinePreview.affected.manuscriptWordCount }} 字不变</b></div><div><span>当前章纲</span><b>{{ continuationChapterOutlinePreview.affected.chapterConfirmed ? '已确认，改动后需重审' : '尚未确认' }}</b></div><div><span>其他章纲</span><b>保留 {{ continuationChapterOutlinePreview.affected.siblingChapterOutlines }} 章</b></div></div>

    <p class="adoption-warning">写入前会再次核对候选、目标章纲、正式总纲和目标卷纲。不会创建章节，不会改标题、正文、父级大纲或其他章纲。</p>

    <div class="adoption-compare"><article class="current"><span>当前正式章纲</span><pre>{{ continuationChapterOutlinePreview.currentOutline || '尚未填写' }}</pre></article><article class="candidate"><span>准备采用的旧稿候选</span><pre>{{ continuationChapterOutlinePreview.candidateOutline || '候选为空' }}</pre></article></div>

    <details v-if="continuationChapterOutlinePreview.evidence.length" class="continuation-plot-evidence"><summary>核对 {{ continuationChapterOutlinePreview.evidence.length }} 条原文证据</summary><blockquote v-for="item in continuationChapterOutlinePreview.evidence" :key="`${item.fileName}:${item.excerpt}`"><b>{{ item.fileName }}</b><span>{{ item.excerpt }}</span></blockquote></details>

    <p v-if="continuationChapterOutlinePreview.reason" class="adoption-warning">{{ continuationChapterOutlinePreview.reason }}</p>

    <footer><span>采用只是把候选写入本章章纲；必须在谋篇中人工确认本版，才能开放正文生成。</span><div><button class="text-action" type="button" @click="continuationChapterOutlinePreview = null">返回重新选择</button><button class="seal-action small" type="button" data-testid="confirm-continuation-chapter-outline" :disabled="busy || !continuationChapterOutlinePreview.canAdopt" @click="confirmContinuationChapterOutlineAdoption"><span>{{ continuationChapterOutlinePreview.changes ? '只采用到本章' : '记录本章一致' }}</span><i>章</i></button></div></footer>

  </section>

</div>

</DialogTransition>
</template>
