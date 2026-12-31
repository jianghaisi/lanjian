import { boundedBoolean, boundedInteger, boundedString, exactArgs, exactRecord, invalid, requiredString, uuid } from '../core/validation'

export const lanjianToolCategories = [
  'library',
  'workspace',
  'markdown',
  'planning',
  'manuscript',
  'review',
  'research',
  'models',
  'plugins',
  'workbench'
] as const
export type LanjianToolCategory = typeof lanjianToolCategories[number]

export const lanjianToolSafetyTiers = ['direct', 'gated'] as const
export type LanjianToolSafetyTier = typeof lanjianToolSafetyTiers[number]

export const lanjianToolCallers = ['assistant', 'voice', 'palette', 'mcp', 'sdk'] as const
export type LanjianToolCaller = typeof lanjianToolCallers[number]

export type LanjianToolDefinition = {
  name: string
  category: LanjianToolCategory
  title: string
  description: string
  safetyTier: LanjianToolSafetyTier
  inputSchema: Record<string, unknown>
}

export type LanjianToolInvokeInput = {
  name: string
  arguments: Record<string, unknown>
  caller?: LanjianToolCaller
  confirmToken?: string
}

export type LanjianToolPendingConfirmation = {
  confirmToken: string
  tool: string
  title: string
  summary: string
  impact: string
  caller: LanjianToolCaller
  createdAt: string
  expiresAt: string
  currentRevision?: string
}

export type LanjianToolResult =
  | {
      status: 'completed'
      tool: string
      summary: string
      data: unknown
    }
  | {
      status: 'confirmation-required'
      tool: string
      confirmToken: string
      summary: string
      impact: string
      expiresAt: string
      currentRevision?: string
    }

export type WorkbenchUiToolAction =
  | { action: 'get-state' }
  | { action: 'open-document'; target: string; inSplit?: boolean }
  | { action: 'layout-control'; target: 'left-sidebar' | 'bottom-panel' | 'right-assistant' | 'split-right' | 'focus-mode' | 'ai-tab' | 'plugins-market' | 'settings' | 'library'; visible?: boolean; section?: string }
  | { action: 'set-theme'; theme: string }
  | { action: 'notify'; tone: 'info' | 'success' | 'warning' | 'error'; title: string; detail?: string }

export type WorkbenchUiToolRequestEnvelope = {
  requestId: string
  payload: WorkbenchUiToolAction
}

export type WorkbenchUiToolResponseEnvelope = {
  requestId: string
  ok: boolean
  data?: Record<string, unknown>
  error?: string
}

export type McpServerConfigInput = {
  enabled: boolean
  preferredPort?: number
}

export type McpServerStatus = {
  enabled: boolean
  running: boolean
  host: string
  port: number
  url: string
  token: string
  endpointFilePath: string
  stdioScriptPath: string
  toolCount: number
  resourceCount: number
  lastError: string | null
  clientConfigSnippets: {
    stdioJson: string
    httpJson: string
  }
}

export type DesktopToolBusApi = {
  list(): Promise<LanjianToolDefinition[]>
  invoke(input: LanjianToolInvokeInput): Promise<LanjianToolResult>
  confirm(confirmToken: string): Promise<LanjianToolResult>
  cancelConfirmation(confirmToken: string): Promise<boolean>
  pendingConfirmations(): Promise<LanjianToolPendingConfirmation[]>
}

export type DesktopMcpApi = {
  status(): Promise<McpServerStatus>
  updateConfig(input: McpServerConfigInput): Promise<McpServerStatus>
  rotateToken(): Promise<McpServerStatus>
}

function toolName(v: unknown, field = 'name'): string {
  const s = requiredString(v, field, 64)
  if (!/^[a-z][a-z0-9_]{1,63}$/.test(s)) invalid(field, '工具标识格式无效')
  return s
}

function plainObject(v: unknown, field: string): Record<string, unknown> {
  if (!v || typeof v !== 'object' || Array.isArray(v)) invalid(field, '必须是对象')
  return v as Record<string, unknown>
}

export function decodeToolBusInvokeArgs(args: unknown[]): [LanjianToolInvokeInput] {
  exactArgs(args, 1)
  const raw = exactRecord(args[0], 'input', ['name', 'arguments', ...(args[0] && typeof args[0] === 'object' && Object.hasOwn(args[0], 'caller') ? ['caller'] : []), ...(args[0] && typeof args[0] === 'object' && Object.hasOwn(args[0], 'confirmToken') ? ['confirmToken'] : [])])
  const name = toolName(raw.name)
  const toolArgs = plainObject(raw.arguments, 'arguments')
  if (JSON.stringify(toolArgs).length > 2_500_000) invalid('arguments', '工具参数过大')
  const caller = raw.caller === undefined ? undefined : (() => {
    const c = requiredString(raw.caller, 'caller', 32)
    if (!lanjianToolCallers.includes(c as LanjianToolCaller)) invalid('caller', '调用来源无效')
    return c as LanjianToolCaller
  })()
  const confirmToken = raw.confirmToken === undefined ? undefined : uuid(raw.confirmToken, 'confirmToken')
  return [{
    name,
    arguments: toolArgs,
    ...(caller ? { caller } : {}),
    ...(confirmToken ? { confirmToken } : {})
  }]
}

export function decodeToolBusConfirmTokenArgs(args: unknown[]): [string] {
  exactArgs(args, 1)
  return [uuid(args[0], 'confirmToken')]
}

export function decodeMcpConfigArgs(args: unknown[]): [McpServerConfigInput] {
  exactArgs(args, 1)
  const hasPort = Boolean(args[0] && typeof args[0] === 'object' && Object.hasOwn(args[0], 'preferredPort'))
  const raw = exactRecord(args[0], 'config', ['enabled', ...(hasPort ? ['preferredPort'] : [])])
  const enabled = boundedBoolean(raw.enabled, 'enabled')
  const preferredPort = raw.preferredPort === undefined
    ? undefined
    : boundedInteger(raw.preferredPort, 'preferredPort', 1024, 65535)
  return [{ enabled, ...(preferredPort !== undefined ? { preferredPort } : {}) }]
}

export function decodeLanjianToolDefinition(value: unknown): LanjianToolDefinition {
  const r = exactRecord(value, 'tool', ['name', 'category', 'title', 'description', 'safetyTier', 'inputSchema'])
  const name = toolName(r.name, 'tool.name')
  const cat = requiredString(r.category, 'tool.category', 32)
  if (!lanjianToolCategories.includes(cat as LanjianToolCategory)) invalid('tool.category', '类别无效')
  const tier = requiredString(r.safetyTier, 'tool.safetyTier', 16)
  if (!lanjianToolSafetyTiers.includes(tier as LanjianToolSafetyTier)) invalid('tool.safetyTier', '安全等级无效')
  return {
    name,
    category: cat as LanjianToolCategory,
    title: requiredString(r.title, 'tool.title', 200),
    description: requiredString(r.description, 'tool.description', 4000),
    safetyTier: tier as LanjianToolSafetyTier,
    inputSchema: plainObject(r.inputSchema, 'tool.inputSchema')
  }
}

export function decodeLanjianToolDefinitions(value: unknown): LanjianToolDefinition[] {
  if (!Array.isArray(value) || value.length > 200) invalid('tools', '工具数量越界')
  const seen = new Set<string>()
  return value.map(item => {
    const def = decodeLanjianToolDefinition(item)
    if (seen.has(def.name)) invalid('tools', '重复工具标识')
    seen.add(def.name)
    return def
  })
}

export function decodeLanjianToolPendingConfirmation(value: unknown): LanjianToolPendingConfirmation {
  const hasRev = Boolean(value && typeof value === 'object' && Object.hasOwn(value, 'currentRevision') && (value as Record<string, unknown>).currentRevision !== undefined)
  const r = exactRecord(value, 'confirmation', ['confirmToken', 'tool', 'title', 'summary', 'impact', 'caller', 'createdAt', 'expiresAt', ...(hasRev ? ['currentRevision'] : [])])
  const caller = requiredString(r.caller, 'caller', 32)
  if (!lanjianToolCallers.includes(caller as LanjianToolCaller)) invalid('caller', '来源无效')
  return {
    confirmToken: uuid(r.confirmToken, 'confirmToken'),
    tool: toolName(r.tool, 'tool'),
    title: requiredString(r.title, 'title', 200),
    summary: requiredString(r.summary, 'summary', 2000),
    impact: requiredString(r.impact, 'impact', 2000),
    caller: caller as LanjianToolCaller,
    createdAt: requiredString(r.createdAt, 'createdAt', 64),
    expiresAt: requiredString(r.expiresAt, 'expiresAt', 64),
    ...(hasRev ? { currentRevision: requiredString(r.currentRevision, 'currentRevision', 256) } : {})
  }
}

export function decodeLanjianToolResult(value: unknown): LanjianToolResult {
  const obj = plainObject(value, 'result')
  if (obj.status === 'completed') {
    const r = exactRecord(value, 'result', ['status', 'tool', 'summary', 'data'])
    return {
      status: 'completed',
      tool: toolName(r.tool, 'tool'),
      summary: requiredString(r.summary, 'summary', 10_000),
      data: r.data
    }
  }
  if (obj.status === 'confirmation-required') {
    const hasRev = Object.hasOwn(obj, 'currentRevision') && obj.currentRevision !== undefined
    const r = exactRecord(value, 'result', ['status', 'tool', 'confirmToken', 'summary', 'impact', 'expiresAt', ...(hasRev ? ['currentRevision'] : [])])
    return {
      status: 'confirmation-required',
      tool: toolName(r.tool, 'tool'),
      confirmToken: uuid(r.confirmToken, 'confirmToken'),
      summary: requiredString(r.summary, 'summary', 10_000),
      impact: requiredString(r.impact, 'impact', 10_000),
      expiresAt: requiredString(r.expiresAt, 'expiresAt', 64),
      ...(hasRev ? { currentRevision: requiredString(r.currentRevision, 'currentRevision', 256) } : {})
    }
  }
  return invalid('result.status', '状态无效')
}

export function decodeMcpServerStatus(value: unknown): McpServerStatus {
  const r = exactRecord(value, 'mcpStatus', [
    'enabled',
    'running',
    'host',
    'port',
    'url',
    'token',
    'endpointFilePath',
    'stdioScriptPath',
    'toolCount',
    'resourceCount',
    'lastError',
    'clientConfigSnippets'
  ])
  const snippets = exactRecord(r.clientConfigSnippets, 'clientConfigSnippets', ['stdioJson', 'httpJson'])
  const host = requiredString(r.host, 'host', 64)
  if (host !== '127.0.0.1') invalid('host', 'MCP 仅允许绑定 127.0.0.1')
  return {
    enabled: boundedBoolean(r.enabled, 'enabled'),
    running: boundedBoolean(r.running, 'running'),
    host,
    port: boundedInteger(r.port, 'port', 0, 65535),
    url: boundedString(r.url, 'url', 512),
    token: requiredString(r.token, 'token', 256),
    endpointFilePath: requiredString(r.endpointFilePath, 'endpointFilePath', 4096),
    stdioScriptPath: requiredString(r.stdioScriptPath, 'stdioScriptPath', 4096),
    toolCount: boundedInteger(r.toolCount, 'toolCount', 0, 500),
    resourceCount: boundedInteger(r.resourceCount, 'resourceCount', 0, 100_000),
    lastError: r.lastError === null ? null : requiredString(r.lastError, 'lastError', 4000),
    clientConfigSnippets: {
      stdioJson: requiredString(snippets.stdioJson, 'stdioJson', 16_384),
      httpJson: requiredString(snippets.httpJson, 'httpJson', 16_384)
    }
  }
}

export const toolBusResultDecoders = {
  'tool-bus:list': decodeLanjianToolDefinitions,
  'tool-bus:invoke': decodeLanjianToolResult,
  'tool-bus:confirm': decodeLanjianToolResult,
  'tool-bus:cancel-confirm': (v: unknown) => boundedBoolean(v, 'cancelled'),
  'tool-bus:pending': (v: unknown) => {
    if (!Array.isArray(v) || v.length > 100) invalid('pending', '待确认数量无效')
    return v.map(decodeLanjianToolPendingConfirmation)
  }
}

export const mcpResultDecoders = {
  'mcp:status': decodeMcpServerStatus,
  'mcp:update-config': decodeMcpServerStatus,
  'mcp:rotate-token': decodeMcpServerStatus
}
