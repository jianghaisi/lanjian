import { computed, ref } from 'vue'

// Explicit live ports preserve the existing book/request scope and draft ownership.
export function createTimelineState(ports) {
  const timelineMode = ref('events')

  const chronicleMapLocation = ref('')

  const timeline = ref([])

  const expandedTimelineEntry = ref('')

  const timelineAiCandidates = ref([])

  const timelineAiGenerating = ref(false)

  const canonicalEvents = ref([])

  const eventProjection = ref(null)

  const unifiedEvents = ref([])

  const archivedUnifiedEvents = ref([])

  const unifiedEventCandidates = ref([])

  const eventMigrationState = ref(null)

  const eventMigrationBusy = ref(false)

  const eventMigrationError = ref('')

  const eventDraft = ref({ sourceId: '', editingId: '', time: '', characters: '', location: '', event: '', result: '' })

  const unifiedEventMode = computed(() => eventProjection.value !== null)

  const approvedEvents = computed(() =>
    unifiedEventMode.value ? unifiedEvents.value : canonicalEvents.value.filter((item) => item.status === 'approved')
  )

  const timelineEntryCount = computed(() =>
    approvedEvents.value.length + (unifiedEventMode.value ? 0 : timeline.value.length)
  )

  return {
    timelineMode,
    chronicleMapLocation,
    timeline,
    expandedTimelineEntry,
    timelineAiCandidates,
    timelineAiGenerating,
    canonicalEvents,
    eventProjection,
    unifiedEvents,
    archivedUnifiedEvents,
    unifiedEventCandidates,
    eventMigrationState,
    eventMigrationBusy,
    eventMigrationError,
    unifiedEventMode,
    eventDraft,
    approvedEvents,
    timelineEntryCount
  }
}
