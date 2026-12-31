import { availableParallelism } from 'node:os'

export const DEFAULT_TEST_CONCURRENCY_LIMIT = 8

export function defaultTestConcurrency(limit = DEFAULT_TEST_CONCURRENCY_LIMIT, parallelism = availableParallelism()) {
  const usable = Number.isFinite(parallelism) && parallelism > 0 ? Math.floor(parallelism) : 1
  return Math.max(1, Math.min(limit, usable))
}

export function hasTestConcurrencyArg(argv = []) {
  return argv.some(arg => typeof arg === 'string' && (arg === '--test-concurrency' || arg.startsWith('--test-concurrency=')))
}

export function buildTestRunnerArgs({ argv = [], files = [], concurrency = defaultTestConcurrency() } = {}) {
  const forwarded = [...argv]
  const args = ['--import', 'tsx', '--test']
  if (!hasTestConcurrencyArg(forwarded)) args.push(`--test-concurrency=${concurrency}`)
  args.push(...forwarded, ...files)
  return args
}
