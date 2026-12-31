import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { registerWorldbuildingIpc } from '../../../src/main/modules/worldbuilding/runtime/commands'
import { InspirationService } from '../../../src/main/modules/inspiration/application/inspiration-service'

test('世界观起草和联网采风的关闭请求能中止主进程信号', async () => {
  const handlers = new Map<string, (event: unknown, ...args: unknown[]) => Promise<any>>()
  const pending = (signal: AbortSignal) => new Promise<never>((_, reject) => {
    if (signal.aborted) return reject(new DOMException('Aborted', 'AbortError'))
    signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true })
  })
  registerWorldbuildingIpc({ handle: (channel: string, listener: (event: unknown, ...args: unknown[]) => unknown) => { handlers.set(channel, listener as any) } }, {
    settings: {} as any, researchLibrary: {} as any, workspace: {} as any,
    foundationDrafts: { generateSection: (_section: unknown, _mode: unknown, signal: AbortSignal) => pending(signal) } as any,
    research: { search: (_query: string, signal: AbortSignal) => pending(signal), discardPreview: () => undefined } as any
  })
  const foundationId = randomUUID()
  const foundation = handlers.get('workspace:generate-foundation-section')!(null, 'worldView', 'replace', foundationId)
  assert.deepEqual(await handlers.get('workspace:cancel-foundation-section')!(null, foundationId), { ok: true, value: true })
  assert.equal((await foundation).ok, false)
  const researchId = randomUUID()
  const research = handlers.get('research:search')!(null, '测试采风', researchId)
  assert.deepEqual(await handlers.get('research:cancel-search')!(null, researchId), { ok: true, value: true })
  assert.equal((await research).ok, false)
})

test('找情节取消时中止实际传给模型的信号，结果不会采用', async () => {
  let entered!: () => void
  const started = new Promise<void>(resolve => { entered = resolve })
  const service = new InspirationService({ search: async () => ({
    cards: [{ id: randomUUID(), stale: false, narrative: '旧城纷争', tags: [], conflict: '', choice: '', outcome: '', turn: '' }], sources: []
  }) } as any, { capture: async () => ({ fingerprint: 'test', complete: (_instruction: string, signal: AbortSignal) => {
    entered()
    return new Promise<string>((_, reject) => signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true }))
  } }) } as any)
  const operationId = randomUUID()
  const run = service.findCards({ query: '找旧城纷争', profile: { connectionId: 'global', model: 'test', parameterPolicy: { version: 2, mode: 'auto' } }, operationId })
  await started
  assert.equal(service.cancelFind(operationId), true)
  await assert.rejects(run, /Abort/)
  assert.equal(service.cancelFind(operationId), false)
})
