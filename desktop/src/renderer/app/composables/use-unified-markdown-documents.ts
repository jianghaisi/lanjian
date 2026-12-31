import { reactive, ref, watch } from 'vue'
import {
  FORESHADOW_RELATIONS_PROVIDER,
  isReservedSystemSourceCard,
  parseCharactersMd,
  parseIdeasMd,
  parseRealmsMd,
  parseSourcesMd,
  parseSystemMd,
  seedForeshadowRelationsMd,
  serializeCharactersMd,
  serializeForeshadowRelationsCard,
  serializeIdeasMd,
  serializeRealmsMd,
  serializeSourcesMd,
  serializeSystemMd,
  splitForeshadowRelationsToCardFields
} from '../services/markdown-structured-adapters'

export type UnifiedMdDocKey =
  | 'characters'
  | 'realms'
  | 'system'
  | 'foreshadows'
  | 'ideas'
  | 'manual-sources'
  | 'web-research'

export type UnifiedSaveState = 'saved' | 'dirty' | 'saving' | 'error'

const ALL_UNIFIED_DOC_KEYS: readonly UnifiedMdDocKey[] = [
  'characters',
  'realms',
  'system',
  'foreshadows',
  'ideas',
  'manual-sources',
  'web-research'
] as const

export function useUnifiedMarkdownDocuments(workspace: Record<string, any>) {
  const drafts = reactive<Record<UnifiedMdDocKey, string>>({
    characters: '',
    realms: '',
    system: '',
    foreshadows: '',
    ideas: '',
    'manual-sources': '',
    'web-research': ''
  })

  const saveStates = reactive<Record<UnifiedMdDocKey, UnifiedSaveState>>({
    characters: 'saved',
    realms: 'saved',
    system: 'saved',
    foreshadows: 'saved',
    ideas: 'saved',
    'manual-sources': 'saved',
    'web-research': '' as unknown as UnifiedSaveState
  })
  saveStates['web-research'] = 'saved'

  const saveErrors = reactive<Record<UnifiedMdDocKey, string>>({
    characters: '',
    realms: '',
    system: '',
    foreshadows: '',
    ideas: '',
    'manual-sources': '',
    'web-research': ''
  })

  const timers = new Map<UnifiedMdDocKey, ReturnType<typeof setTimeout>>()
  const inflight = new Set<UnifiedMdDocKey>()
  const activeBookId = ref<string | null>(null)

  function hydrateFromWorkspace(forceKeys?: ReadonlyArray<UnifiedMdDocKey>) {
    const keys: UnifiedMdDocKey[] = forceKeys ? [...forceKeys] : [...ALL_UNIFIED_DOC_KEYS]

    for (const key of keys) {
      if (!forceKeys && (saveStates[key] === 'dirty' || saveStates[key] === 'saving' || inflight.has(key))) {
        continue
      }
      if (key === 'characters') {
        drafts.characters = serializeCharactersMd(workspace.foundation?.value?.characters)
      } else if (key === 'realms') {
        drafts.realms = serializeRealmsMd({
          overview: workspace.powerSystem?.value?.overview,
          realms: workspace.realms?.value
        })
      } else if (key === 'system') {
        drafts.system = serializeSystemMd({
          overview: workspace.cheatSystem?.value?.overview,
          systemTemplate: workspace.systemTemplate?.value
        })
      } else if (key === 'foreshadows') {
        const card = (workspace.sourceCards?.value ?? []).find(
          (item: any) => item.provider === FORESHADOW_RELATIONS_PROVIDER
        )
        drafts.foreshadows = card
          ? serializeForeshadowRelationsCard(card)
          : seedForeshadowRelationsMd({
              foreshadows: workspace.foreshadowLedger?.value?.foreshadows,
              actions: workspace.foreshadowLedger?.value?.actions,
              entities: workspace.storyEntities?.value,
              relations: workspace.storyEntityRelations?.value
            })
      } else if (key === 'ideas') {
        drafts.ideas = serializeIdeasMd(workspace.ideas?.value)
      } else if (key === 'manual-sources') {
        drafts['manual-sources'] = serializeSourcesMd(workspace.manualSources?.value)
      } else if (key === 'web-research') {
        drafts['web-research'] = serializeSourcesMd(workspace.webSources?.value)
      }
      if (forceKeys) {
        saveStates[key] = 'saved'
        saveErrors[key] = ''
      }
    }
  }

  // Re-hydrate cleanly when book changes
  watch(
    () => workspace.current?.value?.id ?? null,
    nextId => {
      for (const timer of timers.values()) clearTimeout(timer)
      timers.clear()
      inflight.clear()
      activeBookId.value = nextId
      hydrateFromWorkspace(ALL_UNIFIED_DOC_KEYS)
    },
    { immediate: true }
  )

  // Keep clean (non-dirty) drafts synchronized when background bootstrap or AI updates state
  watch(
    () => [
      workspace.foundation?.value?.characters,
      workspace.powerSystem?.value?.overview,
      workspace.realms?.value,
      workspace.cheatSystem?.value?.overview,
      workspace.systemTemplate?.value,
      workspace.foreshadowLedger?.value,
      workspace.storyEntities?.value,
      workspace.storyEntityRelations?.value,
      workspace.ideas?.value,
      workspace.sourceCards?.value
    ],
    () => {
      hydrateFromWorkspace()
    },
    { deep: true }
  )

  async function persistDoc(key: UnifiedMdDocKey): Promise<boolean> {
    const timer = timers.get(key)
    if (timer) {
      clearTimeout(timer)
      timers.delete(key)
    }
    const desktop = workspace.desktop
    const bookId = workspace.current?.value?.id
    if (!desktop || !bookId) return true
    if (saveStates[key] === 'saved' && !saveErrors[key]) return true

    inflight.add(key)
    saveStates[key] = 'saving'
    saveErrors[key] = ''
    const plain = <T>(v: T): T => JSON.parse(JSON.stringify(v))

    try {
      if (key === 'characters') {
        const existing = workspace.foundation?.value?.characters ?? []
        const nextChars = parseCharactersMd(drafts.characters, existing)
        const payload = plain({
          ...workspace.foundation.value,
          characters: nextChars
        })
        const saved = await desktop.workspace.saveFoundation(payload)
        if (workspace.current?.value?.id === bookId && saved) {
          workspace.foundation.value = saved
        }
      } else if (key === 'realms') {
        const existing = workspace.realms?.value ?? []
        const parsed = parseRealmsMd(drafts.realms, existing)
        workspace.foundation.value.useRealms = parsed.useRealms
        workspace.powerSystem.value.overview = parsed.overview
        const savedRealms = await desktop.workspace.saveRealms(plain(parsed.realms))
        const savedPower = await desktop.workspace.savePowerSystem(plain({ overview: parsed.overview }))
        const savedFoundation = await desktop.workspace.saveFoundation(
          plain({ ...workspace.foundation.value, useRealms: parsed.useRealms })
        )
        if (workspace.current?.value?.id === bookId) {
          workspace.realms.value = savedRealms.levels
          workspace.powerSystem.value = savedPower
          workspace.foundation.value = savedFoundation
        }
      } else if (key === 'system') {
        const parsed = parseSystemMd(drafts.system)
        workspace.foundation.value.useSystem = parsed.useSystem
        workspace.cheatSystem.value.overview = parsed.overview
        workspace.systemTemplate.value = parsed.systemTemplate
        const savedCheat = await desktop.workspace.saveCheatSystem(plain({ overview: parsed.overview }))
        await desktop.workspace.saveSystemTemplate(parsed.systemTemplate)
        const savedFoundation = await desktop.workspace.saveFoundation(
          plain({ ...workspace.foundation.value, useSystem: parsed.useSystem })
        )
        if (workspace.current?.value?.id === bookId) {
          workspace.cheatSystem.value = savedCheat
          workspace.systemTemplate.value = parsed.systemTemplate
          workspace.foundation.value = savedFoundation
        }
      } else if (key === 'foreshadows') {
        const allCards = [...(workspace.sourceCards?.value ?? [])]
        const existingCard = allCards.find(card => card.provider === FORESHADOW_RELATIONS_PROVIDER)
        const otherCards = allCards.filter(card => card.provider !== FORESHADOW_RELATIONS_PROVIDER)
        const splitFields = splitForeshadowRelationsToCardFields(drafts.foreshadows)

        if (!splitFields) {
          if (existingCard) {
            await desktop.research.deleteSource(existingCard.id)
          }
          if (workspace.current?.value?.id === bookId) {
            workspace.sourceCards.value = otherCards
          }
        } else if (existingCard) {
          const updated = await desktop.research.updateSource(
            existingCard.id,
            plain({
              title: splitFields.title,
              excerpt: splitFields.excerpt,
              userNotes: splitFields.userNotes
            })
          )
          if (workspace.current?.value?.id === bookId) {
            workspace.sourceCards.value = [updated, ...otherCards]
          }
        } else {
          const created = await desktop.research.createSource(
            plain({
              title: splitFields.title,
              excerpt: splitFields.excerpt,
              userNotes: splitFields.userNotes,
              sourceType: 'manual',
              provider: FORESHADOW_RELATIONS_PROVIDER
            })
          )
          if (workspace.current?.value?.id === bookId) {
            workspace.sourceCards.value = [created, ...otherCards]
          }
        }
      } else if (key === 'ideas') {
        const existing = [...(workspace.ideas?.value ?? [])]
        const parsed = parseIdeasMd(drafts.ideas, existing)
        const keptIds = new Set<string>()
        const nextIdeas = []

        for (const block of parsed) {
          if (block.id) keptIds.add(block.id)
          const prev = block.id ? existing.find(item => item.id === block.id) : null
          if (prev && prev.title === block.title && prev.content === block.content) {
            nextIdeas.push(prev)
            continue
          }
          const saved = await desktop.workspace.saveIdea(
            plain({
              ...(block.id ? { id: block.id } : {}),
              ...(block.generationSource ? { generationSource: block.generationSource } : {}),
              title: block.title,
              content: block.content,
              targetType: block.targetType ?? null
            })
          )
          keptIds.add(saved.id)
          nextIdeas.push(saved)
        }

        // Remove ideas deleted from Markdown
        for (const old of existing) {
          if (!keptIds.has(old.id)) {
            await desktop.workspace.deleteIdea(old.id)
          }
        }
        if (workspace.current?.value?.id === bookId) {
          workspace.ideas.value = nextIdeas
        }
      } else if (key === 'manual-sources' || key === 'web-research') {
        const sourceType = key === 'web-research' ? 'web' : 'manual'
        const allCards = [...(workspace.sourceCards?.value ?? [])]
        const matchesKind = (card: any) =>
          !isReservedSystemSourceCard(card) &&
          (sourceType === 'web' ? card.sourceType === 'web' : card.sourceType !== 'web')
        const existingOfKind = allCards.filter(matchesKind)
        const otherCards = allCards.filter(card => !matchesKind(card))

        const parsed = parseSourcesMd(drafts[key], existingOfKind, sourceType)
        const keptIds = new Set<string>()
        const nextOfKind = []

        for (const block of parsed) {
          if (block.id) {
            keptIds.add(block.id)
            const prev = existingOfKind.find(item => item.id === block.id)
            if (prev && prev.title === block.title && prev.excerpt === block.excerpt && prev.userNotes === block.userNotes) {
              nextOfKind.push(prev)
              continue
            }
            const updated = await desktop.research.updateSource(
              block.id,
              plain({
                title: block.title,
                excerpt: block.excerpt,
                userNotes: block.userNotes,
                ...(block.url ? { url: block.url } : {})
              })
            )
            nextOfKind.push(updated)
          } else {
            const created = await desktop.research.createSource(
              plain({
                title: block.title,
                excerpt: block.excerpt,
                userNotes: block.userNotes,
                sourceType,
                ...(sourceType === 'web' ? { provider: 'markdown-editor' } : {}),
                ...(block.references?.length ? { references: block.references } : {})
              })
            )
            keptIds.add(created.id)
            nextOfKind.push(created)
          }
        }

        for (const old of existingOfKind) {
          if (!keptIds.has(old.id)) {
            await desktop.research.deleteSource(old.id)
          }
        }

        if (workspace.current?.value?.id === bookId) {
          workspace.sourceCards.value = [...nextOfKind, ...otherCards]
        }
      }

      if (workspace.current?.value?.id === bookId) {
        saveStates[key] = 'saved'
        saveErrors[key] = ''
        void workspace.refreshWorkflow?.().catch(() => undefined)
      }
      return true
    } catch (err: any) {
      if (workspace.current?.value?.id === bookId) {
        saveStates[key] = 'error'
        saveErrors[key] = err?.message || '自动保存未完成，继续编辑将自动重试'
      }
      return false
    } finally {
      inflight.delete(key)
    }
  }

  function updateUnifiedMarkdown(key: UnifiedMdDocKey, nextValue: string) {
    if (drafts[key] === nextValue) return
    drafts[key] = nextValue
    saveStates[key] = 'dirty'
    saveErrors[key] = ''

    const prevTimer = timers.get(key)
    if (prevTimer) clearTimeout(prevTimer)
    timers.set(
      key,
      setTimeout(() => {
        void persistDoc(key)
      }, 600)
    )
  }

  async function flushAllUnifiedMarkdown(): Promise<boolean> {
    for (const key of ALL_UNIFIED_DOC_KEYS) {
      if (timers.has(key) || saveStates[key] === 'dirty') {
        const ok = await persistDoc(key)
        if (!ok) return false
      }
    }
    return true
  }

  return {
    unifiedMdDrafts: drafts,
    unifiedMdSaveStates: saveStates,
    unifiedMdSaveErrors: saveErrors,
    updateUnifiedMarkdown,
    persistUnifiedMarkdown: persistDoc,
    flushAllUnifiedMarkdown,
    rehydrateUnifiedMarkdown: hydrateFromWorkspace
  }
}
