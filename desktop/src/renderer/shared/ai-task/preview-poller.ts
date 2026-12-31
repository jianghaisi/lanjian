/**
 * 轮询主进程的只读生成预览。
 *
 * 预览只是展示用：读取失败不影响任务本身；stop() 之后迟到的结果一律丢弃。
 * 同一 poller 再次 start() 会先停掉上一轮，保证一个入口同时只有一路轮询。
 */
export type PreviewPoller<T> = {
  start(read: () => Promise<T>, apply: (preview: T) => void): void
  stop(): void
  readonly active: boolean
}

export function createPreviewPoller<T>(options: { intervalMs?: number; immediate?: boolean; stopOnError?: boolean } = {}): PreviewPoller<T> {
  const intervalMs = options.intervalMs ?? 300
  let timer: ReturnType<typeof setInterval> | null = null
  let epoch = 0
  function stop() {
    epoch += 1
    if (timer) clearInterval(timer)
    timer = null
  }
  return {
    start(read, apply) {
      stop()
      const mine = epoch
      const tick = async () => {
        try {
          const preview = await read()
          if (mine === epoch) apply(preview)
        } catch {
          if (options.stopOnError && mine === epoch) stop()
        }
      }
      if (options.immediate) void tick()
      timer = setInterval(() => void tick(), intervalMs)
    },
    stop,
    get active() { return timer !== null }
  }
}
