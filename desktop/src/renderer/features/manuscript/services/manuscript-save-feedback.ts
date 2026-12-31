/** Presentation only: keep business validation actionable; never print transport errors. */
export function manuscriptSaveFailureMessage(error: unknown): string {
  const failure = error && typeof error === 'object' ? error as Record<string, unknown> : {}
  const details = failure.details && typeof failure.details === 'object'
    ? failure.details as Record<string, unknown> : {}
  if (failure.code === 'CONFLICT' && details.area === 'manuscript') {
    return details.reason === 'missing'
      ? '原正文文件已移动或删除；草稿仍在当前窗口，请先备份草稿。'
      : '文件中的正文已有修改；草稿仍在当前窗口，请先比较版本。'
  }
  // These messages originate in the validated business response, not an Error stack.
  if (failure.code === 'VALIDATION_ERROR' && typeof failure.message === 'string' && failure.message.trim()) {
    return `${failure.message.trim()} 草稿仍在当前窗口。`
  }
  const reasons: Record<string, string> = {
    STORAGE_ERROR: '暂时无法写入作品目录，请检查目录是否可用后重试保存',
    NOT_FOUND: '正文文件或作品目录不可用，请核对文件位置后重试保存',
    PROJECT_NOT_OPEN: '当前作品已关闭，请重新打开作品后保存',
    CONFLICT: '作品状态已变化，请核对后重试保存',
    INVALID_PROJECT_STATE: '作品数据需要核对，请先检查项目数据',
    DATABASE_INTEGRITY_FAILED: '作品数据需要修复，请先检查项目数据'
  }
  const reason = typeof failure.code === 'string' && Object.hasOwn(reasons, failure.code)
    ? reasons[failure.code] : '保存未完成，请重试保存'
  return `${reason}；草稿仍在当前窗口。`
}
