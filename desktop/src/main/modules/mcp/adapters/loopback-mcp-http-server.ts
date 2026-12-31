import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { atomicJson, readSmallJson } from '../../models/adapters/local-models/install-files'
import { AppError } from '../../../core/errors/app-error'
import type { McpServerConfigInput, McpServerStatus } from '../../../../contracts/mcp/tool-bus-contracts'
import type { LanjianToolBus } from '../application/lanjian-tool-bus'
import type { VirtualMarkdownTreeService } from '../application/virtual-markdown-tree'
import type { ProjectService } from '../../library/application/project-service'
import type { WorkspaceService } from '../../library/application/workspace-service'

type StoredMcpConfig = {
  version: 1
  enabled: boolean
  preferredPort: number
  token: string
}

type JsonRpcRequest = {
  jsonrpc: '2.0'
  id?: string | number | null
  method: string
  params?: Record<string, unknown>
}

const CONFIG_FILE = 'mcp-server-config.json'
const ENDPOINT_FILE = 'mcp-endpoint.json'
const DEFAULT_PREFERRED_PORT = 39271
const MAX_BODY_BYTES = 4 * 1024 * 1024

function generateToken(): string {
  return randomBytes(32).toString('hex')
}

function constantTimeEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8')
  const bufB = Buffer.from(b, 'utf8')
  if (bufA.length !== bufB.length) return false
  return timingSafeEqual(bufA, bufB)
}

export class LoopbackMcpHttpServer {
  private server: Server | null = null
  private config: StoredMcpConfig = {
    version: 1,
    enabled: true,
    preferredPort: DEFAULT_PREFERRED_PORT,
    token: generateToken()
  }
  private activePort = 0
  private lastError: string | null = null
  private initialized?: Promise<void>

  constructor(
    private readonly userDataDir: string,
    private readonly stdioScriptPath: string,
    private readonly appVersion: () => string,
    private readonly toolBus: LanjianToolBus,
    private readonly markdownTree: VirtualMarkdownTreeService,
    private readonly projects: ProjectService,
    private readonly workspace: WorkspaceService
  ) {}

  async initialize(): Promise<void> {
    return (this.initialized ??= this.loadAndStart())
  }

  private async loadAndStart(): Promise<void> {
    await mkdir(this.userDataDir, { recursive: true })
    try {
      const raw = (await readSmallJson(join(this.userDataDir, CONFIG_FILE))) as Record<string, unknown>
      if (raw && raw.version === 1) {
        this.config = {
          version: 1,
          enabled: typeof raw.enabled === 'boolean' ? raw.enabled : true,
          preferredPort:
            typeof raw.preferredPort === 'number' && Number.isSafeInteger(raw.preferredPort) && raw.preferredPort >= 1024 && raw.preferredPort <= 65535
              ? raw.preferredPort
              : DEFAULT_PREFERRED_PORT,
          token: typeof raw.token === 'string' && raw.token.length >= 32 ? raw.token : generateToken()
        }
      }
    } catch {
      await this.persistConfig()
    }

    if (this.config.enabled) {
      await this.startListening().catch(err => {
        this.lastError = err instanceof Error ? err.message : '启动本地 MCP 端口失败'
      })
    }
  }

  private async persistConfig(): Promise<void> {
    await atomicJson(this.userDataDir, CONFIG_FILE, this.config)
  }

  private async writeEndpointHandshake(): Promise<void> {
    const endpoint = {
      version: 1,
      running: Boolean(this.server && this.activePort > 0),
      host: '127.0.0.1',
      port: this.activePort,
      url: this.activePort > 0 ? `http://127.0.0.1:${this.activePort}/mcp` : '',
      token: this.config.token,
      pid: process.pid,
      updatedAt: new Date().toISOString()
    }
    await atomicJson(this.userDataDir, ENDPOINT_FILE, endpoint)
  }

  private async startListening(): Promise<void> {
    await this.stopListening()
    const tryListen = (port: number): Promise<number> =>
      new Promise((resolvePort, rejectPort) => {
        const srv = createServer((req, res) => {
          void this.handleHttpRequest(req, res)
        })
        srv.once('error', err => {
          srv.close()
          rejectPort(err)
        })
        srv.listen(port, '127.0.0.1', () => {
          const addr = srv.address()
          const boundPort = typeof addr === 'object' && addr ? addr.port : port
          this.server = srv
          resolvePort(boundPort)
        })
      })

    try {
      this.activePort = await tryListen(this.config.preferredPort)
    } catch {
      // Fallback to OS-assigned ephemeral loopback port if preferred port is occupied
      this.activePort = await tryListen(0)
    }
    this.lastError = null
    await this.writeEndpointHandshake()
  }

  private async stopListening(): Promise<void> {
    const srv = this.server
    this.server = null
    this.activePort = 0
    if (srv) {
      srv.closeAllConnections?.()
      await new Promise<void>(resolveClose => srv.close(() => resolveClose()))
    }
    await this.writeEndpointHandshake().catch(() => {})
  }

  async shutdown(): Promise<void> {
    await this.stopListening()
  }

  async status(): Promise<McpServerStatus> {
    await this.initialize()
    const endpointFilePath = join(this.userDataDir, ENDPOINT_FILE)
    const url = this.activePort > 0 ? `http://127.0.0.1:${this.activePort}/mcp` : `http://127.0.0.1:${this.config.preferredPort}/mcp`
    let resourceCount = 1
    try {
      const tree = await this.markdownTree.listTree()
      resourceCount = 2 + tree.length
    } catch {
      resourceCount = 1
    }

    const stdioJson = JSON.stringify(
      {
        mcpServers: {
          lanjian: {
            command: 'node',
            args: [this.stdioScriptPath, '--endpoint-file', endpointFilePath]
          }
        }
      },
      null,
      2
    )

    const httpJson = JSON.stringify(
      {
        mcpServers: {
          lanjian: {
            type: 'streamable-http',
            url,
            headers: {
              Authorization: `Bearer ${this.config.token}`
            }
          }
        }
      },
      null,
      2
    )

    return {
      enabled: this.config.enabled,
      running: Boolean(this.server && this.activePort > 0),
      host: '127.0.0.1',
      port: this.activePort || this.config.preferredPort,
      url,
      token: this.config.token,
      endpointFilePath,
      stdioScriptPath: this.stdioScriptPath,
      toolCount: this.toolBus.listDefinitions().length,
      resourceCount,
      lastError: this.lastError,
      clientConfigSnippets: {
        stdioJson,
        httpJson
      }
    }
  }

  async updateConfig(input: McpServerConfigInput): Promise<McpServerStatus> {
    await this.initialize()
    const portChanged = input.preferredPort !== undefined && input.preferredPort !== this.config.preferredPort
    this.config = {
      ...this.config,
      enabled: input.enabled,
      ...(input.preferredPort !== undefined ? { preferredPort: input.preferredPort } : {})
    }
    await this.persistConfig()
    if (!this.config.enabled) {
      await this.stopListening()
    } else if (!this.server || portChanged) {
      await this.startListening().catch(err => {
        this.lastError = err instanceof Error ? err.message : '启动 MCP 端口失败'
      })
    }
    return this.status()
  }

  async rotateToken(): Promise<McpServerStatus> {
    await this.initialize()
    this.config.token = generateToken()
    await this.persistConfig()
    await this.writeEndpointHandshake()
    return this.status()
  }

  private async handleHttpRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
    // Reject cross-origin browser CSRF attempts
    const origin = req.headers.origin
    if (origin) {
      res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify({ error: 'Cross-origin browser requests are not allowed on local MCP loopback.' }))
      return
    }

    const remoteAddr = req.socket.remoteAddress || ''
    if (remoteAddr && remoteAddr !== '127.0.0.1' && remoteAddr !== '::ffff:127.0.0.1' && remoteAddr !== '::1') {
      res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify({ error: 'Loopback access only.' }))
      return
    }

    const reqUrl = new URL(req.url || '/', 'http://127.0.0.1')
    if (req.method === 'GET' && reqUrl.pathname === '/mcp/health') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify({ ok: true, server: 'lanjian-workbench-mcp', protocolVersion: '2024-11-05' }))
      return
    }

    const authHeader = req.headers.authorization || ''
    const expectedAuth = `Bearer ${this.config.token}`
    if (!constantTimeEquals(authHeader, expectedAuth)) {
      res.writeHead(401, { 'Content-Type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify({ error: 'Unauthorized: valid Bearer token required.' }))
      return
    }

    if (reqUrl.pathname !== '/mcp') {
      res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify({ error: 'Not Found' }))
      return
    }

    if (req.method === 'GET') {
      // Streamable HTTP SSE listener compatibility
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive'
      })
      res.write(': lanjian-mcp-stream-ready\n\n')
      return
    }

    if (req.method !== 'POST') {
      res.writeHead(405, { 'Content-Type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify({ error: 'Method Not Allowed' }))
      return
    }

    let bodyText = ''
    try {
      bodyText = await this.readBody(req)
    } catch {
      res.writeHead(413, { 'Content-Type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Request body too large or unreadable' } }))
      return
    }

    let parsed: unknown
    try {
      parsed = JSON.parse(bodyText)
    } catch {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }))
      return
    }

    if (Array.isArray(parsed)) {
      const replies = (await Promise.all(parsed.map(msg => this.dispatchJsonRpc(msg)))).filter(Boolean)
      if (!replies.length) {
        res.writeHead(202).end()
        return
      }
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify(replies))
      return
    }

    const reply = await this.dispatchJsonRpc(parsed)
    if (!reply) {
      res.writeHead(202).end()
      return
    }
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' })
    res.end(JSON.stringify(reply))
  }

  private readBody(req: IncomingMessage): Promise<string> {
    return new Promise((resolveBody, rejectBody) => {
      const chunks: Buffer[] = []
      let total = 0
      req.on('data', (chunk: Buffer) => {
        total += chunk.byteLength
        if (total > MAX_BODY_BYTES) {
          rejectBody(new Error('Body too large'))
          req.destroy()
          return
        }
        chunks.push(chunk)
      })
      req.on('end', () => resolveBody(Buffer.concat(chunks).toString('utf8')))
      req.on('error', rejectBody)
    })
  }

  async dispatchJsonRpc(raw: unknown): Promise<Record<string, unknown> | null> {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request' } }
    }
    const msg = raw as JsonRpcRequest
    const hasId = Object.hasOwn(msg, 'id') && msg.id !== undefined
    const id = msg.id ?? null

    if (msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
      return { jsonrpc: '2.0', id, error: { code: -32600, message: 'Invalid JSON-RPC 2.0 envelope' } }
    }

    // Notifications produce no response frame
    if (!hasId || msg.method.startsWith('notifications/')) {
      return null
    }

    try {
      const params = msg.params && typeof msg.params === 'object' && !Array.isArray(msg.params) ? msg.params : {}

      if (msg.method === 'initialize') {
        const clientVersion = typeof params.protocolVersion === 'string' ? params.protocolVersion : '2024-11-05'
        const negotiated = ['2024-11-05', '2025-03-26', '2025-06-18'].includes(clientVersion)
          ? clientVersion
          : '2024-11-05'
        return {
          jsonrpc: '2.0',
          id,
          result: {
            protocolVersion: negotiated,
            capabilities: {
              tools: { listChanged: false },
              resources: { subscribe: false, listChanged: false }
            },
            serverInfo: {
              name: 'lanjian-workbench',
              version: this.appVersion()
            }
          }
        }
      }

      if (msg.method === 'ping') {
        return { jsonrpc: '2.0', id, result: {} }
      }

      if (msg.method === 'tools/list') {
        const tools = this.toolBus.listDefinitions().map(def => {
          const baseProps = (def.inputSchema.properties as Record<string, unknown> | undefined) ?? {}
          return {
            name: def.name,
            title: def.title,
            description: `[${def.safetyTier === 'gated' ? '二级安全门禁' : '直连执行'}] ${def.description}`,
            inputSchema: {
              ...def.inputSchema,
              properties: {
                ...baseProps,
                ...(def.safetyTier === 'gated'
                  ? {
                      _confirmToken: {
                        type: 'string',
                        description: '二级门禁确认令牌：首次调用返回 confirmation-required 后，传入返回的 confirmToken 以确认执行'
                      }
                    }
                  : {})
              }
            }
          }
        })
        return { jsonrpc: '2.0', id, result: { tools } }
      }

      if (msg.method === 'tools/call') {
        const name = typeof params.name === 'string' ? params.name : ''
        const toolArgs =
          params.arguments && typeof params.arguments === 'object' && !Array.isArray(params.arguments)
            ? (params.arguments as Record<string, unknown>)
            : {}
        try {
          const outcome = await this.toolBus.invoke({
            name,
            arguments: toolArgs,
            caller: 'mcp'
          })
          return {
            jsonrpc: '2.0',
            id,
            result: {
              isError: false,
              content: [
                {
                  type: 'text',
                  text: JSON.stringify(outcome, null, 2)
                }
              ],
              structuredContent: outcome
            }
          }
        } catch (toolError) {
          const errMsg = toolError instanceof AppError || toolError instanceof Error
            ? toolError.message
            : '工具执行失败'
          return {
            jsonrpc: '2.0',
            id,
            result: {
              isError: true,
              content: [{ type: 'text', text: errMsg }]
            }
          }
        }
      }

      if (msg.method === 'resources/list') {
        const resources: Array<{ uri: string; name: string; description: string; mimeType: string }> = [
          {
            uri: 'lanjian://library/books',
            name: '岚笺书架全部作品',
            description: '当前本地书架中的所有小说作品列表与字数统计',
            mimeType: 'application/json'
          }
        ]
        try {
          const status = await this.projects.status()
          if (status.initialized) {
            const bookTitle =
              typeof status.project === 'object' && status.project !== null && 'title' in status.project
                ? String((status.project as { title?: unknown }).title ?? '')
                : ''
            resources.push({
              uri: 'lanjian://book/profile',
              name: '设定/作品定义',
              description: `当前作品《${bookTitle}》的核心定义配置`,
              mimeType: 'application/json'
            })
            const tree = await this.markdownTree.listTree()
            for (const node of tree) {
              resources.push({
                uri: node.uri,
                name: node.relativePath,
                description: `${node.title}（${node.characterCount} 字，revision=${node.revision.slice(0, 12)}）`,
                mimeType: 'text/markdown'
              })
            }
          }
        } catch {
          // Keep library resource only when no book is open
        }
        return { jsonrpc: '2.0', id, result: { resources } }
      }

      if (msg.method === 'resources/read') {
        const uri = typeof params.uri === 'string' ? params.uri : ''
        if (uri === 'lanjian://library/books') {
          const shelf = await this.projects.list()
          return {
            jsonrpc: '2.0',
            id,
            result: {
              contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(shelf, null, 2) }]
            }
          }
        }
        if (uri === 'lanjian://book/profile') {
          const profile = await this.workspace.bookProfile()
          return {
            jsonrpc: '2.0',
            id,
            result: {
              contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(profile, null, 2) }]
            }
          }
        }
        if (uri.startsWith('lanjian://markdown/')) {
          const doc = await this.markdownTree.readDocument(uri)
          return {
            jsonrpc: '2.0',
            id,
            result: {
              contents: [{ uri: doc.uri, mimeType: 'text/markdown', text: doc.content }]
            }
          }
        }
        return { jsonrpc: '2.0', id, error: { code: -32602, message: `未知的 MCP Resource URI：${uri}` } }
      }

      return { jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${msg.method}` } }
    } catch (error) {
      return {
        jsonrpc: '2.0',
        id,
        error: {
          code: -32603,
          message: error instanceof Error ? error.message : 'Internal MCP execution error'
        }
      }
    }
  }
}
