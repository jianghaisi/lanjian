import { formatManuscriptParagraphs, type ManuscriptFormattingOptions } from '../../manuscript/services/manuscript-formatting'

/** Keep structural Markdown bytes intact; only collapse redundant empty lines
 * between unindented text outside fenced code. Whitespace-bearing lines may be
 * code/list indentation and are deliberately left alone. */
export function formatOutlineWhitespace(source: string): string {
  const parts = source.split(/(\r\n|\n|\r)/)
  const rows = Array.from({ length: Math.ceil(parts.length / 2) }, (_, i) => ({
    text: parts[i * 2] ?? '', ending: parts[i * 2 + 1] ?? ''
  }))
  let fence: { character: string; length: number } | null = null
  let result = ''
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]!
    const marker = /^ {0,3}([\x60~]{3,})(.*)$/.exec(row.text)
    if (marker && [...marker[1]!].every(c => c === marker[1]![0])) {
      const run = marker[1]!
      if (!fence) fence = { character: run[0]!, length: run.length }
      else if (run[0] === fence.character && run.length >= fence.length && !marker[2]!.trim()) fence = null
      result += row.text + row.ending
      continue
    }
    if (!fence && row.text === '' && row.ending) {
      let end = i
      while (end + 1 < rows.length && rows[end + 1]!.text === '' && rows[end + 1]!.ending) end++
      const before = rows[i - 1]?.text
      const after = rows[end + 1]?.text
      const structural = /^(?:\s|[-+*>|]|\d+[.)]\s|[\x60~]{3})/
      if (end > i && before && after && !structural.test(before) && !structural.test(after)) {
        result += row.ending
        i = end
        continue
      }
    }
    result += row.text + row.ending
  }
  return result
}

/** Lines a prose pass would rewrite: Markdown headings, lists, quotes, tables,
 * fences and space/tab-indented code. A leading full-width indent is ordinary
 * prose indentation and deliberately not treated as structure. */
const STRUCTURAL_OUTLINE_LINE = /^(?:[ \t]|#{1,6}\s|[-+*>](?:\s|$)|\d+[.)]\s|[\x60~]{3,}|\|)/

export function hasOutlineStructure(source: string): boolean {
  return source.split(/\r\n|\n|\r/).some(line => STRUCTURAL_OUTLINE_LINE.test(line))
}

/** Format a plain narrative outline as prose paragraphs (first-line indent and
 * blank lines between paragraphs) while structured outlines only get their
 * redundant blank lines collapsed. */
export function formatOutlineParagraphs(source: string, options: ManuscriptFormattingOptions = {}): string {
  return hasOutlineStructure(source) ? formatOutlineWhitespace(source) : formatManuscriptParagraphs(source, options)
}
