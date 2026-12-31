// Compatibility exports; implementations belong to the feature contract modules.
export { chapterLimits } from './manuscript/validation'
export { planningLimits } from './planning/validation'
export { bookProfileLimits } from './worldbuilding/validation'
export type { ChapterUpdateInput, ChapterDraftRecoveryInput } from './manuscript/ipc'
export {
  decodeManuscriptExportArgs,
  decodeChapterIdArgs,
  decodeChapterReorderArgs,
  decodeChapterUpdateArgs,
  decodeChapterAutosaveStageArgs,
  decodeAutosaveCheckpointIdArgs,
  decodeChapterMirrorRecoveryTokenArgs,
  decodeChapterDraftRecoveryArgs,
  decodeChapterRevisionArgs,
  decodeChapterRevisionLabelArgs,
  decodeOptionalChapterIdArgs
} from './manuscript/ipc'
export type { ArgsDecoder } from './core/validation'
export { decodeNoArgs, decodeJobIdArgs, toAppErrorDto } from './core/ipc'
export {
  decodeWorldMapWriteArgs,
  decodeWorldMapImageGenerateArgs,
  decodeWorldMapImageAdoptArgs,
  decodeWorldMapImageCancelArgs
} from './world-map/ipc'
export {
  decodeChapterPlanningUpdateArgs,
  decodeIdeaSaveArgs,
  decodeIdeaDeleteArgs,
  decodePlanningOutlineKeyArgs,
  decodeOutlineExpansionArgs,
  decodeIdeaGenerationArgs,
  decodePlanningPackageArgs,
  decodePlanningProposalIdArgs,
  decodePlanningChapterDetailArgs,
  decodePlanningTotalAdoptionArgs,
  decodePlanningVolumeStructureArgs,
  decodePlanningVolumeOutlinePreviewArgs,
  decodePlanningVolumeOutlineAdoptionArgs,
  decodePlanningChapterDetailAdoptionPreviewArgs,
  decodePlanningChapterDetailAdoptionArgs,
  decodePlanningCharacterSeedAdoptionArgs,
  decodePlanningWorldSeedAdoptionArgs,
  decodePlanningPowerSystemAdoptionArgs,
  decodePlanningCheatSystemAdoptionArgs,
  decodeOutlineVolumeCreateArgs,
  decodeOutlineVolumeRenameArgs,
  decodePlannedChapterUpdateArgs,
  decodePlannedChapterStartArgs,
  decodeOutlineEventPlacementArgs,
  decodeOutlineChapterPlacementArgs,
  decodeOutlineEventChapterPlacementArgs,
  decodeOutlineVolumeArgs,
  decodeOutlineVolumeNumberArgs,
  decodeOutlineUpdateArgs,
  decodeChapterOutlineUpdateArgs
} from './planning/ipc'
export {
  decodeProjectPathArgs,
  decodeOptionalProjectRelativePathArgs,
  decodeProjectRenameArgs,
  decodeProjectCreateArgs,
  decodeAutoBackupPreferencesArgs,
  decodeAutoBackupRunArgs,
  decodeSqliteShadowMigrationTokenArgs,
  decodeWorkspaceBootstrapIssueIdArgs
} from './library/ipc'
export {
  decodeBookProfileArgs,
  decodeResearchSettingsArgs,
  decodeResearchQueryArgs,
  decodeResearchModelDraftArgs,
  decodeSourceCardCreateArgs,
  decodeSourceCardUpdateArgs,
  decodeFoundationArgs,
  decodeRealmsArgs,
  decodePowerSystemArgs,
  decodeCheatSystemArgs,
  decodeFoundationSectionArgs,
  decodeSystemTemplateArgs,
  decodeResearchSourceIdArgs
} from './worldbuilding/ipc'
export {
  decodeContextBudgetPreferencesArgs,
  decodeAiCompleteArgs,
  decodeWritingAgentArgs,
  decodeWritingAgentStartArgs,
  decodeWritingAgentRetryArgs,
  decodeWritingAgentArtifactDecisionArgs,
  decodeWritingAgentArtifactApplicationArgs,
  decodePromptOverrideArgs,
  decodePromptTaskArgs
} from './assistant/ipc'
export {
  decodeRealTrialChapterArgs,
  decodeRealTrialConclusionArgs,
  decodeFactReviewDecisionArgs,
  decodeConsistencyFindingDecisionArgs,
  decodeChapterSummaryArgs,
  decodeCharacterConflictIdArgs
} from './review/ipc'
export {
  decodeImportCommitArgs,
  decodeImportManifestCommitArgs,
  decodeImportManifestIdArgs
} from './library/import-ipc'
export {
  decodeContinuationAnalysisEditsArgs,
  decodeContinuationCandidateIdArgs,
  decodeContinuationProjectDefinitionAdoptionArgs,
  decodeContinuationExistingPlotAdoptionArgs,
  decodeContinuationCharacterPreviewArgs,
  decodeContinuationCharacterAdoptionArgs,
  decodeContinuationWorldViewAdoptionArgs,
  decodeContinuationPowerSystemAdoptionArgs,
  decodeContinuationCheatSystemAdoptionArgs,
  decodeContinuationTotalOutlineAdoptionArgs,
  decodeContinuationVolumeOutlinePreviewArgs,
  decodeContinuationVolumeOutlineAdoptionArgs,
  decodeContinuationChapterOutlinePreviewArgs,
  decodeContinuationChapterOutlineAdoptionArgs
} from './library/continuation-ipc'
export { decodeAiSettingsUpdateArgs, decodeAiConnectionDraftArgs } from './models/ipc'
export {
  decodeStoryEntityArgs,
  decodeStoryEntityRelationArgs,
  decodeResourceLedgerAppendArgs,
  decodeForeshadowActionArgs,
  decodeOptionalStoryEntityIdArgs,
  decodeRequiredStoryEntityIdArgs,
  decodeChapterLedgerChapterArgs,
  decodeChapterLedgerPlanArgs,
  decodeChapterPanelArgs
} from './characters/ipc'
export { decodeChapterOutlineRefsArgs, decodeChapterOutlineRefsChapterArgs } from './characters/ipc'
export { decodeEventCandidateCreateArgs, decodeEventCandidateUpdateArgs, decodeResearchEventIdArgs, decodeTimelineArgs, decodeEventOperationPreviewArgs,
  decodeEventMaterialCandidatePreviewArgs, decodeEventModelCandidateGenerationArgs, decodeEventModelCandidatePreviewArgs,
  decodeEventOperationTokenArgs, decodeEventOperationReceiptArgs, decodeEventMigrationPageArgs, decodeEventMigrationReviewArgs,
  decodeEventMigrationCancelArgs, decodeOptionalEventOperationIdArgs } from './timeline/ipc'
export { decodeSettlementChapterArgs, decodeSettlementIdArgs, decodeSettlementDraftArgs, decodeSettlementPreviewArgs, decodeSettlementWithdrawArgs, decodeSettlementStartArgs } from './timeline/prose-event-settlement-ipc'
export { decodeAutomationLevelArgs, decodeAutomationRunArgs } from './planning/automation'
