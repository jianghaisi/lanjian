import { randomUUID } from 'node:crypto'
import { dirname, resolve } from 'node:path'
import { AppError } from '../../../core/errors/app-error'
import type {
  LanjianToolCaller,
  LanjianToolCategory,
  LanjianToolDefinition,
  LanjianToolInvokeInput,
  LanjianToolPendingConfirmation,
  LanjianToolResult,
  LanjianToolSafetyTier,
  WorkbenchUiToolAction
} from '../../../../contracts/mcp/tool-bus-contracts'
import type { BookProfile, Chapter } from '../../../../contracts/index'
import type { LocalModelMirrorId } from '../../../../contracts/models/local-model-contracts'
import type { ProjectService } from '../../library/application/project-service'
import type { WorkspaceService } from '../../library/application/workspace-service'
import type { WorkspaceBackupService } from '../../library/application/workspace-backup-service'
import type { ResearchLibraryService } from '../../library/application/research-library-service'
import type { DocumentService } from '../../manuscript/application/document-service'
import type { SqliteManuscriptService } from '../../manuscript/application/sqlite-manuscript-service'
import type { OutlinePlanningService } from '../../planning/application/outline-planning-service'
import type { WritingAgentService } from '../../assistant/application/writing-agent-service'
import type { WritingAgentTaskService } from '../../assistant/application/writing-agent-task-service'
import type { ResearchService } from '../../worldbuilding/application/research-service'
import type { LocalModelService } from '../../models/application/local-model-service'
import type { LocalModelCatalogFeedService } from '../../models/application/local-model-catalog-feed-service'
import type { BookModelsService } from '../../models/application/book-models-service'
import type { PluginManagement } from '../../writing-plugins/application/plugin-management'
import type { WritingPluginManager } from '../../writing-plugins/application/plugin-manager'
import type { PluginRegistryFeedService } from '../../writing-plugins/application/plugin-registry-feed-service'
import type { VirtualMarkdownTreeService } from './virtual-markdown-tree'

type GateEvaluation =
  | { gated: false }
  | {
      gated: true
      summary: string
      impact: string
      baselineRevision?: string
    }

type RegisteredTool = {
  definition: LanjianToolDefinition
  mutatesWorkspace?: boolean
  evaluateGate?: (args: Record<string, unknown>) => Promise<GateEvaluation>
  execute: (args: Record<string, unknown>, verifiedBaselineRevision?: string) => Promise<{ summary: string; data: unknown }>
}

type PendingConfirmationEntry = LanjianToolPendingConfirmation & {
  arguments: Record<string, unknown>
}

export type LanjianToolBusPorts = {
  projects: ProjectService
  createProject: (input: { name: string; parentDir: string }) => Promise<{ project?: unknown; [k: string]: unknown }>
  changeWorkItem: <T>(operation: () => Promise<T>) => Promise<T>
  defaultLibraryParentDir: () => Promise<string>
  workspace: WorkspaceService
  workspaceBackups: WorkspaceBackupService
  researchLibrary: ResearchLibraryService
  onlineResearch: ResearchService
  documents: DocumentService
  sqliteManuscripts: SqliteManuscriptService
  outlinePlanning: OutlinePlanningService
  writingAgent: WritingAgentService
  writingAgentTasks: WritingAgentTaskService
  projectAi: BookModelsService
  localModels: LocalModelService
  localModelFeed: LocalModelCatalogFeedService
  pluginManagement: () => PluginManagement
  pluginManager: WritingPluginManager
  pluginDiscover: () => PluginRegistryFeedService
  markdownTree: VirtualMarkdownTreeService
  reconcileCharacterStates?: (chapters: Chapter[], scopedIds?: number[]) => Promise<void>
  executeUiAction: (action: WorkbenchUiToolAction) => Promise<Record<string, unknown>>
  notifyWorkspaceMutated: (toolName: string) => void
  notifyConfirmationsChanged: (items: LanjianToolPendingConfirmation[]) => void
}

const CONFIRMATION_TTL_MS = 5 * 60 * 1000

export class LanjianToolBus {
  private readonly tools = new Map<string, RegisteredTool>()
  private readonly confirmations = new Map<string, PendingConfirmationEntry>()

  constructor(private readonly ports: LanjianToolBusPorts) {
    this.registerAllTools()
  }

  private addTool(
    category: LanjianToolCategory,
    name: string,
    title: string,
    safetyTier: LanjianToolSafetyTier,
    description: string,
    inputSchema: Record<string, unknown>,
    handler: Pick<RegisteredTool, 'execute' | 'evaluateGate' | 'mutatesWorkspace'>
  ): void {
    this.tools.set(name, {
      definition: {
        name,
        category,
        title,
        description,
        safetyTier,
        inputSchema
      },
      ...handler
    })
  }

  listDefinitions(): LanjianToolDefinition[] {
    return [...this.tools.values()].map(t => structuredClone(t.definition))
  }

  private pruneConfirmations(): boolean {
    const now = Date.now()
    let changed = false
    for (const [token, item] of this.confirmations) {
      if (Date.parse(item.expiresAt) <= now) {
        this.confirmations.delete(token)
        changed = true
      }
    }
    return changed
  }

  listPendingConfirmations(): LanjianToolPendingConfirmation[] {
    if (this.pruneConfirmations()) {
      this.broadcastConfirmations()
    }
    return [...this.confirmations.values()].map(({ arguments: _args, ...view }) => structuredClone(view))
  }

  private broadcastConfirmations(): void {
    const views = [...this.confirmations.values()].map(({ arguments: _args, ...view }) => structuredClone(view))
    this.ports.notifyConfirmationsChanged(views)
  }

  cancelConfirmation(confirmToken: string): boolean {
    this.pruneConfirmations()
    const deleted = this.confirmations.delete(confirmToken)
    if (deleted) this.broadcastConfirmations()
    return deleted
  }

  async confirm(confirmToken: string): Promise<LanjianToolResult> {
    this.pruneConfirmations()
    const entry = this.confirmations.get(confirmToken)
    if (!entry) {
      throw new AppError('CONFLICT', '该确认请求已过期或已处理，请重新发起操作。', { recoverable: true })
    }
    this.confirmations.delete(confirmToken)
    this.broadcastConfirmations()
    const tool = this.tools.get(entry.tool)
    if (!tool) {
      throw new AppError('NOT_FOUND', `未找到工具：${entry.tool}`, { recoverable: true })
    }
    const { summary, data } = await tool.execute(entry.arguments, entry.currentRevision)
    if (tool.mutatesWorkspace) {
      this.ports.notifyWorkspaceMutated(entry.tool)
    }
    return {
      status: 'completed',
      tool: entry.tool,
      summary,
      data
    }
  }

  async invoke(input: LanjianToolInvokeInput): Promise<LanjianToolResult> {
    this.pruneConfirmations()
    const tool = this.tools.get(input.name)
    if (!tool) {
      throw new AppError('NOT_FOUND', `未注册的岚笺工具：${input.name}`, { recoverable: true })
    }
    const caller: LanjianToolCaller = input.caller ?? 'sdk'
    const rawArgs = input.arguments && typeof input.arguments === 'object' && !Array.isArray(input.arguments)
      ? { ...input.arguments }
      : {}
    const embeddedToken = typeof rawArgs._confirmToken === 'string' ? rawArgs._confirmToken : undefined
    delete rawArgs._confirmToken
    const confirmToken = input.confirmToken ?? embeddedToken

    if (confirmToken) {
      const pending = this.confirmations.get(confirmToken)
      if (!pending || pending.tool !== input.name) {
        throw new AppError('CONFLICT', '确认令牌无效、已过期或与当前工具不匹配。', { recoverable: true })
      }
      return this.confirm(confirmToken)
    }

    if (tool.evaluateGate) {
      const gate = await tool.evaluateGate(rawArgs)
      if (gate.gated) {
        const now = Date.now()
        const token = randomUUID()
        const entry: PendingConfirmationEntry = {
          confirmToken: token,
          tool: input.name,
          title: tool.definition.title,
          summary: gate.summary,
          impact: gate.impact,
          caller,
          createdAt: new Date(now).toISOString(),
          expiresAt: new Date(now + CONFIRMATION_TTL_MS).toISOString(),
          ...(gate.baselineRevision ? { currentRevision: gate.baselineRevision } : {}),
          arguments: rawArgs
        }
        this.confirmations.set(token, entry)
        this.broadcastConfirmations()
        return {
          status: 'confirmation-required',
          tool: input.name,
          confirmToken: token,
          summary: gate.summary,
          impact: gate.impact,
          expiresAt: entry.expiresAt,
          ...(gate.baselineRevision ? { currentRevision: gate.baselineRevision } : {})
        }
      }
    }

    const { summary, data } = await tool.execute(rawArgs)
    if (tool.mutatesWorkspace) {
      this.ports.notifyWorkspaceMutated(input.name)
    }
    return {
      status: 'completed',
      tool: input.name,
      summary,
      data
    }
  }

  private registerAllTools(): void {
    /* ============================== 1. LIBRARY ============================== */
    this.addTool(
      'library',
      'library_list_books',
      '列出书架全部作品',
      'direct',
      '读取本地书架中的所有作品列表、字数章节统计与上次继续写作的作品 ID。',
      { type: 'object', properties: {}, additionalProperties: false },
      {
        execute: async () => {
          const list = await this.ports.projects.list()
          return {
            summary: `已读取书架，共 ${list.projects.length} 部作品。`,
            data: list
          }
        }
      }
    )

    this.addTool(
      'library',
      'library_get_current_book',
      '查看当前打开的作品',
      'direct',
      '读取当前工作台正在编辑的作品摘要与路径；若当前位于书架则返回 initialized=false。',
      { type: 'object', properties: {}, additionalProperties: false },
      {
        execute: async () => {
          const status = await this.ports.projects.status()
          const title =
            typeof status.project === 'object' && status.project !== null && 'title' in status.project
              ? String((status.project as { title?: unknown }).title ?? '')
              : ''
          return {
            summary: status.initialized && title ? `当前作品：《${title}》` : '当前位于书架，尚未打开作品。',
            data: status
          }
        }
      }
    )

    this.addTool(
      'library',
      'library_create_book',
      '新建作品并进入工作台',
      'direct',
      '在指定父目录（未提供则使用默认书架目录）创建一部新小说作品并自动切换到该作品。',
      {
        type: 'object',
        required: ['name'],
        additionalProperties: false,
        properties: {
          name: { type: 'string', description: '作品书名' },
          parentDir: { type: 'string', description: '可选父文件夹绝对路径；省略时自动使用当前书架根目录' }
        }
      },
      {
        mutatesWorkspace: true,
        execute: async args => {
          const name = String(args.name || '').trim()
          if (!name) throw new AppError('VALIDATION_ERROR', '新建作品必须提供书名 name。', { recoverable: true })
          const parentDir = typeof args.parentDir === 'string' && args.parentDir.trim()
            ? args.parentDir.trim()
            : await this.ports.defaultLibraryParentDir()
          const created = await this.ports.createProject({ name, parentDir })
          return {
            summary: `已创建并打开新作品《${name}》。`,
            data: created
          }
        }
      }
    )

    this.addTool(
      'library',
      'library_switch_book',
      '切换打开指定作品',
      'direct',
      '按作品路径 path 或作品书名 title 切换到书架中的某部作品。',
      {
        type: 'object',
        additionalProperties: false,
        properties: {
          path: { type: 'string', description: '作品目录路径' },
          title: { type: 'string', description: '作品书名（未传 path 时按书名匹配）' }
        }
      },
      {
        mutatesWorkspace: true,
        execute: async args => {
          let targetPath = typeof args.path === 'string' ? args.path.trim() : ''
          if (!targetPath && typeof args.title === 'string' && args.title.trim()) {
            const needle = args.title.trim().toLowerCase()
            const shelf = await this.ports.projects.list()
            const found = shelf.projects.find(p => p.title.toLowerCase() === needle || p.title.toLowerCase().includes(needle))
            if (!found) throw new AppError('NOT_FOUND', `书架中未找到名为「${args.title}」的作品。`, { recoverable: true })
            targetPath = found.path
          }
          if (!targetPath) throw new AppError('VALIDATION_ERROR', '请提供要切换的作品 path 或 title。', { recoverable: true })
          const switched = await this.ports.changeWorkItem(() => this.ports.projects.switch(targetPath))
          return {
            summary: `已切换至作品：${targetPath}`,
            data: switched
          }
        }
      }
    )

    this.addTool(
      'library',
      'library_rename_book',
      '重命名作品',
      'direct',
      '修改指定作品（默认当前作品）的正式书名。',
      {
        type: 'object',
        required: ['title'],
        additionalProperties: false,
        properties: {
          title: { type: 'string', description: '新书名' },
          path: { type: 'string', description: '可选作品路径，省略时重命名当前打开作品' }
        }
      },
      {
        mutatesWorkspace: true,
        execute: async args => {
          const title = String(args.title || '').trim()
          if (!title) throw new AppError('VALIDATION_ERROR', '新书名不能为空。', { recoverable: true })
          const path = typeof args.path === 'string' && args.path.trim()
            ? args.path.trim()
            : await this.ports.projects.currentPath()
          const result = await this.ports.projects.renameProject(path, title)
          return {
            summary: `作品已重命名为《${title}》。`,
            data: result
          }
        }
      }
    )

    this.addTool(
      'library',
      'library_backup_workspace',
      '创建当前作品完整性备份',
      'direct',
      '对当前作品执行 SQLite 与可读镜像的一致性备份。',
      { type: 'object', properties: {}, additionalProperties: false },
      {
        execute: async () => {
          const currentPath = await this.ports.projects.currentPath()
          const backupDir = resolve(dirname(currentPath), '.lanjian-backups')
          const backup = await this.ports.workspaceBackups.create(backupDir)
          return {
            summary: `已完成作品备份：${backup.backupPath}`,
            data: backup
          }
        }
      }
    )

    this.addTool(
      'library',
      'library_trash_book',
      '将作品移入系统回收站',
      'gated',
      '将指定作品目录安全移入系统回收站（破坏性操作，必须经过二级确认门禁）。',
      {
        type: 'object',
        required: ['path'],
        additionalProperties: false,
        properties: {
          path: { type: 'string', description: '要移入回收站的作品路径' }
        }
      },
      {
        mutatesWorkspace: true,
        evaluateGate: async args => {
          const path = String(args.path || '').trim()
          if (!path) throw new AppError('VALIDATION_ERROR', '必须指定要移入回收站的作品路径 path。', { recoverable: true })
          return {
            gated: true,
            summary: `准备将作品目录「${path}」移入系统回收站`,
            impact: '该操作会关闭并把整部作品目录移入操作系统回收站，确认后才执行。'
          }
        },
        execute: async args => {
          const path = String(args.path || '').trim()
          const res = await this.ports.changeWorkItem(() => this.ports.projects.trashProject(path))
          return {
            summary: `已将作品《${res.title}》移入系统回收站。`,
            data: res
          }
        }
      }
    )

    /* ============================ 2. WORKSPACE ============================ */
    this.addTool(
      'workspace',
      'workspace_get_book_profile',
      '读取作品定义配置',
      'direct',
      '读取当前作品的《作品定义》（题材、子流派、核心设想、计划卷数、每卷章数、单章字数、视角与文风）。',
      { type: 'object', properties: {}, additionalProperties: false },
      {
        execute: async () => {
          const profile = await this.ports.workspace.bookProfile()
          return {
            summary: `已读取作品定义（${profile.genre || '未设题材'} · 计划 ${profile.plannedVolumes} 卷 × 每卷 ${profile.chaptersPerVolume} 章）。`,
            data: profile
          }
        }
      }
    )

    this.addTool(
      'workspace',
      'workspace_update_book_profile',
      '更新作品定义配置',
      'direct',
      '按字段合并更新当前作品的《作品定义》（如题材 genre、子流派 subgenre、核心设想 coreIdea、计划卷数 plannedVolumes、每卷章数 chaptersPerVolume、单章目标字数 targetWordsPerChapter、默认视角 defaultPov、文风 writingStyle）。',
      {
        type: 'object',
        additionalProperties: false,
        properties: {
          genre: { type: 'string' },
          subgenre: { type: 'string' },
          coreIdea: { type: 'string' },
          plannedVolumes: { type: 'integer', minimum: 1, maximum: 100 },
          chaptersPerVolume: { type: 'integer', minimum: 1, maximum: 500 },
          targetWordsPerChapter: { type: 'integer', minimum: 500, maximum: 50000 },
          audienceScale: { type: 'string' },
          defaultPov: { type: 'string' },
          narrativeDistance: { type: 'string' },
          writingStyle: { type: 'string' }
        }
      },
      {
        mutatesWorkspace: true,
        execute: async args => {
          const current = await this.ports.workspace.bookProfile()
          const merged: BookProfile = {
            ...current,
            ...(typeof args.genre === 'string' ? { genre: args.genre } : {}),
            ...(typeof args.subgenre === 'string' ? { subgenre: args.subgenre } : {}),
            ...(typeof args.coreIdea === 'string' ? { coreIdea: args.coreIdea } : {}),
            ...(typeof args.plannedVolumes === 'number' ? { plannedVolumes: Math.trunc(args.plannedVolumes) } : {}),
            ...(typeof args.chaptersPerVolume === 'number' ? { chaptersPerVolume: Math.trunc(args.chaptersPerVolume) } : {}),
            ...(typeof args.targetWordsPerChapter === 'number' ? { targetWordsPerChapter: Math.trunc(args.targetWordsPerChapter) } : {}),
            ...(typeof args.audienceScale === 'string' ? { audienceScale: args.audienceScale } : {}),
            ...(typeof args.defaultPov === 'string' ? { defaultPov: args.defaultPov } : {}),
            ...(typeof args.narrativeDistance === 'string' ? { narrativeDistance: args.narrativeDistance } : {}),
            ...(typeof args.writingStyle === 'string' ? { writingStyle: args.writingStyle } : {})
          }
          merged.targetWords = merged.plannedVolumes * merged.chaptersPerVolume * merged.targetWordsPerChapter
          const saved = await this.ports.workspace.saveBookProfile(merged)
          return {
            summary: '已保存作品定义更新。',
            data: saved
          }
        }
      }
    )

    /* ============================ 3. MARKDOWN ============================= */
    this.addTool(
      'markdown',
      'markdown_list_tree',
      '列出全书 1:1 .md 虚拟目录树',
      'direct',
      '列出当前作品全部 .md 文档（总纲.md、设定/*.md、素材/*.md、卷纲/*.md、章纲/第XX卷/*.md、正文/第XX卷/*.md）及其最新 revision 版本号与字数。',
      { type: 'object', properties: {}, additionalProperties: false },
      {
        execute: async () => {
          const tree = await this.ports.markdownTree.listTree()
          return {
            summary: `共发现 ${tree.length} 份作品 .md 文档。`,
            data: { documents: tree }
          }
        }
      }
    )

    this.addTool(
      'markdown',
      'markdown_read_document',
      '读取任意 .md 文档内容与版本',
      'direct',
      '读取指定 .md 文档（支持完整相对路径如 "设定/世界观.md"，或简写如 "总纲.md"、"人物设定.md"、"卷纲:1"、"章纲:1"、"正文:1"），返回全文与 revision。',
      {
        type: 'object',
        required: ['target'],
        additionalProperties: false,
        properties: {
          target: { type: 'string', description: '文档相对路径、文件名或 卷纲:1 / 章纲:1 / 正文:1 简写' }
        }
      },
      {
        execute: async args => {
          const doc = await this.ports.markdownTree.readDocument(String(args.target || ''))
          return {
            summary: `已读取「${doc.relativePath}」（${doc.characterCount} 字，revision=${doc.revision.slice(0, 12)}）。`,
            data: doc
          }
        }
      }
    )

    this.addTool(
      'markdown',
      'markdown_write_document',
      '写入或覆盖 .md 文档（含并发与安全门禁）',
      'gated',
      '向指定 .md 文档写入 Markdown 内容。若目标文档当前为空白则直接写入（Tier 1）；若目标文档已有非空内容，则强制核对 expectedRevision 并触发二级确认门禁（Tier 2）以防误覆盖。',
      {
        type: 'object',
        required: ['target', 'content'],
        additionalProperties: false,
        properties: {
          target: { type: 'string', description: '目标 .md 相对路径或简写' },
          content: { type: 'string', description: '要写入的完整 Markdown 文本' },
          expectedRevision: { type: 'string', description: '覆盖已有非空文档时传入最近一次读取到的 revision 以校验并发一致性' }
        }
      },
      {
        mutatesWorkspace: true,
        evaluateGate: async args => {
          const doc = await this.ports.markdownTree.readDocument(String(args.target || ''))
          const expected = typeof args.expectedRevision === 'string' ? args.expectedRevision.trim() : ''
          if (expected && expected !== doc.revision) {
            throw new AppError(
              'CONFLICT',
              `文档「${doc.relativePath}」版本已变化（期望 ${expected.slice(0, 12)}，当前 ${doc.revision.slice(0, 12)}），请先重新读取最新内容。`,
              { recoverable: true }
            )
          }
          if (doc.isEmpty) return { gated: false }
          const nextLen = String(args.content ?? '').length
          return {
            gated: true,
            summary: `准备覆盖已有文档「${doc.relativePath}」（原 ${doc.characterCount} 字 → 新 ${nextLen} 字）`,
            impact: '该文档已有非空内容，确认后将写入 SQLite 正式库并生成新版本记录。',
            baselineRevision: doc.revision
          }
        },
        execute: async (args, verifiedBaselineRevision) => {
          const expected = verifiedBaselineRevision ?? (typeof args.expectedRevision === 'string' ? args.expectedRevision.trim() : undefined)
          const saved = await this.ports.markdownTree.writeDocument(
            String(args.target || ''),
            String(args.content ?? ''),
            expected
          )
          return {
            summary: `已保存文档「${saved.relativePath}」（${saved.characterCount} 字）。`,
            data: saved
          }
        }
      }
    )

    this.addTool(
      'markdown',
      'markdown_patch_document',
      '精确片段替换修补 .md 文档',
      'gated',
      '在指定 .md 文档中将 search 片段精确替换为 replace（校验 expectedRevision 并走确认门禁，避免整篇重写）。',
      {
        type: 'object',
        required: ['target', 'search', 'replace'],
        additionalProperties: false,
        properties: {
          target: { type: 'string', description: '目标 .md 相对路径或简写' },
          search: { type: 'string', description: '要匹配的原文片段' },
          replace: { type: 'string', description: '替换后的新文本' },
          expectedRevision: { type: 'string', description: '可选并发校验 revision' }
        }
      },
      {
        mutatesWorkspace: true,
        evaluateGate: async args => {
          const doc = await this.ports.markdownTree.readDocument(String(args.target || ''))
          const search = String(args.search ?? '')
          if (!search) throw new AppError('VALIDATION_ERROR', 'search 匹配片段不能为空。', { recoverable: true })
          const expected = typeof args.expectedRevision === 'string' ? args.expectedRevision.trim() : ''
          if (expected && expected !== doc.revision) {
            throw new AppError('CONFLICT', `文档「${doc.relativePath}」版本已变化，请重新读取后再修补。`, { recoverable: true })
          }
          if (!doc.content.includes(search)) {
            throw new AppError('VALIDATION_ERROR', `在「${doc.relativePath}」中未找到指定的原文片段。`, { recoverable: true })
          }
          return {
            gated: true,
            summary: `准备局部修补「${doc.relativePath}」（替换 ${search.length} 字 → ${String(args.replace ?? '').length} 字）`,
            impact: '将在校验原版本无并发修改后把局部补丁写入正式数据库。',
            baselineRevision: doc.revision
          }
        },
        execute: async (args, verifiedBaselineRevision) => {
          const doc = await this.ports.markdownTree.readDocument(String(args.target || ''))
          const expected = verifiedBaselineRevision ?? (typeof args.expectedRevision === 'string' ? args.expectedRevision.trim() : doc.revision)
          if (expected && expected !== doc.revision) {
            throw new AppError('CONFLICT', `文档「${doc.relativePath}」在确认期间发生了并发更改，未执行替换。`, { recoverable: true })
          }
          const search = String(args.search ?? '')
          const replace = String(args.replace ?? '')
          if (!doc.content.includes(search)) {
            throw new AppError('VALIDATION_ERROR', `在「${doc.relativePath}」中未找到指定的原文片段。`, { recoverable: true })
          }
          const patched = doc.content.replace(search, replace)
          const saved = await this.ports.markdownTree.writeDocument(doc.relativePath, patched, doc.revision)
          return {
            summary: `已完成「${saved.relativePath}」局部替换修补。`,
            data: saved
          }
        }
      }
    )

    this.addTool(
      'markdown',
      'markdown_search',
      '跨目录全文搜索 .md 文档',
      'direct',
      '在当前作品的总纲、卷纲、章纲、正文、设定与素材 .md 文档中执行关键词全文检索。',
      {
        type: 'object',
        required: ['query'],
        additionalProperties: false,
        properties: {
          query: { type: 'string', description: '检索关键词' },
          limit: { type: 'integer', minimum: 1, maximum: 100, description: '返回最大命中条数，默认 20' }
        }
      },
      {
        execute: async args => {
          const hits = await this.ports.markdownTree.search(
            String(args.query || ''),
            typeof args.limit === 'number' ? args.limit : 20
          )
          return {
            summary: `检索「${String(args.query || '')}」命中 ${hits.length} 处。`,
            data: { hits }
          }
        }
      }
    )

    /* =================== 4. PLANNING / MANUSCRIPT / REVIEW =================== */
    this.addTool(
      'planning',
      'planning_list_structure',
      '读取卷章结构与归属关系',
      'direct',
      '读取当前作品的篇卷列表、章节卷归属、章纲状态与已建正文章节清单。',
      { type: 'object', properties: {}, additionalProperties: false },
      {
        execute: async () => {
          const [status, outlines, chapters] = await Promise.all([
            this.ports.outlinePlanning.status(),
            this.ports.documents.outlines(),
            this.ports.documents.chapters()
          ])
          return {
            summary: `当前共 ${status.volumes.length} 卷、${chapters.length} 章正文。`,
            data: {
              volumes: status.volumes,
              chapterPlacements: status.chapterPlacements,
              chapterOutlines: outlines.chapterOutlines ?? [],
              chapters: chapters.map(c => ({ id: c.id, position: c.position, title: c.title, wordCount: c.word_count, revision: c.revision }))
            }
          }
        }
      }
    )

    this.addTool(
      'planning',
      'planning_create_volume',
      '新建篇卷',
      'direct',
      '在当前作品中创建新的一卷（如 "第一卷 初入雾港"）并初始化卷纲节点。',
      {
        type: 'object',
        required: ['title'],
        additionalProperties: false,
        properties: {
          title: { type: 'string', description: '新卷名称' },
          initialOutline: { type: 'string', description: '可选的初始卷纲 Markdown 内容' }
        }
      },
      {
        mutatesWorkspace: true,
        execute: async args => {
          const title = String(args.title || '').trim()
          if (!title) throw new AppError('VALIDATION_ERROR', '卷名 title 不能为空。', { recoverable: true })
          const status = await this.ports.outlinePlanning.createVolume(title)
          const createdVol = status.volumes.at(-1)
          if (createdVol) {
            await this.ports.outlinePlanning.updateOutline(
              createdVol.volume,
              typeof args.initialOutline === 'string' ? args.initialOutline : ''
            )
          }
          return {
            summary: `已新建第 ${createdVol?.volume ?? status.volumes.length} 卷「${title}」。`,
            data: { volume: createdVol?.volume ?? status.volumes.length, title, volumes: status.volumes }
          }
        }
      }
    )

    this.addTool(
      'planning',
      'planning_rename_volume',
      '重命名篇卷',
      'direct',
      '修改指定卷号（volume）的卷名。',
      {
        type: 'object',
        required: ['volume', 'title'],
        additionalProperties: false,
        properties: {
          volume: { type: 'integer', minimum: 1 },
          title: { type: 'string' }
        }
      },
      {
        mutatesWorkspace: true,
        execute: async args => {
          const volume = Number(args.volume)
          const title = String(args.title || '').trim()
          const status = await this.ports.outlinePlanning.renameVolume(volume, title)
          return {
            summary: `第 ${volume} 卷已重命名为「${title}」。`,
            data: status.volumes
          }
        }
      }
    )

    this.addTool(
      'planning',
      'planning_create_chapter',
      '新建章节与所属卷绑定',
      'direct',
      '在当前作品中新建一章正文（及可选初始章纲），并自动或按指定卷号归入对应篇卷。',
      {
        type: 'object',
        additionalProperties: false,
        properties: {
          title: { type: 'string', description: '可选章节标题' },
          volume: { type: 'integer', minimum: 1, description: '可选所属卷号；省略时自动归入最后一卷或自动初始化第一卷' },
          initialOutline: { type: 'string', description: '可选初始章纲内容' }
        }
      },
      {
        mutatesWorkspace: true,
        execute: async args => {
          let chapter = await this.ports.documents.createChapter()
          if (typeof args.title === 'string' && args.title.trim()) {
            chapter = await this.ports.documents.updateChapter(chapter.id, {
              title: args.title.trim(),
              content: chapter.content,
              reason: 'manual',
              ...(chapter.revision ? { expectedRevision: chapter.revision } : {})
            })
          }
          const status = await this.ports.outlinePlanning.status()
          let vol = typeof args.volume === 'number' && args.volume >= 1 ? Math.trunc(args.volume) : status.volumes.at(-1)?.volume
          if (!vol) {
            await this.ports.outlinePlanning.createVolume('第一卷')
            await this.ports.outlinePlanning.updateOutline(1, '')
            vol = 1
          }
          await this.ports.outlinePlanning.placeChapter(chapter.id, vol)
          if (typeof args.initialOutline === 'string' && args.initialOutline.trim()) {
            await this.ports.outlinePlanning.updateChapterOutline(chapter.id, args.initialOutline.trim())
          }
          return {
            summary: `已新建第 ${chapter.position} 章「${chapter.title}」（归属第 ${vol} 卷）。`,
            data: { chapter, volume: vol }
          }
        }
      }
    )

    this.addTool(
      'planning',
      'planning_reorder_chapter',
      '调整章节顺序',
      'direct',
      '将指定 chapterId 调整到新的章节位置 position（从 1 开始）。',
      {
        type: 'object',
        required: ['chapterId', 'position'],
        additionalProperties: false,
        properties: {
          chapterId: { type: 'integer', minimum: 1 },
          position: { type: 'integer', minimum: 1 }
        }
      },
      {
        mutatesWorkspace: true,
        execute: async args => {
          const chapters = await this.ports.documents.reorderChapter(Number(args.chapterId), Number(args.position))
          await this.ports.reconcileCharacterStates?.(chapters)
          return {
            summary: `已将章节 #${args.chapterId} 移动至第 ${args.position} 章位置。`,
            data: { chapters: chapters.map(c => ({ id: c.id, position: c.position, title: c.title })) }
          }
        }
      }
    )

    this.addTool(
      'planning',
      'planning_delete_chapter',
      '将章节移入章节回收站',
      'gated',
      '将指定 chapterId 的章节移入作品内章节回收站（需二级确认门禁，可随时恢复）。',
      {
        type: 'object',
        required: ['chapterId'],
        additionalProperties: false,
        properties: {
          chapterId: { type: 'integer', minimum: 1 }
        }
      },
      {
        mutatesWorkspace: true,
        evaluateGate: async args => {
          const ch = await this.ports.documents.chapter(Number(args.chapterId))
          return {
            gated: true,
            summary: `准备将第 ${ch.position} 章「${ch.title}」（${ch.word_count} 字）移入章节回收站`,
            impact: '确认后章节将移入作品章节回收站，可在回收站恢复。',
            ...(ch.revision ? { baselineRevision: ch.revision } : {})
          }
        },
        execute: async args => {
          const id = Number(args.chapterId)
          const res = await this.ports.documents.deleteChapter(id)
          await this.ports.reconcileCharacterStates?.([], [id])
          return {
            summary: `章节 #${id} 已移入章节回收站。`,
            data: res
          }
        }
      }
    )

    this.addTool(
      'manuscript',
      'manuscript_start_ai_draft',
      '发起章节正文 AI 候选起草任务',
      'direct',
      '为指定章节发起后台 AI 写作候选任务（continue 续写 / rewrite 改写 / expand 扩写 / polish 润色）；生成的候选由作者核对采用，不会静默覆盖现有正文。',
      {
        type: 'object',
        required: ['chapterId', 'instruction'],
        additionalProperties: false,
        properties: {
          chapterId: { type: 'integer', minimum: 1 },
          instruction: { type: 'string', description: '本章写作或改写指令' },
          skill: { type: 'string', enum: ['continue', 'rewrite', 'expand', 'compress', 'polish', 'custom'] }
        }
      },
      {
        execute: async args => {
          const chapter = await this.ports.documents.chapter(Number(args.chapterId))
          const skill = (typeof args.skill === 'string' ? args.skill : 'continue') as
            | 'continue'
            | 'rewrite'
            | 'expand'
            | 'compress'
            | 'polish'
            | 'custom'
          const task = await this.ports.writingAgentTasks.start({
            operationId: randomUUID(),
            request: {
              chapterId: chapter.id,
              message: String(args.instruction || '').trim() || '按本章章纲起草本章正文',
              currentDraft: chapter.content,
              preferredSkill: skill
            }
          })
          return {
            summary: `已启动第 ${chapter.position} 章 AI 写作候选任务（taskId=${task.id}）。`,
            data: { taskId: task.id, status: task.status, chapterId: chapter.id }
          }
        }
      }
    )

    this.addTool(
      'review',
      'review_check_chapter',
      '按需检查章节正文一致性与章纲差异',
      'direct',
      '以当前正文、章纲与纪事计划、设定及前文事实为上下文，按需核对矛盾、遗漏与计划差异（只读诊断，绝不自动改写正文）。',
      {
        type: 'object',
        additionalProperties: false,
        properties: {
          chapterId: { type: 'integer', minimum: 1, description: '要检查的章节 ID；省略时取第一章或最后编辑章' },
          mode: { type: 'string', enum: ['fast-overview', 'ai-deep-review'], description: 'fast-overview 返回即时本地一致性概览；ai-deep-review 调用模型做深度逐句核对' }
        }
      },
      {
        execute: async args => {
          let chapterId = typeof args.chapterId === 'number' ? Math.trunc(args.chapterId) : 0
          if (!chapterId) {
            const list = await this.ports.documents.chapters()
            if (!list.length) throw new AppError('NOT_FOUND', '当前作品尚无正文章节可供检查。', { recoverable: true })
            chapterId = list[list.length - 1]!.id
          }
          const overview = await this.ports.workspace.consistencyOverview(chapterId)
          if (args.mode === 'ai-deep-review') {
            const chapter = await this.ports.documents.chapter(chapterId)
            const turn = await this.ports.projects.runInCurrentBook(() =>
              this.ports.writingAgent.run({
                chapterId,
                message: '请结合本章章纲、纪事计划、设定与已写前文，给出附原句和依据的矛盾、遗漏及计划差异检查报告，不要直接改写正文。',
                currentDraft: chapter.content,
                preferredSkill: 'review'
              })
            )
            return {
              summary: `已完成第 ${chapter.position} 章 AI 深度正文检查。`,
              data: { chapterId, overview, aiReviewAnswer: turn.answer, proposalReport: turn.proposal?.report ?? null }
            }
          }
          return {
            summary: `已生成章节 #${chapterId} 一致性检查概览（待核对项 ${overview.items.length} 项）。`,
            data: overview
          }
        }
      }
    )

    /* =================== 5. RESEARCH / MODELS / PLUGINS =================== */
    this.addTool(
      'research',
      'research_add_note',
      '新增灵感便签或参考资料卡',
      'direct',
      '向当前作品的《素材/灵感便签.md》或《素材/自备资料.md》快速追加一条灵感或考据资料。',
      {
        type: 'object',
        required: ['kind', 'title', 'content'],
        additionalProperties: false,
        properties: {
          kind: { type: 'string', enum: ['idea', 'manual-source'] },
          title: { type: 'string' },
          content: { type: 'string' },
          notes: { type: 'string' }
        }
      },
      {
        mutatesWorkspace: true,
        execute: async args => {
          const root = await this.ports.projects.currentPath()
          const title = String(args.title || '').trim()
          const content = String(args.content || '').trim()
          if (args.kind === 'manual-source') {
            const card = await this.ports.researchLibrary.createSource({
              sourceType: 'manual',
              provider: 'manual',
              title,
              excerpt: content,
              userNotes: typeof args.notes === 'string' ? args.notes : ''
            })
            return { summary: `已新增自备资料卡「${card.title}」。`, data: card }
          }
          const idea = await this.ports.sqliteManuscripts.saveIdea(root, { title, content })
          return { summary: `已新增灵感便签「${idea.title}」。`, data: idea }
        }
      }
    )

    this.addTool(
      'research',
      'research_web_search',
      '联网检索采风资料',
      'direct',
      '调用已配置的联网采风接口搜索设定或考据资料。',
      {
        type: 'object',
        required: ['query'],
        additionalProperties: false,
        properties: {
          query: { type: 'string' }
        }
      },
      {
        execute: async args => {
          const res = await this.ports.onlineResearch.search(String(args.query || ''))
          return {
            summary: `联网采风完成：${String(args.query || '')}`,
            data: res
          }
        }
      }
    )

    this.addTool(
      'models',
      'models_manage_local_feed',
      '查询/刷新本地模型清单与切换下载镜像',
      'direct',
      '查看本机 GGUF 模型列表与远程订阅源状态，或一键刷新远程模型下载链接、切换 HuggingFace / HF-Mirror 国内加速镜像。',
      {
        type: 'object',
        additionalProperties: false,
        properties: {
          action: { type: 'string', enum: ['status', 'refresh', 'set-mirror'], description: '默认 status' },
          mirror: { type: 'string', enum: ['huggingface', 'hf-mirror', 'custom'] },
          feedUrl: { type: 'string' },
          customMirrorOrigin: { type: 'string' }
        }
      },
      {
        execute: async args => {
          const action = typeof args.action === 'string' ? args.action : 'status'
          if (action === 'set-mirror') {
            const current = await this.ports.localModelFeed.state()
            const mirror = (typeof args.mirror === 'string' ? args.mirror : current.mirror) as LocalModelMirrorId
            const updated = await this.ports.localModelFeed.updateConfig({
              feedUrl: typeof args.feedUrl === 'string' ? args.feedUrl : current.feedUrl,
              autoUpdate: current.autoUpdate,
              mirror,
              customMirrorOrigin: typeof args.customMirrorOrigin === 'string' ? args.customMirrorOrigin : current.customMirrorOrigin
            })
            return {
              summary: `本地模型下载通道已切换为 ${updated.mirror}。`,
              data: updated
            }
          }
          if (action === 'refresh') {
            const refreshed = await this.ports.localModelFeed.refreshFeed()
            return {
              summary: `已同步模型目录（共 ${refreshed.models.length} 个本地模型）。`,
              data: refreshed
            }
          }
          const [feed, models, aiSettings] = await Promise.all([
            this.ports.localModelFeed.state(),
            this.ports.localModels.list(),
            this.ports.projectAi.get().catch(() => null)
          ])
          return {
            summary: `本地模型共 ${models.length} 个（${models.filter(m => m.state === 'ready').length} 个已就绪，镜像=${feed.mirror}）。`,
            data: { feed, models, activeRouting: aiSettings?.routingMode ?? null }
          }
        }
      }
    )

    this.addTool(
      'plugins',
      'plugins_manage',
      '浏览发现市场与启停写作插件',
      'direct',
      '浏览 Magpie 风格发现市场插件目录、查看已安装插件列表，或按 pluginId 开关全局/当前作品插件启用状态。',
      {
        type: 'object',
        additionalProperties: false,
        properties: {
          action: { type: 'string', enum: ['discover', 'installed', 'enable-global', 'disable-global', 'toggle-book'] },
          pluginId: { type: 'string' },
          enabled: { type: 'boolean' }
        }
      },
      {
        mutatesWorkspace: true,
        execute: async args => {
          const action = typeof args.action === 'string' ? args.action : 'discover'
          if (action === 'discover') {
            const catalog = await this.ports.pluginDiscover().discoverCatalog(true)
            return {
              summary: `发现市场共有 ${catalog.items.length} 款可用插件。`,
              data: catalog
            }
          }
          const view = await this.ports.pluginManagement().list(true)
          if (action === 'installed') {
            return {
              summary: `本机已安装 ${view.plugins.length} 款插件。`,
              data: view
            }
          }
          const pluginId = String(args.pluginId || '').trim()
          const target = view.plugins.find(p => p.id === pluginId)
          if (!target) throw new AppError('NOT_FOUND', `未找到已安装插件：${pluginId}`, { recoverable: true })
          const ver = target.versions.find(v => v.digest === target.current)!
          if (action === 'enable-global') {
            await this.ports.pluginManager.setEnabled(pluginId, true, ver.grants.length ? ver.grants : ver.manifest.capabilities, view.revision)
            return { summary: `已全局启用插件「${ver.manifest.name}」。`, data: { pluginId, enabled: true } }
          }
          if (action === 'disable-global') {
            await this.ports.pluginManager.setEnabled(pluginId, false, [], view.revision)
            return { summary: `已全局停用插件「${ver.manifest.name}」。`, data: { pluginId, enabled: false } }
          }
          if (action === 'toggle-book') {
            if (!view.book) throw new AppError('PROJECT_NOT_OPEN', '请先打开一部作品再设置本书插件启用状态。', { recoverable: true })
            const nextEnabled = typeof args.enabled === 'boolean' ? args.enabled : !target.bookEnabled
            await this.ports.pluginManagement().setBookEnabled({
              id: pluginId,
              revision: view.revision,
              enabled: nextEnabled,
              bookToken: view.book.token
            })
            return { summary: `${nextEnabled ? '已为本书启用' : '已取消本书启用'}插件「${ver.manifest.name}」。`, data: { pluginId, bookEnabled: nextEnabled } }
          }
          return { summary: '已读取插件状态。', data: view }
        }
      }
    )

    /* ============================ 6. WORKBENCH ============================ */
    this.addTool(
      'workbench',
      'workbench_control_ui',
      '实时操控工作台标签页、分屏、面板与主题',
      'direct',
      '实时读取或操控岚笺前端工作台界面：获取当前打开标签页与选区（get-state）、在主栏或右侧分栏打开任意 .md / 作品定义 / 纪事 / 插件市场 / 设置页（open-document）、开关左右侧栏/底栏/分屏/专注模式（layout-control）、切换明暗与历史配色主题（set-theme）或发送桌面通知（notify）。',
      {
        type: 'object',
        required: ['action'],
        additionalProperties: false,
        properties: {
          action: { type: 'string', enum: ['get-state', 'open-document', 'layout-control', 'set-theme', 'notify'] },
          target: {
            type: 'string',
            description: 'open-document 时填 .md 路径或 profile/chronicle/plugins/ai-chat/settings；layout-control 时填 left-sidebar | bottom-panel | right-assistant | split-right | focus-mode | ai-tab | plugins-market | settings | library'
          },
          inSplit: { type: 'boolean', description: 'open-document 时是否在右侧对照分栏中打开' },
          visible: { type: 'boolean', description: 'layout-control 时显式指定开启或收起，省略则切换' },
          section: { type: 'string', description: '打开 settings 时的子页 ID（如 local-models, connection, mcp-voice, appearance）' },
          theme: { type: 'string', description: 'set-theme 时的主题名称或 dark / light' },
          tone: { type: 'string', enum: ['info', 'success', 'warning', 'error'] },
          title: { type: 'string' },
          detail: { type: 'string' }
        }
      },
      {
        execute: async args => {
          const act = String(args.action || 'get-state')
          let uiPayload: WorkbenchUiToolAction
          if (act === 'open-document') {
            uiPayload = {
              action: 'open-document',
              target: String(args.target || '总纲.md'),
              ...(typeof args.inSplit === 'boolean' ? { inSplit: args.inSplit } : {})
            }
          } else if (act === 'layout-control') {
            uiPayload = {
              action: 'layout-control',
              target: (String(args.target || 'left-sidebar') as Extract<WorkbenchUiToolAction, { action: 'layout-control' }>['target']),
              ...(typeof args.visible === 'boolean' ? { visible: args.visible } : {}),
              ...(typeof args.section === 'string' ? { section: args.section } : {})
            }
          } else if (act === 'set-theme') {
            uiPayload = {
              action: 'set-theme',
              theme: String(args.theme || 'astryx-dark')
            }
          } else if (act === 'notify') {
            uiPayload = {
              action: 'notify',
              tone: (typeof args.tone === 'string' ? args.tone : 'info') as 'info' | 'success' | 'warning' | 'error',
              title: String(args.title || '岚笺助手通知'),
              ...(typeof args.detail === 'string' ? { detail: args.detail } : {})
            }
          } else {
            uiPayload = { action: 'get-state' }
          }
          const response = await this.ports.executeUiAction(uiPayload)
          return {
            summary: typeof response.summary === 'string' ? response.summary : `已执行工作台界面动作：${act}`,
            data: response
          }
        }
      }
    )
  }
}
