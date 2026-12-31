import type { IpcRegistrar } from '../../../platform/ipc/validated-ipc'
import type { WorkspaceChapterOutlineEntityRefRecord } from '../../../core/ports/workspace-database'
import { ProjectService } from '../../library/application/project-service'
import { WorkspaceService } from '../../library/application/workspace-service'
import { SqliteManuscriptService } from '../../manuscript/application/sqlite-manuscript-service'
import {
  decodeOptionalStoryEntityIdArgs,
  decodeRequiredStoryEntityIdArgs,
  decodeChapterLedgerChapterArgs,
  decodeChapterLedgerPlanArgs,
  decodeChapterOutlineRefsArgs,
  decodeChapterOutlineRefsChapterArgs,
  decodeChapterPanelArgs,
  decodeStoryEntityArgs,
  decodeStoryEntityRelationArgs,
  decodeResourceLedgerAppendArgs,
  decodeForeshadowActionArgs,
  decodeNoArgs
} from '../../../../contracts/ipc'
import { registerValidatedIpc } from '../../../platform/ipc/validated-ipc'

interface Dependencies {
  sqliteManuscripts: SqliteManuscriptService
  projects: ProjectService
  workspace: WorkspaceService
}

export function registerCharactersIpc(ipcMain: IpcRegistrar, dependencies: Dependencies): void {
  const { sqliteManuscripts, projects, workspace } = dependencies
  registerValidatedIpc(ipcMain, 'workspace:list-story-entities', decodeNoArgs, async () =>
    sqliteManuscripts.storyEntities(await projects.currentPath())
  )
  registerValidatedIpc(ipcMain, 'workspace:save-story-entity', decodeStoryEntityArgs, async (input) =>
    sqliteManuscripts.saveStoryEntity(await projects.currentPath(), input)
  )
  registerValidatedIpc(ipcMain, 'workspace:delete-story-entity', decodeRequiredStoryEntityIdArgs, async (id) => {
    await sqliteManuscripts.deleteStoryEntity(await projects.currentPath(), id)
    return undefined
  })
  registerValidatedIpc(ipcMain, 'workspace:get-chapter-ledger-plan', decodeChapterLedgerChapterArgs, async (chapterId) =>
    sqliteManuscripts.chapterLedgerPlan(await projects.currentPath(), chapterId)
  )
  registerValidatedIpc(ipcMain, 'workspace:replace-chapter-ledger-plan', decodeChapterLedgerPlanArgs, async (chapterId, entries) =>
    sqliteManuscripts.replaceChapterLedgerPlan(await projects.currentPath(), chapterId, entries)
  )
  // 章纲四槽位引用：读取按稳定 ID 解析当前正式名，写入整体替换（空数组即解除）。
  registerValidatedIpc(ipcMain, 'workspace:get-chapter-outline-refs', decodeChapterOutlineRefsChapterArgs, async (chapterId) =>
    (await sqliteManuscripts.chapterOutlineEntityRefs(await projects.currentPath(), chapterId)).map(chapterOutlineRefView)
  )
  registerValidatedIpc(ipcMain, 'workspace:replace-chapter-outline-refs', decodeChapterOutlineRefsArgs, async (chapterId, refs) =>
    (await sqliteManuscripts.replaceChapterOutlineEntityRefs(await projects.currentPath(), chapterId, refs)).map(chapterOutlineRefView)
  )
  registerValidatedIpc(
    ipcMain,
    'workspace:list-story-entity-relations',
    decodeOptionalStoryEntityIdArgs,
    async (entityId) => sqliteManuscripts.storyEntityRelations(await projects.currentPath(), entityId)
  )
  registerValidatedIpc(ipcMain, 'workspace:save-story-entity-relation', decodeStoryEntityRelationArgs, async (input) =>
    sqliteManuscripts.saveStoryEntityRelation(await projects.currentPath(), input)
  )
  registerValidatedIpc(ipcMain, 'workspace:get-resource-ledger', decodeOptionalStoryEntityIdArgs, async (entityId) =>
    sqliteManuscripts.resourceLedger(await projects.currentPath(), entityId)
  )
  registerValidatedIpc(ipcMain, 'workspace:append-resource-ledger', decodeResourceLedgerAppendArgs, async (input) =>
    sqliteManuscripts.appendResourceLedger(await projects.currentPath(), input)
  )
  registerValidatedIpc(ipcMain, 'workspace:get-foreshadow-ledger', decodeNoArgs, async () =>
    sqliteManuscripts.foreshadowLedger(await projects.currentPath())
  )
  registerValidatedIpc(ipcMain, 'workspace:record-foreshadow-action', decodeForeshadowActionArgs, async (input) =>
    sqliteManuscripts.recordForeshadowAction(await projects.currentPath(), input)
  )
  registerValidatedIpc(ipcMain, 'workspace:get-character-state', decodeNoArgs, () => workspace.characterState())
  registerValidatedIpc(ipcMain, 'workspace:get-chapter-panel', decodeChapterPanelArgs, async (throughPosition) =>
    sqliteManuscripts.chapterPanelSnapshot(await projects.currentPath(), throughPosition ?? null)
  )
}

/** 章纲引用对外的形状：只给槽位、稳定 ID 与当前正式名，不外露内部归属字段。 */
function chapterOutlineRefView(ref: WorkspaceChapterOutlineEntityRefRecord) {
  return {
    slot: ref.slot,
    entityId: ref.entityId,
    // 槽位与实体类型在写入时已校验一致，这里直接用槽位，避免把 world_rule 带出去。
    entityType: ref.slot,
    name: ref.entityName,
    nameStatus: ref.entityNameStatus,
    ordinal: ref.ordinal
  }
}
