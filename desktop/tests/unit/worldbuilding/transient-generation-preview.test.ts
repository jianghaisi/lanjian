import assert from 'node:assert/strict'
import test from 'node:test'
import { TransientGenerationPreviewStore } from '../../../src/main/modules/assistant/application/transient-generation-preview'
import { workspaceConfigIpcValueDecoders } from '../../../src/contracts/library/ipc-workspace-config-result-contracts'

const operationId = 'd5b9e014-bacc-4198-991a-650dd02c60be'

test('临时预览隔离书稿、只含只读输出，取消及新进程不恢复', () => {
  const previews = new TransientGenerationPreviewStore()
  previews.begin({ operationId, workItemId: 'book-1', kind: 'structured', transport: 'staged', streamUnavailable: true, phase: 'preparing', message: '正在准备' })
  assert.equal(previews.read(operationId, 'book-2'), null)
  previews.update(operationId, { transport: 'stream', streamUnavailable: false, phase: 'generating', message: '正在生成' })
  previews.append(operationId, '{"worldView":"世界')
  const snapshot = previews.read(operationId, 'book-1')!
  assert.equal(snapshot.content, '{"worldView":"世界')
  assert.equal(snapshot.transport, 'stream')
  assert.equal(Object.keys(snapshot).includes('apiKey'), false)
  const decoded = workspaceConfigIpcValueDecoders['workspace:get-foundation-generation-preview'](snapshot, 'result')
  assert.deepEqual(decoded, snapshot)
  snapshot.content = '来自渲染器的写入'
  assert.equal(previews.read(operationId, 'book-1')?.content, '{"worldView":"世界')
  previews.reset(operationId)
  assert.equal(previews.read(operationId, 'book-1')?.content, '')
  previews.discard(operationId)
  assert.equal(previews.read(operationId, 'book-1'), null)
  assert.equal(new TransientGenerationPreviewStore().read(operationId, 'book-1'), null)
})

test('预览长度受限，未完成结构化输出不通过结果契约', () => {
  const previews = new TransientGenerationPreviewStore()
  previews.begin({ operationId, workItemId: 'book-1', kind: 'named-items', transport: 'stream', streamUnavailable: false, phase: 'generating', message: '正在生成' })
  previews.append(operationId, '字'.repeat(210_000))
  assert.equal(previews.read(operationId, 'book-1')?.content.length, 200_000)
  assert.throws(() => workspaceConfigIpcValueDecoders['workspace:generate-foundation-section']({ section: 'characters', characters: [{ name: '未闭合' }] }, 'result'))
})
