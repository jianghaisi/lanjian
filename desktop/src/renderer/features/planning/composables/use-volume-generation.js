import { ref, watch, onBeforeUnmount } from 'vue'

export function useVolumeGeneration({ desktop, current, planningDraft, bookProfile, flushPlanningDraftSave, notice }) {
  const job = ref(null), review = ref(null), busy = ref(false)
  const materialIndex = ref([])
  const estimate = ref(null)
  /** 选中范围里已有卷纲正文的卷号，供弹窗提示“要不要覆盖”。 */
  const occupiedVolumes = ref([])
  const loadEstimate = async () => {
    try {
      const [index, value] = await Promise.all([desktop.planning.planningMaterialIndex(), desktop.planning.planningContextEstimate()])
      materialIndex.value = index
      estimate.value = value
    } catch { materialIndex.value = []; estimate.value = null }
  }
  watch(() => current.value?.path, () => { void loadEstimate() }, { immediate: true })
  let timer = null
  const clearPoll = () => { if (timer) window.clearTimeout(timer); timer = null }
  watch(() => current.value?.path, () => { clearPoll(); job.value = null; review.value = null })
  /**
   * 点击“开始生成”时的前置校验：只校验作者选中的卷能否写入。
   * 不符合格式就返回逐卷原因，让作者知道具体是哪一卷、哪里不对；
   * 全部符合时返回空列表，直接进入生成。
   */
  async function prepare(orders, mode = 'skip', materialIds = undefined) {
    if (busy.value || job.value?.status === 'running' || !planningDraft.value) return
    busy.value = true
    const path = current.value?.path
    try {
      await flushPlanningDraftSave()
      const count = bookProfile.value.plannedVolumes
      if (!Number.isInteger(count) || count < 1 || count > 100 || planningDraft.value.volumes.length !== count) {
        notice('候选分卷与计划卷数不一致；请先按计划卷数生成并核对分卷候选。')
        return
      }
      const problems = [], occupied = []
      for (const order of orders) {
        const volume = planningDraft.value.volumes.find(item => item.order === order)
        const content = (await desktop.outlines.get(order)).content
        if (current.value?.path !== path) return
        if (!volume) { problems.push(`第 ${order} 卷不在当前分卷候选中，请重新生成卷名候选。`); continue }
        // 能否生成只看正文：正文为空即可生成，与卷名是否已采用为正式分卷无关。
        const text = content.trim()
        if (!text) continue
        const outline = text.split('卷纲正文：')[1]?.trim() ?? (text.includes('简要说明：') ? '' : text)
        // 只有 skip 模式会因已有正文而拦下；覆盖与改写是作者明确选择，直接放行。
        if (outline) occupied.push(order)
        if (outline && mode === 'skip') problems.push(`第 ${order} 卷《${volume.title}》已有卷纲正文`)
      }
      occupiedVolumes.value = occupied
      if (problems.length) { notice(`无法开始生成：${problems.join('；')}。可改为“覆盖已有正文”或“依据现有卷纲改写”。`); return }
      review.value = { proposalId: planningDraft.value.id, path, mode, materialIds,
        generate: orders.map(order => ({ order, title: planningDraft.value.volumes.find(volume => volume.order === order)?.title || `第 ${order} 卷` })), skip: [] }
    } catch (error) { notice(error?.message || '无法读取分卷正文，请重试') }
    finally { busy.value = false }
  }
  async function start() {
    const pending = review.value
    if (!pending || !pending.generate.length || busy.value || current.value?.path !== pending.path || planningDraft.value?.id !== pending.proposalId) return
    busy.value = true
    try {
      job.value = await desktop.planning.startVolumeGeneration({ proposalId: pending.proposalId,
        orders: [...pending.generate, ...pending.skip].map(item => item.order).sort((a, b) => a - b), mode: pending.mode, materialIds: pending.materialIds })
      review.value = null
      poll(pending.path)
    } catch (error) { notice(error?.message || '分卷生成未能开始，请重新核对') }
    finally { busy.value = false }
  }
  /** 工具栏入口：选好卷 → 校验 → 通过后立即开始，不再要求先点“检查范围”。 */
  async function prepareAndStart(orders, mode = 'skip', materialIds = undefined) {
    await prepare(orders, mode, materialIds)
    if (review.value?.generate.length && !busy.value) await start()
  }
  async function poll(path) {
    clearPoll()
    if (job.value?.status !== 'running' || current.value?.path !== path) return
    timer = window.setTimeout(async () => {
      if (current.value?.path !== path) return
      try {
        job.value = await desktop.planning.volumeGenerationJob(job.value.id)
        if (current.value?.path !== path) return
        if (job.value.status === 'running') poll(path)
        else {
          const latest = await desktop.planning.draft()
          if (current.value?.path !== path) return
          planningDraft.value = latest
          if (job.value.status === 'failed') notice(job.value.error || '生成未完成；已完成卷的候选已保存')
          else notice(`已生成 ${job.value.completed.length} 卷详细卷纲，跳过 ${job.value.skipped.length} 卷。`)
        }
      } catch (error) { if (current.value?.path === path) notice(error?.message || '分卷任务状态读取失败') }
    }, 1000)
  }
  async function cancel() {
    if (job.value?.status !== 'running') return
    try { job.value = await desktop.planning.cancelVolumeGeneration(job.value.id); clearPoll(); planningDraft.value = await desktop.planning.draft() }
    catch (error) { notice(error?.message || '停止失败') }
  }
  return { job, review, busy, materialIndex, estimate, occupiedVolumes, reloadEstimate: loadEstimate, prepare, prepareAndStart, start, cancel }
}
