/**
 * 防止旧任务的迟到结果覆盖新任务。
 *
 * 每次 begin() 或 invalidate() 都会让之前拿到的 token 失效；异步回调落地前用
 * token.isCurrent() 判断自己是否还有资格写状态。可选的 owner 用来同时校验
 * “仍是发起任务时的那本书”。
 *
 * 替代各处手写的 runId / epoch / generation 计数器。
 */
export type RunToken = {
  readonly epoch: number
  /** 仍是最新一次运行，且（若提供了 owner）作品未切换。 */
  isCurrent(): boolean
}

export type RunGuard = {
  /** 开始新一轮运行：之前的 token 全部失效。 */
  begin(): RunToken
  /** 不开新一轮，只拿当前这一轮的 token（例如轮询回调要确认自己仍属于当前任务）。 */
  capture(): RunToken
  /** 让所有已发出的 token 失效，例如取消、暂停或丢弃任务时。 */
  invalidate(): void
  readonly epoch: number
}

export function createRunGuard(owner?: () => unknown): RunGuard {
  let epoch = 0
  function tokenFor(mine: number): RunToken {
    const ownerAtStart = owner?.()
    return { epoch: mine, isCurrent: () => mine === epoch && (!owner || owner() === ownerAtStart) }
  }
  return {
    begin() { return tokenFor(++epoch) },
    capture() { return tokenFor(epoch) },
    invalidate() { epoch += 1 },
    get epoch() { return epoch }
  }
}
