import definition from '../../../assets/floating-studio/home-v2/definition.png'
import materials from '../../../assets/floating-studio/home-v2/materials.png'
import foundation from '../../../assets/floating-studio/home-v2/foundation.png'
import chronicle from '../../../assets/floating-studio/home-v2/chronicle.png'
import planning from '../../../assets/floating-studio/home-v2/planning.png'
import manuscript from '../../../assets/floating-studio/home-v2/manuscript.png'

export type StudioHomeArtwork = { src: string; caption: string }
// Presentation only: canonical module labels/IDs/navigation remain in workspace-navigation.
export const studioHomeArtwork: Readonly<Record<string, StudioHomeArtwork>> = {
  definition: { src: definition, caption: '确定作品方向' },
  materials: { src: materials, caption: '收集灵感与资料' },
  foundation: { src: foundation, caption: '建立人物与世界' },
  chronicle: { src: chronicle, caption: '串联事件与线索' },
  planning: { src: planning, caption: '从总纲安排到章节' },
  manuscript: { src: manuscript, caption: '撰写与审校正文' },
}
