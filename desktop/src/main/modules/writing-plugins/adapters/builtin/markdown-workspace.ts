import { AppError } from '../../../../core/errors/app-error'
import { parseHarnessModeFromMessage } from '../../../../../contracts/assistant/agent-harness-protocol'
import type { AssistantConversationRequest } from '../../../../../contracts/assistant/assistant-conversation-contracts'
import { objectSchema, textSchema } from '../../domain/schema'
import type { CapabilityTool } from '../../domain/types'
import { builtinTool } from './fields'
import type { MarkdownWorkspacePort } from './domain-ports'

const markdownNodeItemSchema = objectSchema(
  {
    relativePath: textSchema(400, 1),
    kind: textSchema(80, 1),
    title: textSchema(400),
    revision: textSchema(200, 1),
    characterCount: { type: 'integer', minimum: 0 },
    isEmpty: { type: 'boolean' },
    volume: { type: 'integer', minimum: 1 },
    chapterId: { type: 'integer', minimum: 1 }
  },
  ['relativePath', 'kind', 'title', 'revision', 'characterCount', 'isEmpty']
)

export function markdownWorkspaceTools(
  markdownTree: MarkdownWorkspacePort,
  request: AssistantConversationRequest,
  notifyMutated?: (relativePath: string) => void
): CapabilityTool[] {
  const reads = new Map<string, string>()
  const mode = parseHarnessModeFromMessage(request.message)
  const hasBook = (host: { workItemId: string | null }) => Boolean(host.workItemId)

  return [
    builtinTool(
      'list_book_markdown',
      '列出当前作品完整的 .md 文档树（总纲.md、设定/*.md、素材/*.md、卷纲/*.md、章纲/*/*.md、正文/*/*.md），返回路径、字数与 revision 版本号。',
      'read',
      ['book.read'],
      objectSchema({ prefix: textSchema(200) }, []),
      objectSchema({
        files: { type: 'array', maxItems: 1200, items: markdownNodeItemSchema },
        total: { type: 'integer', minimum: 0 }
      }),
      async (args, host) => {
        const all = await host.hostCall(() => markdownTree.listTree())
        const rawPrefix = String(args.prefix ?? '').trim().replace(/\\/g, '/').replace(/^\/+/, '').toLowerCase()
        const filtered = rawPrefix ? all.filter(item => item.relativePath.toLowerCase().startsWith(rawPrefix)) : all
        const capped = filtered.slice(0, 1200)
        return {
          kind: 'completed',
          trace: rawPrefix ? `列出目录 ${rawPrefix}` : '列出全书 .md 目录',
          evidence: [],
          value: {
            files: capped.map(node => ({
              relativePath: node.relativePath,
              kind: node.kind,
              title: node.title,
              revision: node.revision,
              characterCount: node.characterCount,
              isEmpty: node.isEmpty,
              ...(node.volume !== undefined ? { volume: node.volume } : {}),
              ...(node.chapterId !== undefined ? { chapterId: node.chapterId } : {})
            })),
            total: filtered.length
          }
        }
      },
      hasBook
    ),

    builtinTool(
      'read_book_markdown',
      '按相对路径或文件名读取当前作品任意 .md 文档内容与 revision（例如 "总纲.md"、"设定/人物设定.md"、"设定/伏笔与关系.md"、"卷纲:1"、"章纲:1"、"正文:1"）。修改非空 .md 文档前必须先调用此工具读取。',
      'read',
      ['book.read'],
      objectSchema({ path: textSchema(400, 1) }),
      objectSchema(
        {
          relativePath: textSchema(400, 1),
          kind: textSchema(80, 1),
          title: textSchema(400),
          content: textSchema(300000),
          revision: textSchema(200, 1),
          characterCount: { type: 'integer', minimum: 0 },
          isEmpty: { type: 'boolean' }
        },
        ['relativePath', 'kind', 'title', 'content', 'revision', 'characterCount', 'isEmpty']
      ),
      async (args, host) => {
        const target = String(args.path).trim()
        const doc = await host.hostCall(() => markdownTree.readDocument(target))
        reads.set(doc.relativePath, doc.revision)
        return {
          kind: 'completed',
          trace: `读取 ${doc.relativePath}`,
          evidence: [{ kind: 'markdown-doc', id: doc.relativePath, revision: doc.revision }],
          value: {
            relativePath: doc.relativePath,
            kind: doc.kind,
            title: doc.title,
            content: doc.content.slice(0, 300000),
            revision: doc.revision,
            characterCount: doc.characterCount,
            isEmpty: doc.isEmpty
          }
        }
      },
      hasBook
    ),

    builtinTool(
      'search_book_markdown',
      '在当前作品全部 .md 文档（总纲、卷纲、章纲、正文、设定、伏笔与关系、素材）中全文检索关键词，返回匹配文件路径、行号与原文摘录。',
      'read',
      ['book.read'],
      objectSchema({ query: textSchema(200, 1), limit: { type: 'integer', minimum: 1, maximum: 60 } }, ['query']),
      objectSchema({
        hits: {
          type: 'array',
          maxItems: 60,
          items: objectSchema({
            relativePath: textSchema(400, 1),
            kind: textSchema(80, 1),
            revision: textSchema(200, 1),
            line: { type: 'integer', minimum: 1 },
            excerpt: textSchema(500)
          })
        },
        total: { type: 'integer', minimum: 0 }
      }),
      async (args, host) => {
        const query = String(args.query).trim()
        const limit = Number(args.limit ?? 20)
        const hits = await host.hostCall(() => markdownTree.search(query, limit))
        return {
          kind: 'completed',
          trace: `检索「${query.slice(0, 28)}」`,
          evidence: [],
          value: {
            hits: hits.slice(0, 60),
            total: hits.length
          }
        }
      },
      hasBook
    ),

    builtinTool(
      'write_book_markdown',
      '在作者明确要求起草或修改某个 .md 文档时，写入完整的 Markdown 内容（总纲.md、设定/世界观.md、设定/人物设定.md、设定/境界与力量.md、设定/金手指与系统模板.md、设定/伏笔与关系.md、素材/*.md、卷纲/*.md、章纲/*/*.md、正文/*/*.md）。若目标文档非空，必须先调用 read_book_markdown 并传入其 expectedRevision 防止覆盖并发修改。仅在 Agent 模式下可用。',
      'interaction',
      ['book.read', 'manuscript.candidate'],
      objectSchema(
        {
          path: textSchema(400, 1),
          content: textSchema(300000),
          expectedRevision: textSchema(200)
        },
        ['path', 'content']
      ),
      objectSchema({
        relativePath: textSchema(400, 1),
        kind: textSchema(80, 1),
        revision: textSchema(200, 1),
        characterCount: { type: 'integer', minimum: 0 }
      }),
      async (args, host) => {
        if (mode !== 'agent') {
          throw new AppError('FEATURE_UNAVAILABLE', '当前处于只读模式（Plan / Ask），不会直接改写 .md 文档。', {
            recoverable: true
          })
        }
        const target = String(args.path).trim()
        const nextContent = String(args.content ?? '')
        const current = await host.hostCall(() => markdownTree.readDocument(target))
        const suppliedRev = args.expectedRevision !== undefined ? String(args.expectedRevision).trim() : ''
        const recordedRev = reads.get(current.relativePath) || ''
        const effectiveExpectedRevision = suppliedRev || recordedRev

        if (!current.isEmpty && !effectiveExpectedRevision) {
          throw new AppError(
            'CONFLICT',
            `文档「${current.relativePath}」已有内容，请先调用 read_book_markdown 读取当前版本后再写入。`,
            { recoverable: true }
          )
        }

        const updated = await host.hostCall(() =>
          markdownTree.writeDocument(
            current.relativePath,
            nextContent,
            effectiveExpectedRevision || current.revision
          )
        )
        reads.set(updated.relativePath, updated.revision)
        notifyMutated?.(updated.relativePath)
        return {
          kind: 'completed',
          trace: `更新 ${updated.relativePath}`,
          evidence: [{ kind: 'markdown-doc', id: updated.relativePath, revision: updated.revision }],
          value: {
            relativePath: updated.relativePath,
            kind: updated.kind,
            revision: updated.revision,
            characterCount: updated.characterCount
          }
        }
      },
      host => hasBook(host) && mode === 'agent'
    )
  ]
}
