import { spawn } from 'node:child_process'
import { mkdir, readdir } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildTestRunnerArgs } from './test-desktop-args.mjs'

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
// Keep Node/Electron test temp files on the repository drive instead of filling the system drive.
const testTemp = resolve(packageRoot, '.tmp', 'test-temp')
await mkdir(testTemp, { recursive: true })
const testEnv = { ...process.env, TMPDIR: testTemp, TMP: testTemp, TEMP: testTemp }
const files = (await readdir(resolve(packageRoot, 'tests'), { recursive: true }))
  .filter(file => /\.test\.(?:ts|mjs)$/.test(file) && /^(unit|integration)[\\/]/.test(file))
  .map(file => 'tests/' + file.replaceAll('\\', '/'))
  .sort()
if (!files.length) throw new Error('No desktop tests were discovered')
if (process.argv.includes('--list')) {
  console.log(files.join('\n'))
} else {
  const child = spawn(process.execPath, buildTestRunnerArgs({ argv: process.argv.slice(2), files }), {
    cwd: packageRoot, env: testEnv, stdio: 'inherit', windowsHide: true
  })
  child.once('error', error => { console.error(error.message); process.exitCode = 1 })
  child.once('exit', code => { process.exitCode = code ?? 1 })
}
