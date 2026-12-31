export type TimelineCandidate = {
  title: string
  time: string
  characters: string
  location: string
  event: string
  result: string
}

function cleanText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

export function timelineEventTitle(event: string, explicitTitle = ''): string {
  const title = cleanText(explicitTitle)
  if (title) return title.slice(0, 36)
  const normalized = cleanText(event).replace(/\s+/g, ' ')
  if (!normalized) return '未命名事件'
  const firstSentence = normalized.split(/[。！？!?；;\n]/, 1)[0]?.trim() || normalized
  return firstSentence.length > 28 ? `${firstSentence.slice(0, 28)}…` : firstSentence
}

function extractJsonArray(raw: string): unknown[] {
  const unfenced = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '')
  const start = unfenced.indexOf('[')
  const end = unfenced.lastIndexOf(']')
  if (start < 0 || end <= start) throw new Error('模型没有返回可识别的事件数组，请重试或调整提示词')
  const parsed: unknown = JSON.parse(unfenced.slice(start, end + 1))
  if (!Array.isArray(parsed)) throw new Error('模型返回的事件格式不正确')
  return parsed
}

export function parseTimelineCandidates(raw: string): TimelineCandidate[] {
  const seen = new Set<string>()
  const candidates: TimelineCandidate[] = []
  for (const item of extractJsonArray(raw).slice(0, 30)) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue
    const value = item as Record<string, unknown>
    const time = cleanText(value.time)
    const characters = Array.isArray(value.characters)
      ? value.characters.map(cleanText).filter(Boolean).join('、')
      : cleanText(value.characters)
    const location = cleanText(value.location)
    const event = cleanText(value.event)
    if (!time || !characters || !location || !event) continue
    const key = `${time}\n${characters}\n${location}\n${event}`.toLocaleLowerCase('zh-CN')
    if (seen.has(key)) continue
    seen.add(key)
    candidates.push({
      title: timelineEventTitle(event, cleanText(value.title)),
      time,
      characters,
      location,
      event,
      result: cleanText(value.result)
    })
  }
  if (!candidates.length) throw new Error('模型没有生成完整的时间、人物、地点和事件，请重试')
  return candidates
}

export type ChapterOutlineSource = { chapterId: number; position: number; title: string; content: string }

/**
 * 计划纪事只读“当前已有、非空”的详细章纲：章纲可能只写了几章，
 * 起草范围就跟着这几章走，不要求整卷或全书写完。
 */
export function existingOutlineScope(documents: ChapterOutlineSource[], limit = 40): ChapterOutlineSource[] {
  return documents
    .filter(item => item.content.trim())
    .sort((left, right) => left.position - right.position || left.chapterId - right.chapterId)
    .slice(0, limit)
}

/** 明确标注“计划”的提示词：章纲是准备发生的事，不是已经发生的事实。 */
export function planChronicleInstruction(scope: ChapterOutlineSource[]): string {
  const outline = scope
    .map(item => `第 ${item.position} 章${item.title ? `（${item.title}）` : ''}\n${item.content.trim()}`)
    .join('\n\n')
  return [
    '根据下列详细章纲起草“计划纪事”，供作者直接修改。',
    '这些内容只表示正文准备发生什么，不是已经发生的事实；不要写成已经完成的口气，也不要补写章纲之外的剧情。',
    '只覆盖给出的章节，没有章纲的章节不要生成。',
    `本次章纲：\n${outline}`,
    '只返回 JSON 数组，每项包含 title（事件标题）、time（时间或阶段）、characters（人物名数组或顿号连接）、location（地点）、event（计划发生什么）、result（预期影响，暂无可留空）。不输出 Markdown 或解释。'
  ].join('\n\n')
}

/** 模型输出转成可编辑草稿；草稿只存在于界面，不写入正式事件。 */
export function parsePlanChronicleDrafts(raw: string): TimelineCandidate[] {
  return parseTimelineCandidates(raw)
}
