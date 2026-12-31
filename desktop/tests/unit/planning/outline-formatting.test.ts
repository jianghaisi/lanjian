import assert from 'node:assert/strict'
import test from 'node:test'
import { formatOutlineParagraphs, formatOutlineWhitespace, hasOutlineStructure } from '../../../src/renderer/features/planning/services/outline-formatting'

test('outline formatting collapses redundant prose blanks without rewriting text or CRLF', () => {
  const original = '# 卷纲\r\n\r\n\r\n目标：寻回信件。\r\n\r\n\r\n\r\n结尾：进入旧城。'
  assert.equal(formatOutlineWhitespace(original), '# 卷纲\r\n\r\n目标：寻回信件。\r\n\r\n结尾：进入旧城。')
})
test('outline formatting preserves nested lists, code, tables, quotes and hard breaks byte-for-byte', () => {
  const original = [
    '# 章纲', '', '- 线索', '', '', '  - 嵌套', '', '', '    代码缩进',
    '', '', '> 引用', '', '', '| 时间 | 事件 |', '| --- | --- |',
    '', '', '~~~markdown', '', '', '', '# 这是代码', '~~~',
    '前一行  ', '硬换行保留', ''
  ].join('\r\n')
  assert.equal(formatOutlineWhitespace(original), original)
})
test('long fences cannot be closed by shorter markers or matching markers with text', () => {
  const original = '~~~~\n甲\n\n\n乙\n~~~\n丙\n\n\n丁\n~~~~ text\n戊\n\n\n己\n~~~~'
  assert.equal(formatOutlineWhitespace(original), original)
})
test('empty content and repeated formatting have no additional effect', () => {
  for (const original of ['', '\n\n', '普通文字', '甲\n\n\n乙']) {
    const formatted = formatOutlineWhitespace(original)
    assert.equal(formatOutlineWhitespace(formatted), formatted)
  }
})

test('prose outlines get manuscript first-line indent and blank lines between paragraphs', () => {
  const source = '第一段。\n第二段。\n\n\n第三段。'
  assert.equal(formatOutlineParagraphs(source), '　　第一段。\n\n　　第二段。\n\n　　第三段。')
  const once = formatOutlineParagraphs(source)
  assert.equal(formatOutlineParagraphs(once), once)
})

test('prose outline formatting honours the layout switches', () => {
  assert.equal(
    formatOutlineParagraphs('第一段。\n第二段。', { firstLineIndent: false, paragraphSpacing: false }),
    '第一段。\n第二段。'
  )
})

test('structured outlines only lose redundant blanks and keep headings, lists, quotes and fences', () => {
  const structured = '# 卷纲\n\n\n- 线索\n\n\n> 引用\n\n\n~~~\n代码\n~~~'
  assert.equal(formatOutlineParagraphs(structured), formatOutlineWhitespace(structured))
  assert.equal(hasOutlineStructure(structured), true)
  assert.equal(hasOutlineStructure('第一段。\n　　第二段。'), false)
})
