import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import { Script } from 'node:vm'
import { babelParse } from '@vue/compiler-sfc'
import { ref } from 'vue'
import type { OutlineUpdateResult } from '../../../src/contracts/index'
import { WorkspaceRequestGuard, type WorkspaceIdentity } from '../../../src/contracts/library/workspace-request-guard'
import { createOutlineStorageFeedback } from '../../../src/renderer/features/planning/composables/outline-storage-feedback'

type Kind = 'total' | 'volume'
type Saves = { saveOutline: () => Promise<void>; saveVolumeOutline: () => Promise<void> }
const functionNames = ['saveDocument', 'saveOutline', 'saveVolumeOutline', 'guard'] as const
const scriptSource = Promise.all([
  '../../../src/renderer/features/planning/composables/create-outlines-actions.js',
  '../../../src/renderer/app/composables/create-feedback-actions.js'
].map(async path => {
  const script = await readFile(new URL(path, import.meta.url), 'utf8')
  const tree = babelParse(script, { sourceType: 'module' })
  const factory = tree.program.body.find(node => node.type === 'ExportNamedDeclaration' && node.declaration?.type === 'FunctionDeclaration')
  assert.ok(factory?.type === 'ExportNamedDeclaration' && factory.declaration?.type === 'FunctionDeclaration')
  return factory.declaration.body.body.filter(node => node.type === 'FunctionDeclaration' && functionNames.includes(node.id?.name as typeof functionNames[number]))
    .map(node => script.slice(node.start!, node.end!)).join('\n')
})).then(parts => parts.join('\n'))

function deferred<T>() {
  let resolve!: (value: T) => void, reject!: (reason: Error) => void
  const promise = new Promise<T>((done, fail) => { resolve = done; reject = fail })
  return { promise, resolve, reject }
}

async function harness() {
  const current = ref<WorkspaceIdentity | null>({ id: 'outline-fixture', path: 'E:\\isolated\\original' })
  const workspaceRequests = new WorkspaceRequestGuard()
  workspaceRequests.begin(current.value!)
  const state = {
    current, workspaceRequests, busy: ref(false),
    totalOutline: ref('总纲提交草稿'), lastSavedTotalOutline: ref('总纲旧基线'),
    selectedVolume: ref<number | null>(2), volumeOutline: ref('第二卷提交草稿'), lastSavedVolumeOutline: ref('第二卷旧基线'),
  }
  const main = deferred<OutlineUpdateResult>()
  const calls: Array<{ operation: 'update'; args: unknown[] }> = []
  const notices: string[] = []
  const receipts: Array<{ key: string; receipt: Pick<OutlineUpdateResult, 'storageMode' | 'mirrorStatus'> }> = []
  const effects = { workflow: 0 }
  const storage = createOutlineStorageFeedback(async () => { throw new Error('Unexpected storage reread in save test') }, () => current.value, workspaceRequests)
  const ports = {
    ...state,
    desktop: { outlines: {
      update: (scope: number | 'total', content: string) => { calls.push({ operation: 'update', args: [scope, content] }); return main.promise },
    } },
    notice: (message: string) => notices.push(message),
    outlineStorageFeedback: { ...storage, record: (key: string, receipt: Pick<OutlineUpdateResult, 'storageMode' | 'mirrorStatus'>) => { receipts.push({ key, receipt: { ...receipt } }); storage.record(key, receipt) } },
    refreshWorkflow: async () => { effects.workflow += 1 },
  }
  const functions = new Script(`let activeGuards = 0;\n${await scriptSource}\n;ports.guard = guard; ({saveOutline,saveVolumeOutline})`, { filename: 'actual-outline-save-actions' }).runInNewContext({ ports, notice: ports.notice }, { timeout: 1000 }) as Saves
  const save = (kind: Kind) => ({ total: functions.saveOutline, volume: functions.saveVolumeOutline })[kind]()
  return { state, main, calls, notices, receipts, effects, storage, save }
}

function receipt(kind: Kind, mirrorStatus: 'synced' | 'pending' | 'conflict' | 'failed' = 'synced'): OutlineUpdateResult {
  return { success: true, volume: kind === 'total' ? 'total' : 2, content: `主进程确认的${kind}正文`, storageMode: 'sqlite', mirrorStatus }
}

for (const kind of ['total', 'volume'] as const) {
  test(`${kind}: actual throwing guard leaves draft, saved baseline and storage feedback untouched on failure`, async () => {
    const ctx = await harness(), { state } = ctx
    const operation = ctx.save(kind)
    assert.equal(state.busy.value, true)
    assert.equal(ctx.calls.length, 1)
    const failure = new Error('隔离测试：正式写入失败')
    const key = kind === 'total' ? 'total' : 'volume:2'
    assert.equal(ctx.storage.saveStatus(key).pending, true)
    ctx.main.reject(failure)
    await assert.rejects(operation, error => error === failure)
    assert.deepEqual(ctx.storage.saveStatus(key), { pending: false, error: failure.message, revision: 0 })
    assert.equal(state.busy.value, false)
    assert.equal(state.totalOutline.value, '总纲提交草稿')
    assert.equal(state.volumeOutline.value, '第二卷提交草稿')
    assert.equal(ctx.receipts.length, 0)
    assert.deepEqual(ctx.notices, [failure.message])
  })

  test(`${kind}: saves the captured submission and advances only the acknowledged baseline while preserving later input`, async () => {
    const ctx = await harness(), { state } = ctx
    const operation = ctx.save(kind)
    const expectedArgs = kind === 'total' ? ['total', '总纲提交草稿'] : [2, '第二卷提交草稿']
    assert.deepEqual(ctx.calls[0]!.args, expectedArgs)
    state.totalOutline.value = '等待保存期间追加的总纲'
    state.volumeOutline.value = '等待保存期间追加的卷纲'
    ctx.main.resolve(receipt(kind)); await operation
    const key = kind === 'total' ? 'total' : 'volume:2'
    assert.deepEqual(ctx.storage.saveStatus(key), { pending: false, error: '', revision: 1 })
    assert.equal(state.totalOutline.value, '等待保存期间追加的总纲')
    assert.equal(state.volumeOutline.value, '等待保存期间追加的卷纲')
    if (kind === 'total') {
      assert.equal(state.lastSavedTotalOutline.value, '主进程确认的total正文')
      assert.match(ctx.notices.at(-1)!, /后续输入仍待保存/)
    } else assert.equal(state.lastSavedVolumeOutline.value, '主进程确认的volume正文')
    assert.equal(ctx.receipts.length, 1)
    assert.equal(ctx.storage.describe(kind === 'total' ? 'total' : 'volume:2').warning, false)
    assert.equal(state.busy.value, false)
  })

  test(`${kind}: a late acknowledgement from the same work-item ID at a different path cannot alter the new book`, async () => {
    const ctx = await harness(), { state } = ctx
    const operation = ctx.save(kind)
    // Deliberately keep generation unchanged, proving path is independently checked.
    state.current.value = { id: 'outline-fixture', path: 'E:\\isolated\\different-copy' }
    state.totalOutline.value = '新书总纲草稿'; state.lastSavedTotalOutline.value = '新书总纲基线'
    state.volumeOutline.value = '新书卷纲草稿'; state.lastSavedVolumeOutline.value = '新书卷纲基线'
    ctx.main.resolve(receipt(kind)); await operation
    assert.equal(state.totalOutline.value, '新书总纲草稿'); assert.equal(state.lastSavedTotalOutline.value, '新书总纲基线')
    assert.equal(state.volumeOutline.value, '新书卷纲草稿'); assert.equal(state.lastSavedVolumeOutline.value, '新书卷纲基线')
    assert.equal(ctx.receipts.length, 0); assert.equal(ctx.notices.length, 0)
  })

  test(`${kind}: closing and reopening the same path invalidates the old save generation`, async () => {
    const ctx = await harness()
    const operation = ctx.save(kind)
    ctx.state.workspaceRequests.invalidate()
    ctx.state.workspaceRequests.begin(ctx.state.current.value!)
    ctx.main.resolve(receipt(kind)); await operation
    assert.equal(ctx.receipts.length, 0)
    assert.equal(ctx.notices.length, 0)
    assert.equal(ctx.state.lastSavedTotalOutline.value, '总纲旧基线')
    assert.equal(ctx.state.lastSavedVolumeOutline.value, '第二卷旧基线')
  })
}

test('volume selection during save keeps the newly selected volume draft and baseline', async () => {
  const ctx = await harness(), { state } = ctx
  const operation = ctx.save('volume')
  state.selectedVolume.value = 3
  state.volumeOutline.value = '第三卷正在编辑'; state.lastSavedVolumeOutline.value = '第三卷保存基线'
  ctx.main.resolve(receipt('volume')); await operation
  assert.equal(state.selectedVolume.value, 3)
  assert.equal(state.volumeOutline.value, '第三卷正在编辑')
  assert.equal(state.lastSavedVolumeOutline.value, '第三卷保存基线')
  assert.equal(ctx.receipts[0]!.key, 'volume:2')
  assert.match(ctx.storage.describe('volume:3').text, /待确认/)
})
