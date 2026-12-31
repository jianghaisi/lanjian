import assert from 'node:assert/strict'
import test from 'node:test'
import { wantsAttachedImageAsBackdrop } from '../../../src/renderer/features/assistant/services/assistant-image-intent'

// 附件图 + 一句话 → 直接设背景，不走模型。误判会打断用户，所以正例只认明确句式。

const ACCEPTED = [
  '把这张图片作为背景',
  '把这张图设为背景',
  '用这张图做背景',
  '这张图当背景吧',
  '把背景换成这张图',
  '把截图替换成背景图里的这张',
  '设为背景',
  '用作背景',
  '把这张图片作为全站背景，谢谢',
  '  把这张图   设为背景  ',
]

const REJECTED = [
  '写一段开头',
  '帮我把这段文字写得更紧凑',
  '这张图片背景太亮',
  '这张图片做背景会不会太亮',
  '这张图片的背景改成冷色调',
  '不要用这张图做背景',
  '别把背景换成这张图',
  '恢复原来的背景',
  '把背景换回去',
  '背景怎么换',
  '这张图好看吗',
  '',
  '   ',
  'x'.repeat(300),
]

test('明确的「把这张图设为背景」被判为本地执行', () => {
  for (const text of ACCEPTED) {
    assert.equal(wantsAttachedImageAsBackdrop(text), true, `应当接受：${text}`)
  }
})

test('提问、否定、无关指令都不触发本地换背景', () => {
  for (const text of REJECTED) {
    assert.equal(wantsAttachedImageAsBackdrop(text), false, `应当拒绝：${text}`)
  }
})
