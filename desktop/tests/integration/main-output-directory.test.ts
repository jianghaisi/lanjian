import assert from 'node:assert/strict'
import { test } from 'node:test'
import { join, resolve } from 'node:path'
import { developmentCompanionVoiceRoot, mainOutputDirectory } from '../../src/main/platform/processes/main-output-directory'

for (const root of [resolve('临时应用/out'), resolve('临时应用/resources/app.asar/out')]) {
  test(`main resources keep the same paths after code splitting: ${root}`, () => {
    const expected = join(root, 'main')
    for (const emittedDirectory of [expected, join(expected, 'chunks')]) {
      const main = mainOutputDirectory(emittedDirectory)
      assert.equal(main, expected)
      for (const preload of ['index.cjs']) {
        assert.equal(join(main, '../preload', preload), join(root, 'preload', preload))
      }
      for (const page of ['index.html']) {
        assert.equal(join(main, '../renderer', page), join(root, 'renderer', page))
      }
      for (const worker of ['local-models/text-worker.py']) {
        assert.equal(join(main, worker), join(expected, worker))
      }
    }
  })
}

test('ordinary development builds use the workspace local model store', () => {
  const main = resolve('临时应用/lanjian/desktop/out/main')
  const modelRoot = resolve('临时应用/.local/companion-voice')
  assert.equal(developmentCompanionVoiceRoot(main), modelRoot)
  assert.equal(developmentCompanionVoiceRoot(join(main, 'chunks')), modelRoot)
})

test('managed worktrees use the same local model store as the workspace', () => {
  const main = resolve('临时应用/.worktrees/spatial-research/desktop/out/main')
  assert.equal(developmentCompanionVoiceRoot(main), resolve('临时应用/.local/companion-voice'))
  assert.equal(developmentCompanionVoiceRoot(join(main, 'chunks')), resolve('临时应用/.local/companion-voice'))
})
