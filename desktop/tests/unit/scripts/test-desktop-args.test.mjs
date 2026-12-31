import assert from 'node:assert/strict'
import test from 'node:test'
import { availableParallelism } from 'node:os'
import {
  DEFAULT_TEST_CONCURRENCY_LIMIT,
  buildTestRunnerArgs,
  defaultTestConcurrency,
  hasTestConcurrencyArg
} from '../../../scripts/test-desktop-args.mjs'

const files = ['tests/unit/app/boot-actions.test.mjs', 'tests/integration/desktop/boot.test.ts']

test('defaults the test runner concurrency to 8', () => {
  assert.equal(DEFAULT_TEST_CONCURRENCY_LIMIT, 8)
  assert.deepEqual(buildTestRunnerArgs({ argv: [], files, concurrency: 8 }), [
    '--import', 'tsx', '--test', '--test-concurrency=8', ...files
  ])
})

test('caps the default concurrency at the machine parallelism', () => {
  assert.equal(defaultTestConcurrency(8, 16), 8)
  assert.equal(defaultTestConcurrency(8, 4), 4)
  assert.equal(defaultTestConcurrency(8, 1), 1)
  assert.equal(defaultTestConcurrency(8, 0), 1)
  assert.equal(defaultTestConcurrency(8, Number.NaN), 1)
  assert.equal(defaultTestConcurrency(), Math.min(8, Math.max(1, availableParallelism())))
})

test('keeps an explicit --test-concurrency=N override and forwards it in order', () => {
  const argv = ['--test-reporter=spec', '--test-concurrency=3', '--test-timeout=20000']
  assert.equal(hasTestConcurrencyArg(argv), true)
  assert.deepEqual(buildTestRunnerArgs({ argv, files, concurrency: 8 }), [
    '--import', 'tsx', '--test', ...argv, ...files
  ])
})

test('keeps an explicit --test-concurrency N override given as a separate value', () => {
  const argv = ['--test-concurrency', '3']
  assert.equal(hasTestConcurrencyArg(argv), true)
  assert.deepEqual(buildTestRunnerArgs({ argv, files, concurrency: 8 }), [
    '--import', 'tsx', '--test', ...argv, ...files
  ])
})

test('ignores unrelated flags when looking for a concurrency override', () => {
  assert.equal(hasTestConcurrencyArg([]), false)
  assert.equal(hasTestConcurrencyArg(['--test-name-pattern', 'concurrency']), false)
  assert.equal(hasTestConcurrencyArg(['--list']), false)
})

test('forwards other CLI arguments verbatim before the discovered files', () => {
  const argv = ['--list', '--test-name-pattern=foo bar', '--test-reporter', 'tap']
  const args = buildTestRunnerArgs({ argv, files, concurrency: 8 })
  assert.deepEqual(args, ['--import', 'tsx', '--test', '--test-concurrency=8', ...argv, ...files])
  assert.deepEqual(args.slice(-files.length), files)
})

test('does not mutate the caller argv or files arrays', () => {
  const argv = ['--test-concurrency=2']
  const discovered = [...files]
  buildTestRunnerArgs({ argv, files: discovered, concurrency: 8 })
  assert.deepEqual(argv, ['--test-concurrency=2'])
  assert.deepEqual(discovered, files)
})
