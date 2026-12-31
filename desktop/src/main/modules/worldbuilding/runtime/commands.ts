import type { IpcRegistrar } from '../../../platform/ipc/validated-ipc'
import { SettingsStore } from '../../../platform/settings/settings-store'
import { ResearchService } from '../application/research-service'
import { ResearchLibraryService } from '../../library/application/research-library-service'
import { WorkspaceService } from '../../library/application/workspace-service'
import { FoundationDraftService } from '../../planning/application/foundation-draft-service'
import type { ProjectService } from '../../library/application/project-service'
import {
  decodeFoundationArgs,
  decodeBookProfileArgs,
  decodeJobIdArgs,
  decodeNoArgs,
  decodeOptionalChapterIdArgs,
  decodeRealmsArgs,
  decodePowerSystemArgs,
  decodeCheatSystemArgs,
  decodeResearchQueryArgs,
  decodeResearchSettingsArgs,
  decodeResearchModelDraftArgs,
  decodeSourceCardCreateArgs,
  decodeSourceCardUpdateArgs,
  decodeFoundationSectionArgs,
  decodeSystemTemplateArgs,
  decodeResearchSourceIdArgs
} from '../../../../contracts/ipc'
import { registerValidatedIpc } from '../../../platform/ipc/validated-ipc'

interface Dependencies {
  settings: SettingsStore
  research: ResearchService
  researchLibrary: ResearchLibraryService
  workspace: WorkspaceService
  foundationDrafts: FoundationDraftService
  projects?: Pick<ProjectService, 'currentSummary'>
}

export function registerWorldbuildingIpc(ipcMain: IpcRegistrar, dependencies: Dependencies): void {
  const { settings, research, researchLibrary, workspace, foundationDrafts, projects } = dependencies
  const researchRuns = new Map<string, AbortController>()
  const foundationRuns = new Map<string, AbortController>()
  registerValidatedIpc(ipcMain, 'research:get-settings', decodeNoArgs, () => settings.researchSettings())
  registerValidatedIpc(ipcMain, 'research:update-settings', decodeResearchSettingsArgs, (input) =>
    settings.updateResearchSettings(input)
  )
  registerValidatedIpc(ipcMain, 'research:list-models', decodeResearchModelDraftArgs, (draft) => research.listModels(draft))
  registerValidatedIpc(ipcMain, 'research:search', decodeResearchQueryArgs, async (query, operationId?: string) => {
    const controller = operationId ? new AbortController() : null
    if (operationId && controller) researchRuns.set(operationId, controller)
    try { return await research.search(query, controller?.signal, operationId) }
    finally { if (operationId) researchRuns.delete(operationId) }
  })
  registerValidatedIpc(ipcMain, 'research:search-preview', decodeJobIdArgs, operationId => research.preview(operationId))
  registerValidatedIpc(ipcMain, 'research:cancel-search', decodeJobIdArgs, operationId => {
    research.discardPreview(operationId)
    const controller = researchRuns.get(operationId)
    if (!controller) return false
    controller.abort()
    return true
  })
  registerValidatedIpc(ipcMain, 'research:list-sources', decodeNoArgs, () => researchLibrary.listSources())
  registerValidatedIpc(ipcMain, 'research:create-source', decodeSourceCardCreateArgs, (input) =>
    researchLibrary.createSource(input)
  )
  registerValidatedIpc(ipcMain, 'research:update-source', decodeSourceCardUpdateArgs, (id, input) =>
    researchLibrary.updateSource(id, input)
  )
  registerValidatedIpc(ipcMain, 'research:delete-source', decodeResearchSourceIdArgs, (id) =>
    researchLibrary.deleteSource(id)
  )
  registerValidatedIpc(ipcMain, 'workspace:get-foundation', decodeNoArgs, () => workspace.foundation())
  registerValidatedIpc(ipcMain, 'workspace:get-book-profile', decodeNoArgs, () => workspace.bookProfile())
  registerValidatedIpc(ipcMain, 'workspace:save-book-profile', decodeBookProfileArgs, (data) =>
    workspace.saveBookProfile(data)
  )
  registerValidatedIpc(ipcMain, 'workspace:generate-foundation-draft', decodeNoArgs, () => foundationDrafts.generate())
  registerValidatedIpc(ipcMain, 'workspace:generate-foundation-section', decodeFoundationSectionArgs, async (section, mode?: 'replace' | 'append', operationId?: string) => {
    const controller = operationId ? new AbortController() : null
    if (operationId && controller) foundationRuns.set(operationId, controller)
    try { return await foundationDrafts.generateSection(section, mode, controller?.signal, operationId && projects ? { id: operationId, workItemId: (await projects.currentSummary()).id } : undefined) }
    finally { if (operationId) foundationRuns.delete(operationId) }
  })
  registerValidatedIpc(ipcMain, 'workspace:cancel-foundation-section', decodeJobIdArgs, operationId => {
    const controller = foundationRuns.get(operationId)
    if (!controller) return false
    controller.abort()
    return true
  })
  registerValidatedIpc(ipcMain, 'workspace:get-foundation-generation-preview', decodeJobIdArgs, async operationId => {
    if (!projects) return null
    return foundationDrafts.preview(operationId, (await projects.currentSummary()).id)
  })
  registerValidatedIpc(ipcMain, 'workspace:save-foundation', decodeFoundationArgs, (data) =>
    workspace.saveFoundation(data)
  )
  registerValidatedIpc(ipcMain, 'workspace:get-foundation-status', decodeOptionalChapterIdArgs, (chapterId) =>
    workspace.foundationStatus(chapterId)
  )
  registerValidatedIpc(ipcMain, 'workspace:get-realms', decodeNoArgs, () => workspace.realms())
  registerValidatedIpc(ipcMain, 'workspace:save-realms', decodeRealmsArgs, (levels) => workspace.saveRealms(levels))
  registerValidatedIpc(ipcMain, 'workspace:get-power-system', decodeNoArgs, () => workspace.powerSystem())
  registerValidatedIpc(ipcMain, 'workspace:save-power-system', decodePowerSystemArgs, (data) =>
    workspace.savePowerSystem(data)
  )
  registerValidatedIpc(ipcMain, 'workspace:get-cheat-system', decodeNoArgs, () => workspace.cheatSystem())
  registerValidatedIpc(ipcMain, 'workspace:save-cheat-system', decodeCheatSystemArgs, (data) =>
    workspace.saveCheatSystem(data)
  )
  registerValidatedIpc(ipcMain, 'workspace:get-system-template', decodeNoArgs, () => workspace.systemTemplate())
  registerValidatedIpc(ipcMain, 'workspace:save-system-template', decodeSystemTemplateArgs, (template) =>
    workspace.saveSystemTemplate(template)
  )
}
