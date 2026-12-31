import assert from 'node:assert/strict'
import test from 'node:test'
import { manuscriptSaveFailureMessage } from '../../../src/renderer/features/manuscript/services/manuscript-save-feedback'

test('transport failures show a stable author message without channels, paths or stack', () => {
  for (const value of [null, 'failed', new Error("Error invoking remote method 'chapters:update': EACCES C:\\private\\novel.md"), { code: 'INTERNAL_ERROR', message: 'SQLITE_IOERR secret trace' }, { code: '__proto__' }]) {
    const message = manuscriptSaveFailureMessage(value)
    assert.match(message, /重试保存/)
    assert.match(message, /草稿仍在当前窗口/)
    assert.doesNotMatch(message, /IPC|chapters:|private|trace|Error|SQLITE/)
  }
})

test('business validation stays actionable and storage failures do not promise a disk backup', () => {
  assert.match(manuscriptSaveFailureMessage({ code: 'VALIDATION_ERROR', message: '章节标题不能超过120字。' }), /不能超过120字/)
  assert.match(manuscriptSaveFailureMessage({ code: 'STORAGE_ERROR', message: 'internal IO' }), /检查目录/)
  assert.doesNotMatch(manuscriptSaveFailureMessage({ code: 'STORAGE_ERROR' }), /已备份|已保存|数据库/)
})

test('a manuscript conflict asks for review or backup rather than repeated writes', () => {
  assert.match(manuscriptSaveFailureMessage({ code: 'CONFLICT', details: { area: 'manuscript', reason: 'changed' } }), /比较版本/)
  assert.match(manuscriptSaveFailureMessage({ code: 'CONFLICT', details: { area: 'manuscript', reason: 'missing' } }), /先备份草稿/)
})

