import type { WorkspaceChapterPanelSnapshotView } from '../../../../contracts/index'
/**
 * 档案馆总览（全书资料）的投影层。
 *
 * 数据全部来自主进程的综合快照：调用 `chapterPanelSnapshot()` 时不传截至章节，
 * 得到的就是全书资料。按章截断仍保留在主进程的 `chapterPanelSnapshot(throughPosition)` 里，
 * 只用于生成正文时防止提前写入未来信息；作者看的档案馆不再有「截至第 N 章」视图。
 *
 * 这里只做展示整形与来源章节标注：每一行都带自己的章节定位，缺定位的统一标
 * 「暂无章节定位」。字段可见性沿用后端标注：public 可进生成提示；author 只在界面显示。
 */

export type ChapterPanelVisibility = 'public' | 'author'

export type ChapterPanelField = {
  label: string
  value: string
  visibility: ChapterPanelVisibility
}

export type ChapterPanelRelationRow = {
  subjectName: string
  predicate: string
  objectName: string
  /** 关系备注是作者专用信息，不进入生成提示。 */
  notes: string
}

export type ChapterPanelCharacterRow = {
  characterId: string
  name: string
  nameStatus: 'unnamed' | 'named'
  visibleName: string
  /** 该人物最后一条已记录状态的章节序；null 表示还没有状态记录。 */
  chapterPosition: number | null
  /** 记录来源章节 ID，用于「查看记录所在章节」；不是展示用的章节序号。 */
  chapterId: number | null
  /** 「记录于第 N 章」；没有定位时是「暂无章节定位」。 */
  sourceLabel: string
  present: boolean
  fields: ChapterPanelField[]
  abilities: ChapterPanelField[]
  possessions: ChapterPanelField[]
  relations: ChapterPanelRelationRow[]
}

export type ChapterPanelEntityRow = {
  entityId: string
  name: string
  nameStatus: 'unnamed' | 'named'
  kind: string
  firstPosition: number | null
  lastChangePosition: number | null
  /** 「首次出现：第 N 章」；没有定位时是「暂无章节定位」。 */
  firstLabel: string
  /** 「最近变化：第 N 章」；没有定位时是 null。 */
  lastChangeLabel: string | null
  description: string
  authorNotes: string
}

export type ChapterPanelItemChangeRow = {
  chapterPosition: number | null
  /** 「第 N 章」；期初手工余额是「开书期初」。 */
  chapterLabel: string
  delta: number
  balance: number
  note: string
  source: 'chapter_outline' | 'manual'
}

export type ChapterPanelItemRow = {
  entityId: string
  name: string
  kind: string
  unit: string
  firstPosition: number | null
  /** 「首次出现：第 N 章」；没有定位时是「暂无章节定位」。 */
  firstLabel: string
  balance: number
  balanceLabel: string
  plannedDelta: number
  changes: ChapterPanelItemChangeRow[]
}

export type ChapterPanelView = {
  characters: ChapterPanelCharacterRow[]
  locations: ChapterPanelEntityRow[]
  items: ChapterPanelItemRow[]
  organizations: ChapterPanelEntityRow[]
  relations: ChapterPanelRelationRow[]
  /** 还没有能定位的出现章节的已确认对象数。 */
  undatedCount: number
  emptyNote: string | null
}

export type ChapterPanelInput = {
  snapshot: WorkspaceChapterPanelSnapshotView | null
  loading?: boolean
  error?: string
}

const EMPTY_UNNAMED = '未命名对象'
/** 没有章节定位时的统一文案。 */
export const CHAPTER_PANEL_UNDATED = '暂无章节定位'

/** 只有正整数章节序才算定位；其余（null、0、NaN）一律当作没有定位。 */
function usablePosition(position: number | null): number | null {
  return typeof position === 'number' && Number.isInteger(position) && position > 0 ? position : null
}

export function chapterPanelSourceLabel(position: number | null): string {
  const usable = usablePosition(position)
  return usable === null ? CHAPTER_PANEL_UNDATED : `记录于第 ${usable} 章`
}

export function chapterPanelFirstLabel(position: number | null): string {
  const usable = usablePosition(position)
  return usable === null ? CHAPTER_PANEL_UNDATED : `首次出现：第 ${usable} 章`
}

export function chapterPanelLastChangeLabel(position: number | null): string | null {
  const usable = usablePosition(position)
  return usable === null ? null : `最近变化：第 ${usable} 章`
}

export function chapterPanelChangeLabel(position: number | null): string {
  const usable = usablePosition(position)
  return usable === null ? '开书期初' : `第 ${usable} 章`
}

function displayName(name: string, nameStatus: 'unnamed' | 'named'): string {
  const trimmed = name.trim()
  if (trimmed) return trimmed
  return nameStatus === 'unnamed' ? '待命名' : EMPTY_UNNAMED
}

function balanceLabel(row: { balance: number; unit: string; stackable: boolean }): string {
  const unit = row.unit.trim()
  return unit ? `${row.balance} ${unit}` : String(row.balance)
}

function characterRows(snapshot: WorkspaceChapterPanelSnapshotView): ChapterPanelCharacterRow[] {
  return snapshot.characters.map((row) => ({
    characterId: row.characterId,
    name: row.name.trim(),
    nameStatus: row.nameStatus,
    visibleName: displayName(row.name, row.nameStatus),
    chapterPosition: usablePosition(row.chapterPosition),
    chapterId: row.chapterId,
    sourceLabel: chapterPanelSourceLabel(row.chapterPosition),
    present: row.present,
    fields: row.fields.map((field) => ({ ...field })),
    abilities: row.abilities.map((field) => ({ ...field })),
    possessions: row.possessions.map((field) => ({ ...field })),
    relations: row.relations.map((relation) => ({
      subjectName: relation.subjectName,
      predicate: relation.predicate,
      objectName: relation.objectName,
      notes: relation.notes
    }))
  }))
}

function entityRows(rows: WorkspaceChapterPanelSnapshotView['locations']): ChapterPanelEntityRow[] {
  return rows.map((row) => ({
    entityId: row.entityId,
    name: row.name.trim(),
    nameStatus: row.nameStatus,
    kind: row.kind,
    firstPosition: usablePosition(row.firstPosition),
    lastChangePosition: usablePosition(row.lastChangePosition),
    firstLabel: chapterPanelFirstLabel(row.firstPosition),
    lastChangeLabel: chapterPanelLastChangeLabel(row.lastChangePosition),
    description: row.description,
    authorNotes: row.authorNotes
  }))
}

function itemRows(rows: WorkspaceChapterPanelSnapshotView['items']): ChapterPanelItemRow[] {
  return rows.map((row) => ({
    entityId: row.entityId,
    name: row.name.trim() || EMPTY_UNNAMED,
    kind: row.kind,
    unit: row.unit,
    firstPosition: usablePosition(row.firstPosition),
    firstLabel: chapterPanelFirstLabel(row.firstPosition),
    balance: row.balance,
    balanceLabel: balanceLabel(row),
    plannedDelta: row.plannedDelta,
    changes: row.changes.map((change) => ({
      chapterPosition: usablePosition(change.chapterPosition),
      chapterLabel: chapterPanelChangeLabel(change.chapterPosition),
      delta: change.delta,
      balance: change.balance,
      note: change.note,
      source: change.source
    }))
  }))
}

function emptyView(): Pick<ChapterPanelView,
  'characters' | 'locations' | 'items' | 'organizations' | 'relations' | 'undatedCount'> {
  return { characters: [], locations: [], items: [], organizations: [], relations: [], undatedCount: 0 }
}

export function buildChapterPanel(input: ChapterPanelInput): ChapterPanelView {
  const { snapshot } = input
  const loading = input.loading ?? false
  const error = input.error ?? ''
  const usable = !loading && !error && snapshot !== null
  const body = usable
    ? {
        characters: characterRows(snapshot),
        locations: entityRows(snapshot.locations),
        items: itemRows(snapshot.items),
        organizations: entityRows(snapshot.organizations),
        relations: snapshot.relations.map((relation) => ({
          subjectName: relation.subjectName,
          predicate: relation.predicate,
          objectName: relation.objectName,
          notes: relation.notes
        })),
        undatedCount: snapshot.undatedCount
      }
    : emptyView()
  const total = body.characters.length + body.locations.length + body.items.length
    + body.organizations.length
  const emptyNote = error
    ? null
    : loading
      ? null
      : snapshot === null
        ? '还没有读到档案数据，请稍后重试。'
        : total === 0
          ? '这本书还没有已确认的地点、物品、组织或人物状态记录。'
          : null
  return { ...body, emptyNote }
}
