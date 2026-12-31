<script setup lang="ts">
import DialogTransition from '../../../ui/DialogTransition.vue'
import StudioIcon from '../../../ui/StudioIcon.vue'
import ConflictResolutionActions from './ConflictResolutionActions.vue'
import FindingHistoryPanel from './FindingHistoryPanel.vue'
import { useWorkspace } from '../../../app/workspace-context'

/** 人物一致性冲突核对对话框。 */
const workspace = useWorkspace()
const {
  showCharacterConflicts,
  current,
  selectedId,
  findingHistory,
  characterContinuityFindings,
  continuityFindingLabels,
  findingLayerLabels,
  findingConfidenceLabel,
  busy,
  decidingContinuityFindingId,
  locateConsistencyFinding,
  decideContinuityFinding,
  pendingCharacterConflicts,
  characterConflictLabels,
  locateLegacyCharacterConflict,
  dismissingConflictId,
  dismissCharacterConflict,
  literaryStyleFindings,
  literaryFindingLabels,
  saveState,
  findingResolutionError,
  confirmFindingResolution,
  refreshFindingHistory,
  recheckSavedManuscript,
  returnToManuscript
} = workspace
</script>

<template>
<DialogTransition @escape="showCharacterConflicts = false" :reading-key="current && selectedId ? `${current.id}:${selectedId}` : undefined">

<div v-if="showCharacterConflicts" class="modal-backdrop character-conflict-backdrop" @click.self="showCharacterConflicts = false">

  <section class="character-conflict-docket" role="dialog" aria-modal="true" aria-labelledby="character-conflict-title">

    <header>

      <div><p class="eyebrow">写作提醒 · 逐条处理</p><h2 id="character-conflict-title">这条冲突应该怎么处理？</h2><small>先看正文证据，再决定修改、保留或稍后处理。点击 × 会保留提醒，不代表问题已解决。</small></div>

      <button type="button" aria-label="关闭人物冲突案卷" @click="showCharacterConflicts = false"><StudioIcon name="close" :size="18"/></button>

    </header>

    <div class="character-conflict-scroll" data-dialog-reading>

      <div class="conflict-help" data-testid="conflict-help"><b>修改后如何继续？</b><p>点击“去正文修改”会跳到相关段落。改好并保存后，从顶栏“写作指引”返回核对<template v-if="findingHistory">，展开下方“本章问题记录”确认修复</template>；如果原文正确，直接选择“原文没问题，这是误报”。</p></div>

      <article v-for="finding in characterContinuityFindings" :key="`${finding.code}-${finding.characterId}-${finding.fromChapter}-${finding.toChapter}`" class="continuity-finding-card" :class="[`severity-${finding.severity}`, { 'is-accepted': finding.findingStatus === 'accepted' }]">

        <div class="conflict-card-heading"><span class="conflict-field-seal" aria-hidden="true">{{ finding.severity === 'blocked' ? '阻' : finding.severity === 'attention' ? '察' : '议' }}</span><div><small>第 {{ finding.fromChapter }} → {{ finding.toChapter }} 章 · {{ continuityFindingLabels[finding.code] }}</small><h3>{{ finding.characterName }}</h3></div></div>

        <span v-if="finding.findingStatus === 'accepted'" class="continuity-finding-status">已列入待修复</span>

        <p>{{ finding.message }}</p>

        <blockquote><span>{{ finding.layer === 'semantic' ? '冲突双方与证据' : '状态证据' }}</span><p v-for="evidence in finding.evidence" :key="evidence">{{ evidence }}</p></blockquote>

        <div v-if="finding.sourceBodyVersionId" class="finding-audit-meta" data-testid="finding-audit-meta">

          <span>{{ findingLayerLabels[finding.layer || 'deterministic'] }}</span>

          <span v-if="finding.confidence !== undefined">置信度 {{ findingConfidenceLabel(finding.confidence) }}</span>

          <span :title="finding.sourceBodyVersionId">正文版本 {{ finding.sourceBodyVersionId.slice(0, 8) }}</span>

          <span :title="finding.sourceContentHash">内容校验 {{ finding.sourceContentHash?.slice(0, 8) }}</span>

        </div>

        <p v-if="finding.suggestedAction" class="finding-suggested-action"><b>建议动作</b><span>{{ finding.suggestedAction }}</span></p>

        <ConflictResolutionActions :busy="busy || Boolean(decidingContinuityFindingId)" :decidable="Boolean(finding.findingId)" :accepted="finding.findingStatus === 'accepted'" @locate="locateConsistencyFinding(finding)" @decide="(decision, reason) => decideContinuityFinding(finding, decision, reason)" />

      </article>

      <article v-for="conflict in pendingCharacterConflicts" :key="conflict.id" class="character-conflict-card" :data-conflict-id="conflict.id">

        <div class="conflict-card-heading">

          <span class="conflict-field-seal" aria-hidden="true">{{ ({ identity: '身', motivation: '志', arc: '弧' } as Record<string, string>)[conflict.field] }}</span>

          <div><small>第 {{ conflict.chapterPosition }} 章 · {{ characterConflictLabels[conflict.field] }}</small><h3>{{ conflict.name }}</h3></div>

        </div>

        <dl><dt>模型认为正文正在声明</dt><dd>{{ conflict.claimedValue }}</dd></dl>

        <blockquote><span>正文逐字证据</span><p>{{ conflict.evidence }}</p></blockquote>

        <footer><small>确实写错了，就去正文修改；正文没有矛盾，则标为误报。</small><div class="conflict-main-actions"><button class="control-button primary compact" type="button" data-testid="locate-continuity-evidence" :disabled="busy" @click="locateLegacyCharacterConflict(conflict)">去正文修改</button><button class="control-button secondary compact" type="button" :disabled="busy || dismissingConflictId === conflict.id" @click="dismissCharacterConflict(conflict.id)">{{ dismissingConflictId === conflict.id ? '正在处理…' : '原文没问题，这是误报' }}</button></div></footer>

      </article>

      <article v-for="finding in literaryStyleFindings" :key="`${finding.code}-${finding.fromChapter}`" class="continuity-finding-card severity-advice" :class="{ 'is-accepted': finding.findingStatus === 'accepted' }">

        <div class="conflict-card-heading"><span class="conflict-field-seal" aria-hidden="true">文</span><div><small>第 {{ finding.fromChapter }} 章 · 文学性建议</small><h3>{{ literaryFindingLabels[finding.code] }}</h3></div></div>

        <span v-if="finding.findingStatus === 'accepted'" class="continuity-finding-status">已列入待修复</span>

        <p>{{ finding.message }}</p>

        <blockquote><span>命中片段</span><p v-for="evidence in finding.evidence" :key="evidence">{{ evidence }}</p></blockquote>

        <div v-if="finding.sourceBodyVersionId" class="finding-audit-meta" data-testid="finding-audit-meta">

          <span>{{ findingLayerLabels[finding.layer || 'literary'] }}</span>

          <span v-if="finding.confidence !== undefined">置信度 {{ findingConfidenceLabel(finding.confidence) }}</span>

          <span :title="finding.sourceBodyVersionId">正文版本 {{ finding.sourceBodyVersionId.slice(0, 8) }}</span>

          <span :title="finding.sourceContentHash">内容校验 {{ finding.sourceContentHash?.slice(0, 8) }}</span>

        </div>

        <p v-if="finding.suggestedAction" class="finding-suggested-action"><b>建议动作</b><span>{{ finding.suggestedAction }}</span></p>

        <ConflictResolutionActions literary :busy="busy || Boolean(decidingContinuityFindingId)" :decidable="Boolean(finding.findingId)" :accepted="finding.findingStatus === 'accepted'" @locate="locateConsistencyFinding(finding)" @decide="(decision, reason) => decideContinuityFinding(finding, decision, reason)" />

      </article>

      <FindingHistoryPanel v-if="findingHistory" :key="selectedId" :history="findingHistory" :busy="busy || Boolean(decidingContinuityFindingId)" :unsaved="saveState !== 'saved'" :error="findingResolutionError" @resolve="confirmFindingResolution" @refresh="refreshFindingHistory" />

      <div v-if="!characterContinuityFindings.length && !pendingCharacterConflicts.length && !literaryStyleFindings.length" class="character-conflict-empty"><span aria-hidden="true">清</span><h3>当前没有新的核对提示</h3><p v-if="findingHistory?.entries.some((entry: any) => ['open', 'accepted', 'stale'].includes(entry.status))">还有旧记录待复核。展开“本章问题记录”，可继续核对修改结果。</p><p v-else-if="findingHistory?.entries.length">处理结果已保留在本章记录中，可随时查看。</p><p v-else>如刚刚修改了正文，请保存后重新核对；没有检查记录时，不代表已经通过检查。</p></div>

    </div>

    <footer class="character-conflict-footer"><span>未处理的提醒会保留，可从顶栏“写作指引”中的待处理项再次打开。</span><div class="conflict-main-actions"><button class="control-button secondary compact" type="button" :disabled="busy" @click="recheckSavedManuscript">重新核对已保存正文</button><button class="control-button secondary compact" type="button" @click="returnToManuscript">暂不处理，返回书稿</button></div></footer>

  </section>

</div>

</DialogTransition>
</template>
