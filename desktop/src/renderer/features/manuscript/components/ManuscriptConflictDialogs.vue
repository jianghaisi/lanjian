<script setup lang="ts">
import DialogTransition from '../../../ui/DialogTransition.vue'
import ManuscriptRecoveryDialog from './ManuscriptRecoveryDialog.vue'
import WritingRebaseDialog from '../../assistant/components/WritingRebaseDialog.vue'
import { useWorkspace } from '../../../app/workspace-context'

/** 书稿恢复与写作改基冲突的对话框。 */
const workspace = useWorkspace()
const {
  manuscriptRecoveryBusyId,
  manuscriptRecoveryItems,
  restoreManuscriptRecovery,
  discardManuscriptRecovery,
  writingRebaseBusy,
  writingRebase,
  confirmWritingRebase
} = workspace
</script>

<template>
<DialogTransition @escape="!manuscriptRecoveryBusyId && (manuscriptRecoveryItems = [])">

<ManuscriptRecoveryDialog

  v-if="manuscriptRecoveryItems.length"

  :items="manuscriptRecoveryItems"

  :busy-id="manuscriptRecoveryBusyId"

  @close="!manuscriptRecoveryBusyId && (manuscriptRecoveryItems = [])"

  @restore="restoreManuscriptRecovery"

  @discard="discardManuscriptRecovery"

/>

</DialogTransition>

<DialogTransition @escape="!writingRebaseBusy && (writingRebase = null)">

<WritingRebaseDialog v-if="writingRebase" :base="writingRebase.base" :current="writingRebase.current" :proposed="writingRebase.proposed" :busy="writingRebaseBusy" @close="writingRebase = null" @confirm="confirmWritingRebase" />

</DialogTransition>
</template>
