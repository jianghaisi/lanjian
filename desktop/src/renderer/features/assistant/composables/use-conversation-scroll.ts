import { nextTick, onScopeDispose, ref, watch, type Ref } from 'vue'

/** Transient reading position only; never stores or changes conversation data. */
export function useConversationScroll(
  surface: Ref<HTMLElement | undefined>, content: Ref<HTMLElement | undefined>,
  state: () => { visible: boolean; scope: string | null; revision: unknown },
) {
  const following = ref(true), unread = ref(false)
  let top = 0, ticket = 0, disposed = false
  const visible = () => state().visible && Boolean(surface.value?.clientHeight)
  function record() {
    if (!visible()) return
    const element = surface.value!
    top = element.scrollTop
    following.value = element.scrollHeight - top - element.clientHeight < 32
    if (following.value) unread.value = false
  }
  function latest() {
    following.value = true; unread.value = false
    if (visible()) { surface.value!.scrollTop = surface.value!.scrollHeight; top = surface.value!.scrollTop }
  }
  function reflow() {
    if (disposed || !visible()) return
    if (following.value) latest()
    else surface.value!.scrollTop = Math.min(top, Math.max(0, surface.value!.scrollHeight - surface.value!.clientHeight))
  }
  watch(() => state().scope, () => { ticket++; top = 0; following.value = true; unread.value = false }, { flush:'sync' })
  watch(() => state().revision, async () => {
    const current = ++ticket
    if (!following.value) unread.value = true
    await nextTick()
    if (!disposed && current === ticket) reflow()
  })
  watch(() => state().visible, async value => {
    const current = ++ticket
    if (value) { await nextTick(); if (!disposed && current === ticket) reflow() }
  })
  const observer = new ResizeObserver(reflow)
  watch([surface,content], ([element,body], [previous]) => {
    previous?.removeEventListener('scroll', record)
    observer.disconnect()
    element?.addEventListener('scroll',record,{passive:true})
    if (element) observer.observe(element)
    if (body) observer.observe(body)
  }, {flush:'post'})
  onScopeDispose(() => { disposed = true; ticket++;observer.disconnect();surface.value?.removeEventListener('scroll',record) })
  return { following, unread, latest }
}
