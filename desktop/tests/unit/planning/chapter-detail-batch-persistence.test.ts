import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { readAppShellSource } from '../../helpers/app-shell-source'

test('chapter detail saves each batch so a later batch failure cannot lose earlier chapters', async () => {
  const base = new URL('../../../src/main/modules/planning/application/', import.meta.url)
  const service = await readFile(new URL('chapter-detail-service.ts', base), 'utf8')

  // 每批完成后必须回调 sink 落盘，且进度文案要说明已保存多少章。
  assert.match(service, /export type ChapterDetailBatchSink = \(detail: PlanningChapterDetailVolumeProposal\) => Promise<void>/)
  assert.match(service, /if \(sink\) await sink\(\{/)
  assert.match(service, /chapters: \[\.\.\.chapters\]/)
  assert.match(service, /已保存 \$\{chapters\.length\}\/\$\{chapterCount\} 章/)

  // 接着生成 / 覆盖生成两种模式。
  assert.match(service, /mode: 'continue' \| 'overwrite' = 'continue'/)
  assert.match(service, /mode === 'continue' \? \(proposal\.chapterDetails \|\| \[\]\)/)
  assert.match(service, /for \(let offset = startOffset; offset < chapterCount; offset \+= batchSize\)/)
})

test('the chapter detail job persists partial candidates and forwards the chosen mode', async () => {
  const path = new URL('../../../src/main/modules/planning/application/chapter-detail-job-service.ts', import.meta.url)
  const job = await readFile(path, 'utf8')

  assert.match(job, /storeChapterDetail\?:/)
  assert.match(job, /async \(detail\) => \{ await this\.runner\.storeChapterDetail!/)
  assert.match(job, /async start\(proposalId: string, volume: number, mode: 'continue' \| 'overwrite' = 'continue'\)/)
})

test('the renderer asks continue-or-overwrite before regenerating an existing volume', async () => {
  const base = new URL('../../../src/renderer/', import.meta.url)
  const actions = await readFile(new URL('features/planning/composables/create-generation-actions.js', base), 'utf8')
  const shell = await readAppShellSource()

  assert.match(actions, /function requestPlanningChapterDetail\(volume\)/)
  assert.match(actions, /chapterDetailChoice\.value = \{ volume, existing: existing\.length \}/)
  assert.match(actions, /async function choosePlanningChapterDetail\(mode\)/)
  assert.match(shell, /<UiChoiceDialog[^>]*test-id="chapter-detail-choice"[^>]*@choose="choosePlanningChapterDetail"/)
  assert.match(shell, /value: 'continue'[^}]*testId: 'chapter-detail-choice-continue'/)
  assert.match(shell, /value: 'overwrite'[^}]*testId: 'chapter-detail-choice-overwrite'/)
})

test('the controller forwards every chapter-detail choice binding the shell template uses', async () => {
  const path = new URL('../../../src/renderer/app/use-workspace-controller.js', import.meta.url)
  const controller = await readFile(path, 'utf8')
  const shell = await readAppShellSource()
  // 模板里用到的名字必须在控制器返回对象里出现两次（state 与 actions 两处转发）；
  // 少一处就会在运行时抛 "$setup.xxx is not a function"。
  for (const name of ['requestPlanningChapterDetail', 'choosePlanningChapterDetail', 'chapterDetailChoice']) {
    assert.match(shell, new RegExp(name), `${name} 应被模板使用`)
    const occurrences = controller.match(new RegExp(`\\b${name}\\b`, 'g')) || []
    assert.ok(occurrences.length >= 2, `${name} 需要在控制器里转发至少两处，实际 ${occurrences.length}`)
  }
})

test('the preload bridge sends the chapter-detail mode so IPC arity stays valid', async () => {
  const path = new URL('../../../src/contracts/core/create-desktop-api.ts', import.meta.url)
  const api = await readFile(path, 'utf8')
  // 解码器要求 3 个参数；这里少传一个就会报“输入无效，arguments 参数数量应为 3”。
  assert.match(api, /startChapterDetail: \(proposalId, volume, mode = 'continue'\) => invokeValidated\('planning:start-chapter-detail', proposalId, volume, mode\)/)
})

test('复核未通过的章纲写入正式章纲时在首行标注待复核', async () => {
  const detail = await readFile(new URL('../../../src/main/modules/planning/domain/planning-chapter-detail.ts', import.meta.url), 'utf8')
  const pkg = await readFile(new URL('../../../src/main/modules/planning/application/planning-package-service.ts', import.meta.url), 'utf8')
  const ipc = await readFile(new URL('../../../src/contracts/planning/ipc.ts', import.meta.url), 'utf8')
  assert.match(detail, /export function withReviewMark\(content: string, reason: string\)/)
  assert.match(detail, /⚠ 待复核：\$\{reason\}/)
  // 只有带 reviewNote 时才加标注，正常采用不受影响。
  assert.match(pkg, /input\.reviewNote\?\.trim\(\) \? withReviewMark\(rendered, input\.reviewNote\.trim\(\)\) : rendered/)
  assert.match(ipc, /reviewNote\?: string/)
  assert.match(ipc, /hasReviewNote \? \['reviewNote'\] : \[\]/)
})
