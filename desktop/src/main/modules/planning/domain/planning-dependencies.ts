import { createHash } from 'node:crypto'
import { AppError } from '../../../core/errors/app-error'
/** Content revisions are scoped to this book; these are not SQLite outline-version IDs. */
export type PlanningSources = {
  total: string
  volume: number | null
  volumeHash: string | null
  events: Array<{ id: string; revision: string }>
}

export function planningHash(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex')
}

export function changedPlanningSources(saved: PlanningSources, current: PlanningSources): string[] {
  const reasons: string[] = []
  if (saved.total !== current.total) reasons.push('总纲内容已变化')
  if (saved.volume !== current.volume || saved.volumeHash !== current.volumeHash) reasons.push('所属卷或卷纲已变化')
  return reasons
}

export function assertPlanningSources(value: unknown): asserts value is PlanningSources {
  const v = value as PlanningSources
  if (!v || typeof v !== 'object' || Array.isArray(v)
    || !digest(v.total) || !(v.volume === null || positive(v.volume, 1000))
    || !(v.volume === null ? v.volumeHash === null : digest(v.volumeHash))
    || !Array.isArray(v.events) || v.events.length > 50_000
    || v.events.some(e => !e || typeof e.id !== 'string' || !e.id.length || e.id.length > 200
      || typeof e.revision !== 'string' || !e.revision.length || e.revision.length > 200)
    || new Set(v.events.map(e => e.id)).size !== v.events.length
    || v.events.some((e, i) => i > 0 && v.events[i - 1].id.localeCompare(e.id) >= 0)) invalid()
}

function positive(value: unknown, max: number): boolean { return Number.isSafeInteger(value) && Number(value) > 0 && Number(value) <= max }
function digest(value: unknown): boolean { return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value) }
function invalid(): never { throw new AppError('INVALID_PROJECT_STATE', '谋篇依赖状态损坏，已停止写入并保留现有内容。', { recoverable: true }) }
