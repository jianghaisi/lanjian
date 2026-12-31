import type { AssistantConversationPorts } from '../../../assistant/application/assistant-conversation-service'
import { parseHarnessModeFromMessage } from '../../../../../contracts/assistant/agent-harness-protocol'
import type { AssistantConversationRequest } from '../../../../../contracts/assistant/assistant-conversation-contracts'
import { WritingPluginRegistry } from '../../application/registry'
import { fieldTools } from './fields'
import { bookContextTools } from './book-context'
import { planningTools } from './planning'
import { manuscriptTools, type ManuscriptReads } from './manuscript'
import { reviewTools } from './review'
import type { WritingDomainPorts } from './domain-ports'
import { authorInteractionTools } from './author-interaction'
import { markdownWorkspaceTools } from './markdown-workspace'

const READONLY_BLOCKED_TOOL_IDS = new Set([
  'edit_field',
  'generate_planning',
  'expand_outline',
  'generate_manuscript',
  'manuscript_assistant',
  'write_book_markdown'
])

export function createBuiltinRegistry(ports: AssistantConversationPorts, input: AssistantConversationRequest, domains?: WritingDomainPorts): WritingPluginRegistry {
  const registry = new WritingPluginRegistry()
  const mode = parseHarnessModeFromMessage(input.message)
  const allowTool = (id: string) => mode === 'agent' || !READONLY_BLOCKED_TOOL_IDS.has(id)

  for (const tool of fieldTools(ports, input)) {
    if (allowTool(tool.id)) registry.register(tool, 'builtin')
  }
  for (const tool of authorInteractionTools()) {
    if (allowTool(tool.id)) registry.register(tool, 'builtin')
  }
  if (domains) {
    const reads: ManuscriptReads = new Map()
    const domainToolList = [
      ...bookContextTools(domains),
      ...planningTools(domains, input),
      ...manuscriptTools(domains, input, reads),
      ...reviewTools(domains, input, reads),
      ...(domains.markdownTree ? markdownWorkspaceTools(domains.markdownTree, input, domains.notifyMarkdownMutated) : [])
    ]
    for (const tool of domainToolList) {
      if (allowTool(tool.id)) registry.register(tool, 'builtin')
    }
  }
  return registry
}
