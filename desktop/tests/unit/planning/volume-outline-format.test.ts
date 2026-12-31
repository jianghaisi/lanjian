import assert from 'node:assert/strict'
import test from 'node:test'
import { parseVolumeOutline, renderVolumeOutline } from '../../../src/main/modules/planning/application/volume-generation-job-service'

test('卷纲正文固定为“简要说明 + 卷纲正文”，卷纲正文可为空', () => {
  const empty = renderVolumeOutline({ summary: '本卷写两人的对峙与和解', storyContent: undefined })
  assert.ok(empty.includes('简要说明：本卷写两人的对峙与和解'))
  assert.ok(empty.includes('卷纲正文：'))
  assert.equal(parseVolumeOutline(empty)?.outline, '')
})

test('有卷纲正文时保留原文，且能解析回两段', () => {
  const filled = renderVolumeOutline({ summary: '对峙', storyContent: '第一段\n第二段' })
  const parsed = parseVolumeOutline(filled)
  assert.equal(parsed?.summary, '对峙')
  assert.equal(parsed?.outline, '第一段\n第二段')
})

test('缺少简要说明的卷纲视为格式不合规', () => {
  assert.equal(parseVolumeOutline('随便写点卷纲内容'), null)
  assert.equal(parseVolumeOutline(renderVolumeOutline({ summary: '有说明', storyContent: '' }))?.summary, '有说明')
})

test('简要说明中带换行也能正确分离卷纲正文', () => {
  const text = '简要说明：第一行\n第二行\n\n卷纲正文：\n正文内容'
  const parsed = parseVolumeOutline(text)
  assert.equal(parsed?.summary, '第一行\n第二行')
  assert.equal(parsed?.outline, '正文内容')
})
