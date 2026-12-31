import { onBeforeUnmount, onMounted, ref, watch, type Ref } from 'vue'

/**
 * True once a start has been waiting longer than `limitMs` without becoming ready.
 * The opening uses it to keep an escape hatch visible when a step never finishes,
 * so a stalled preparation can never leave the author without a way in.
 */
export function useBootStall(ready: Ref<boolean>, limitMs = 20000) {
  const stalled = ref(false)
  let timer: ReturnType<typeof setTimeout> | undefined
  function clear() { clearTimeout(timer) }
  onMounted(() => {
    clear()
    timer = setTimeout(() => { if (!ready.value) stalled.value = true }, limitMs)
  })
  watch(ready, value => {
    if (!value) return
    stalled.value = false
    clear()
  })
  onBeforeUnmount(clear)
  return stalled
}
