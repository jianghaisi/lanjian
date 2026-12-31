import { computed, ref, watch, type Ref } from 'vue'
import { workspaceNavigationLeaves } from '../../features/library/services/workspace-navigation'

/** Navigation memory is presentation state; guarded domain navigation remains the owner. */
export function useStudioNavigation(ports: {
  current: Ref<{ path: string } | null>
  active: Ref<string>
  leaf: Ref<{ id: string } | undefined>
  navigate: (id: string) => Promise<unknown>
}) {
  const recent = ref<Record<string, string>>({})
  const pending = ref(false)
  let request = 0
  watch([() => ports.current.value?.path, () => ports.leaf.value?.id], ([path, leaf], [previousPath]) => {
    if (path && path === previousPath && leaf && ports.active.value !== 'book-home') recent.value[path] = leaf
  })
  const lastLeaf = computed(() => workspaceNavigationLeaves.find(leaf => leaf.id === recent.value[ports.current.value?.path || '']))
  async function navigate(id: string) {
    const ticket = ++request
    pending.value = true
    // The domain owner can cancel reads and protects unsaved drafts itself.
    // A read still loading must never make the next navigation click disappear.
    try { await ports.navigate(id) } finally { if (ticket === request) pending.value = false }
  }
  return { pending, lastLeaf, navigate }
}
