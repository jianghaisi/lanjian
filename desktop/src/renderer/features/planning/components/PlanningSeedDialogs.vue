<script setup lang="ts">
import DialogTransition from '../../../ui/DialogTransition.vue'
import StudioIcon from '../../../ui/StudioIcon.vue'
import { useWorkspace } from '../../../app/workspace-context'

/** 谋篇种子（人物、世界、力量体系、金手指）采用前的预览框。 */
const workspace = useWorkspace()
const {
  planningCharacterSeedPreview,
  planningAdoptionBusy,
  confirmPlanningCharacterSeedAdoption,
  planningWorldSeedPreview,
  confirmPlanningWorldSeedAdoption,
  planningPowerSystemPreview,
  confirmPlanningPowerSystemAdoption,
  planningCheatSystemPreview,
  confirmPlanningCheatSystemAdoption
} = workspace
</script>

<template>
<DialogTransition @escape="planningCharacterSeedPreview = null">

<div v-if="planningCharacterSeedPreview" class="modal-backdrop planning-adoption-backdrop" @click.self="planningCharacterSeedPreview = null">

  <section class="planning-adoption-sheet character-seed-adoption-sheet" role="alertdialog" aria-modal="true" aria-labelledby="character-seed-adoption-title" data-testid="character-seed-adoption-preview">

    <header><div><p class="eyebrow">人物立传 · 动静分层</p><h2 id="character-seed-adoption-title">建立 {{ planningCharacterSeedPreview.actions.length }} 个人物稳定锚点？</h2><small>稳定锚点保存姓名、初始定位和人物弧方向；正文形成的动态状态与逐字证据原样保留。</small></div><button type="button" aria-label="关闭人物锚点预览" @click="planningCharacterSeedPreview = null"><StudioIcon name="close" :size="18"/></button></header>

    <div class="adoption-impact-strip"><div><span>新建人物</span><b>{{ planningCharacterSeedPreview.actions.filter((item: any) => item.action === 'create').length }} 人</b></div><div><span>补充 / 更新</span><b>{{ planningCharacterSeedPreview.actions.filter((item: any) => item.action === 'enrich' || item.action === 'update').length }} 人</b></div><div><span>动态状态</span><b>保留 {{ planningCharacterSeedPreview.affected.dynamicSnapshots }} 人</b></div></div>

    <p v-if="planningCharacterSeedPreview.conflicts.length" class="adoption-warning">{{ planningCharacterSeedPreview.conflicts[0] }}</p>

    <div class="character-seed-action-list"><article v-for="item in planningCharacterSeedPreview.actions" :key="item.name" :class="`action-${item.action}`"><span>{{ ({ create: '新建', enrich: '补充', update: '更新', keep: '一致' } as Record<string, string>)[item.action] }}</span><div><h3>{{ item.name }}</h3><p>{{ item.candidate.role }}</p><small>{{ item.candidate.arcSeed }}</small></div><dl v-if="item.current && item.action === 'update'"><dt>当前锚点</dt><dd>{{ item.current.role || '未写角色定位' }} · {{ item.current.arcSeed || '未写人物弧' }}</dd></dl></article></div>

    <footer><span>本次不删除人物、正文事件或状态快照，也不会让候选人物自动变成章节事实。</span><div><button class="text-action" type="button" @click="planningCharacterSeedPreview = null">继续修改人物种子</button><button class="seal-action small" type="button" data-testid="confirm-character-seed-adoption" :disabled="planningAdoptionBusy || planningCharacterSeedPreview.conflicts.length" @click="confirmPlanningCharacterSeedAdoption"><span>{{ planningCharacterSeedPreview.changes ? '建立人物锚点' : '记录人物锚点一致' }}</span><i>立</i></button></div></footer>

  </section>

</div>

</DialogTransition>

<DialogTransition @escape="planningWorldSeedPreview = null">

<div v-if="planningWorldSeedPreview" class="modal-backdrop planning-adoption-backdrop" @click.self="planningWorldSeedPreview = null">

  <section class="planning-adoption-sheet world-seed-adoption-sheet" role="alertdialog" aria-modal="true" aria-labelledby="world-seed-adoption-title" data-testid="world-seed-adoption-preview">

    <header><div><p class="eyebrow">天地立意 · 开放描述</p><h2 id="world-seed-adoption-title">采用这段世界种子？</h2><small>这里只替换当前作品的世界观文字，不自动补齐规则，也不改资料卡、境界或金手指设置。</small></div><button type="button" aria-label="关闭世界种子预览" @click="planningWorldSeedPreview = null"><StudioIcon name="close" :size="18"/></button></header>

    <div class="adoption-impact-strip"><div><span>当前世界观</span><b>{{ planningWorldSeedPreview.current.exists ? `${planningWorldSeedPreview.current.characterCount} 字符` : '尚未填写' }}</b></div><div><span>资料卡</span><b>原样保留</b></div><div><span>体系开关</span><b>全部保留</b></div></div>

    <p class="adoption-warning">世界观是可持续生长的总述，不是一次写死的 Schema。采用后仍可进入“世界观”继续修改。</p>

    <div class="adoption-compare"><article class="current"><span>当前本书世界观</span><pre>{{ planningWorldSeedPreview.current.excerpt || '尚无世界观' }}</pre></article><article class="candidate"><span>准备采用 · {{ planningWorldSeedPreview.candidate.characterCount }} 字符</span><pre>{{ planningWorldSeedPreview.candidate.excerpt }}</pre></article></div>

    <footer><span>若预览后本书设定发生变化，采用会自动中止，防止覆盖刚刚保存的内容。</span><div><button class="text-action" type="button" @click="planningWorldSeedPreview = null">继续修改世界种子</button><button class="seal-action small" type="button" data-testid="confirm-world-seed-adoption" :disabled="planningAdoptionBusy" @click="confirmPlanningWorldSeedAdoption"><span>{{ planningWorldSeedPreview.changes ? '采用为本书世界观' : '记录世界观一致' }}</span><i>界</i></button></div></footer>

  </section>

</div>

</DialogTransition>

<DialogTransition @escape="planningPowerSystemPreview = null">

<div v-if="planningPowerSystemPreview" class="modal-backdrop planning-adoption-backdrop" @click.self="planningPowerSystemPreview = null">

  <section class="planning-adoption-sheet power-system-adoption-sheet" role="alertdialog" aria-modal="true" aria-labelledby="power-system-adoption-title" data-testid="power-system-adoption-preview">

    <header><div><p class="eyebrow">立势成法 · 总述先行</p><h2 id="power-system-adoption-title">采用这段力量体系总述？</h2><small>这里只保存开放总述；不会拆分等级、启用境界，或改变作者已经写好的境界表。</small></div><button type="button" aria-label="关闭力量体系预览" @click="planningPowerSystemPreview = null"><StudioIcon name="close" :size="18"/></button></header>

    <div class="adoption-impact-strip"><div><span>当前体系总述</span><b>{{ planningPowerSystemPreview.current.exists ? `${planningPowerSystemPreview.current.characterCount} 字符` : '尚未填写' }}</b></div><div><span>已有境界</span><b>保留 {{ planningPowerSystemPreview.preserved.realmLevels }} 层</b></div><div><span>境界开关</span><b>{{ planningPowerSystemPreview.preserved.realmsEnabled ? '保持启用' : '保持关闭' }}</b></div></div>

    <p class="adoption-warning">候选为空也可以确认“本书暂不设力量体系”；以后仍可在“力量与境界”中继续补写。</p>

    <div class="adoption-compare"><article class="current"><span>当前本书总述</span><pre>{{ planningPowerSystemPreview.current.excerpt || '尚无力量体系总述' }}</pre></article><article class="candidate"><span>准备采用 · {{ planningPowerSystemPreview.candidate.characterCount }} 字符</span><pre>{{ planningPowerSystemPreview.candidate.excerpt || '本书暂不设置力量体系' }}</pre></article></div>

    <footer><span>预览后若作者修改了本书总述，旧确认会中止；境界等级始终需要单独编辑和保存。</span><div><button class="text-action" type="button" @click="planningPowerSystemPreview = null">继续修改候选</button><button class="seal-action small" type="button" data-testid="confirm-power-system-adoption" :disabled="planningAdoptionBusy" @click="confirmPlanningPowerSystemAdoption"><span>{{ planningPowerSystemPreview.changes ? '采用为体系总述' : '记录体系一致' }}</span><i>势</i></button></div></footer>

  </section>

</div>

</DialogTransition>

<DialogTransition @escape="planningCheatSystemPreview = null">

<div v-if="planningCheatSystemPreview" class="modal-backdrop planning-adoption-backdrop" @click.self="planningCheatSystemPreview = null">

  <section class="planning-adoption-sheet power-system-adoption-sheet" role="alertdialog" aria-modal="true" aria-labelledby="cheat-system-adoption-title" data-testid="cheat-system-adoption-preview">

    <header><div><p class="eyebrow">异能有界 · 呈现分离</p><h2 id="cheat-system-adoption-title">采用这段金手指或特殊优势总述？</h2><small>这里只保存能力、限制与代价；不会启用系统界面，也不会覆盖作者已经写好的固定显示模板。</small></div><button type="button" aria-label="关闭特殊优势预览" @click="planningCheatSystemPreview = null"><StudioIcon name="close" :size="18"/></button></header>

    <div class="adoption-impact-strip"><div><span>当前能力总述</span><b>{{ planningCheatSystemPreview.current.exists ? `${planningCheatSystemPreview.current.characterCount} 字符` : '尚未填写' }}</b></div><div><span>显示模板</span><b>保留 {{ planningCheatSystemPreview.preserved.templateCharacters }} 字符</b></div><div><span>系统界面</span><b>{{ planningCheatSystemPreview.preserved.systemEnabled ? '保持启用' : '保持关闭' }}</b></div></div>

    <p class="adoption-warning">候选为空也可以确认“本书没有金手指”；普通天赋、知识优势和系统能力都使用同一总述，不强迫系统流。</p>

    <div class="adoption-compare"><article class="current"><span>当前本书能力总述</span><pre>{{ planningCheatSystemPreview.current.excerpt || '尚无金手指或特殊优势总述' }}</pre></article><article class="candidate"><span>准备采用 · {{ planningCheatSystemPreview.candidate.characterCount }} 字符</span><pre>{{ planningCheatSystemPreview.candidate.excerpt || '本书不设置金手指或特殊优势' }}</pre></article></div>

    <footer><span>预览后若作者修改了能力总述，旧确认会中止；显示模板始终需要在设定页单独编辑和保存。</span><div><button class="text-action" type="button" @click="planningCheatSystemPreview = null">继续修改候选</button><button class="seal-action small" type="button" data-testid="confirm-cheat-system-adoption" :disabled="planningAdoptionBusy" @click="confirmPlanningCheatSystemAdoption"><span>{{ planningCheatSystemPreview.changes ? '采用为能力总述' : '记录能力一致' }}</span><i>异</i></button></div></footer>

  </section>

</div>

</DialogTransition>
</template>
