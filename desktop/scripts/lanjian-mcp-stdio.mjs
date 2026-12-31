#!/usr/bin/env node
/**
 * Lanjian Workbench Standard MCP stdio Bridge
 *
 * Bridges standard Model Context Protocol (MCP) JSON-RPC 2.0 over stdin/stdout
 * to the running Lanjian desktop workbench's authenticated loopback endpoint
 * (`127.0.0.1:<port>/mcp`).
 *
 * Discovery order:
 *   1. CLI flags `--url <http://127.0.0.1:port/mcp>` & `--token <bearer>`
 *   2. CLI flag `--endpoint-file <path/to/mcp-endpoint.json>`
 *   3. Environment variables `LANJIAN_MCP_URL` & `LANJIAN_MCP_TOKEN` or `LANJIAN_MCP_ENDPOINT_FILE`
 *   4. Default Electron userData locations (`%APPDATA%/小说写作助手/mcp-endpoint.json` or `frontend/mcp-endpoint.json`)
 */
import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

function parseCliArgs(argv) {
  const result = { endpointFile: '', url: '', token: '' }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--endpoint-file' && argv[i + 1]) result.endpointFile = argv[++i]
    else if (arg === '--url' && argv[i + 1]) result.url = argv[++i]
    else if (arg === '--token' && argv[i + 1]) result.token = argv[++i]
  }
  return result
}

const cli = parseCliArgs(process.argv.slice(2))

function defaultEndpointCandidates() {
  const candidates = []
  if (cli.endpointFile) candidates.push(cli.endpointFile)
  if (process.env.LANJIAN_MCP_ENDPOINT_FILE) candidates.push(process.env.LANJIAN_MCP_ENDPOINT_FILE)
  const appData = process.env.APPDATA || join(homedir(), 'AppData', 'Roaming')
  candidates.push(
    join(appData, '小说写作助手', 'mcp-endpoint.json'),
    join(appData, 'frontend', 'mcp-endpoint.json'),
    join(appData, 'Electron', 'mcp-endpoint.json')
  )
  return candidates
}

async function resolveEndpoint() {
  const directUrl = cli.url || process.env.LANJIAN_MCP_URL || ''
  const directToken = cli.token || process.env.LANJIAN_MCP_TOKEN || ''
  if (directUrl && directToken) {
    return { url: directUrl, token: directToken }
  }

  for (const filePath of defaultEndpointCandidates()) {
    try {
      const raw = JSON.parse(await readFile(filePath, 'utf8'))
      if (raw && raw.running && typeof raw.url === 'string' && raw.url && typeof raw.token === 'string' && raw.token) {
        return { url: raw.url, token: raw.token }
      }
    } catch {
      // Try next candidate
    }
  }
  throw new Error('未能发现运行中的岚笺工作台 MCP 端点，请先启动岚笺桌面端并在「设置 → 语音与 MCP」确认服务已开启。')
}

function writeStdoutJson(payload) {
  process.stdout.write(JSON.stringify(payload) + '\n')
}

async function forwardMessage(jsonText) {
  let msg
  try {
    msg = JSON.parse(jsonText)
  } catch {
    writeStdoutJson({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Invalid JSON on stdin' } })
    return
  }

  const isNotification = !Array.isArray(msg) && (!Object.hasOwn(msg, 'id') || msg.id === undefined)
  try {
    const { url, token } = await resolveEndpoint()
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify(msg)
    })

    if (response.status === 202 || isNotification) {
      return
    }
    const text = await response.text()
    if (!text.trim()) return
    const reply = JSON.parse(text)
    writeStdoutJson(reply)
  } catch (error) {
    if (isNotification) return
    const id = msg && typeof msg === 'object' && !Array.isArray(msg) ? (msg.id ?? null) : null
    writeStdoutJson({
      jsonrpc: '2.0',
      id,
      error: {
        code: -32000,
        message: error instanceof Error ? error.message : '无法连接岚笺本地 MCP 服务'
      }
    })
  }
}

let buffer = ''
let chain = Promise.resolve()

process.stdin.setEncoding('utf8')
process.stdin.on('data', chunk => {
  buffer += chunk
  for (;;) {
    // Support optional Content-Length header framing as well as standard MCP newline framing
    if (buffer.startsWith('Content-Length:')) {
      const headerEnd = buffer.indexOf('\r\n\r\n')
      if (headerEnd < 0) break
      const match = /Content-Length:\s*(\d+)/i.exec(buffer.slice(0, headerEnd))
      const byteLen = match ? Number(match[1]) : 0
      const bodyStart = headerEnd + 4
      const remainingBuf = Buffer.from(buffer.slice(bodyStart), 'utf8')
      if (remainingBuf.byteLength < byteLen) break
      const bodyStr = remainingBuf.subarray(0, byteLen).toString('utf8')
      buffer = remainingBuf.subarray(byteLen).toString('utf8')
      if (bodyStr.trim()) {
        chain = chain.then(() => forwardMessage(bodyStr.trim()))
      }
      continue
    }

    const nlIndex = buffer.indexOf('\n')
    if (nlIndex < 0) break
    const line = buffer.slice(0, nlIndex).trim()
    buffer = buffer.slice(nlIndex + 1)
    if (!line) continue
    chain = chain.then(() => forwardMessage(line))
  }
})
