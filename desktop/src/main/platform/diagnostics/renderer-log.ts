import { appendFile, mkdir, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

/**
 * A rolling log stays small enough to attach to a bug report without thinking about it. One previous
 * window of history is enough to see a crash loop.
 */
const MAX_LOG_BYTES = 512 * 1024

/** Long single-line dumps (stack traces, serialised props) are truncated, not dropped. */
const MAX_LINE_LENGTH = 4_000

export interface RendererLog {
  write(line: string): void
}

/**
 * Renderer errors used to vanish into a devtools console nobody opens. Mirroring them into a file
 * keeps a thrown component or a crash diagnosable after the window is gone.
 */
export function createRendererLog(directory: string): RendererLog {
  const file = join(directory, 'renderer.log')
  let queue: Promise<unknown> = Promise.resolve()
  let prepared: Promise<void> | null = null
  const prepare = (): Promise<void> => {
    prepared ??= (async () => {
      await mkdir(directory, { recursive: true })
      const size = await stat(file).then(entry => entry.size).catch(() => 0)
      if (size > MAX_LOG_BYTES) await writeFile(file, '')
    })()
    return prepared
  }
  return {
    write(line: string) {
      const text = line.length > MAX_LINE_LENGTH ? `${line.slice(0, MAX_LINE_LENGTH)}…` : line
      // Serialise writes so two fast errors cannot interleave inside one line.
      queue = queue
        .then(prepare)
        .then(() => appendFile(file, text.endsWith('\n') ? text : `${text}\n`))
        .catch(() => undefined)
    }
  }
}
