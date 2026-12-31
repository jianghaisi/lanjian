// Copyright (c) 2026 左岚. All rights reserved.
// useMenuPosition — 溢出/右键菜单的统一定位 composable。
// 取代 LibraryWorksGallery / ChapterTreeList / PlanningSidebar 三处复制粘贴的
// 视口翻转 + 夹取逻辑；面板尺寸实测 getBoundingClientRect，不再硬编码估算值。
import { nextTick, onBeforeUnmount, ref, watch, type Ref } from 'vue'

export type MenuAnchor =
  | { kind: 'trigger'; el: HTMLElement }
  | { kind: 'point'; x: number; y: number }

/**
 * 纯定位计算：面板贴锚点下方，下方放不下且上方够放则翻上；四周夹取留 8px。
 * 独立导出以便 node --test 直接覆盖，不经过 DOM。
 */
export function computeMenuPosition(
  anchor: { x: number; y: number; flipY?: number },
  panel: { width: number; height: number },
  viewport: { width: number; height: number }
): { left: number; top: number } {
  let { x: left, y: top } = anchor
  if (top + panel.height > viewport.height - 8) {
    const flipped = anchor.flipY === undefined
      ? top - panel.height - 8
      : anchor.flipY - panel.height - 4
    top = flipped > 8 ? flipped : Math.max(8, viewport.height - panel.height - 8)
  }
  left = Math.max(8, Math.min(left, viewport.width - panel.width - 8))
  return { left: Math.round(left), top: Math.round(top) }
}

export function useMenuPosition(panel: Ref<HTMLElement | null>, open: Ref<boolean>) {
  const style = ref<{ left: string; top: string }>({ left: '0px', top: '0px' })
  let anchor: MenuAnchor | null = null

  function place() {
    const el = panel.value
    if (!el || !anchor) return
    const rect = el.getBoundingClientRect()
    const origin = anchor.kind === 'point'
      ? { x: anchor.x, y: anchor.y }
      : (() => {
          const box = anchor.el.getBoundingClientRect()
          return { x: box.left, y: box.bottom + 4, flipY: box.top }
        })()
    const { left, top } = computeMenuPosition(
      origin,
      { width: rect.width, height: rect.height },
      { width: window.innerWidth, height: window.innerHeight }
    )
    style.value = { left: `${left}px`, top: `${top}px` }
  }

  /** 打开菜单：传入锚点（触发器元素或右键坐标），下一帧完成实测定位。 */
  async function show(next: MenuAnchor) {
    anchor = next
    open.value = true
    await nextTick()
    place()
  }

  function hide() {
    open.value = false
    anchor = null
  }

  watch(open, isOpen => {
    if (isOpen) window.addEventListener('resize', place)
    else window.removeEventListener('resize', place)
  })
  onBeforeUnmount(() => window.removeEventListener('resize', place))

  return { style, show, hide, place }
}
