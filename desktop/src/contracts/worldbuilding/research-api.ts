import type {
  ResearchResult,
  ResearchSettings,
  SourceCard,
  SourceCardCreateInput,
  SourceCardUpdateInput
} from './types'
import type { CanonicalEvent, EventCandidateCreateInput, EventCandidateUpdateInput } from '../timeline/types'

export type DesktopResearchApi = {
  getSettings: () => Promise<ResearchSettings>
  updateSettings: (input: {
    baseUrl?: string
    model?: string
    apiKey?: string
    clearApiKey?: boolean
  }) => Promise<ResearchSettings>
  /** 读取联网接口的模型列表；草稿地址/密钥优先，未提供时使用已保存的联网凭据。 */
  listModels: (draft?: { baseUrl?: string; apiKey?: string }) => Promise<{ models: string[] }>
  search: (query: string, operationId?: string) => Promise<ResearchResult>
  /** 仅运行期间存在的只读快照；完成或取消后为 null。 */
  searchPreview: (operationId: string) => Promise<{ operationId: string; transport: 'stream' | 'staged'; phase: 'preparing' | 'searching' | 'generating' | 'parsing'; message: string; content: string } | null>
  cancelSearch: (operationId: string) => Promise<boolean>
  listSources: () => Promise<{ sources: SourceCard[] }>
  createSource: (input: SourceCardCreateInput) => Promise<SourceCard>
  updateSource: (id: string, input: SourceCardUpdateInput) => Promise<SourceCard>
  deleteSource: (id: string) => Promise<{ deleted: true }>
  listEvents: () => Promise<{ events: CanonicalEvent[] }>
  createEventCandidate: (input: EventCandidateCreateInput) => Promise<CanonicalEvent>
  /** 就地修改尚未确认的候选事件；来源证据不变。 */
  updateEventCandidate: (id: string, input: EventCandidateUpdateInput) => Promise<CanonicalEvent>
  approveEvent: (id: string) => Promise<CanonicalEvent>
}
