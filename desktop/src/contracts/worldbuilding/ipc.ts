import type {
  BookProfile,
  CheatSystemData,
  FoundationData,
  FoundationDraftSection,
  PowerSystemData,
  RealmLevel,
  SourceCardCreateInput,
  SourceCardUpdateInput
} from '../index'
import type { ArgsDecoder } from '../core/validation'
import {
  boundedBoolean,
  boundedInteger,
  boundedString,
  exactArgs,
  exactRecord,
  invalid,
  record,
  rejectUnknown,
  requiredString,
  uuid
} from '../core/validation'
import { bookProfileLimits } from './validation'
import { httpUrl } from '../models/validation'
import { planningLimits } from '../planning/validation'

export const decodeBookProfileArgs: ArgsDecoder<[BookProfile]> = (args) => {
  exactArgs(args, 1)
  const raw = record(args[0], 'bookProfile')
  const { revision, assistantCandidateIds, ...fields } = raw
  const value = exactRecord(fields, 'bookProfile', [
    'genre',
    'subgenre',
    'coreIdea',
    'plannedVolumes',
    'chaptersPerVolume',
    'targetWordsPerChapter',
    'targetWords',
    'audienceScale',
    'defaultPov',
    'narrativeDistance',
    'writingStyle',
    'proseExpansionMode',
    'reviewStrictness',
    'chapterGenerationMode',
    'autosaveEnabled',
    'autosaveDelayMs',
    'autosaveMergeWindowMs'
  ])
  if (revision !== undefined && (typeof revision !== 'string' || !/^[0-9a-f]{64}$/.test(revision)))
    invalid('revision', '格式无效')
  if (
    assistantCandidateIds !== undefined &&
    (!Array.isArray(assistantCandidateIds) || assistantCandidateIds.length > 50)
  )
    invalid('assistantCandidateIds', '格式无效')
  const sourceIds = (assistantCandidateIds as unknown[] | undefined)?.map((item) => uuid(item, 'assistantCandidateId'))
  const proseExpansionMode = String(value.proseExpansionMode || '')
  if (!['web-serial', 'balanced', 'compact'].includes(proseExpansionMode))
    invalid('proseExpansionMode', '不是受支持的正文展开方式')
  const reviewStrictness = String(value.reviewStrictness || '')
  if (!['balanced', 'strict'].includes(reviewStrictness)) invalid('reviewStrictness', '不是受支持的审校强度')
  const chapterGenerationMode = value.chapterGenerationMode === undefined ? 'reviewed' : value.chapterGenerationMode
  if (chapterGenerationMode !== 'reviewed') invalid('chapterGenerationMode', '快捷生成已停用，章节生成只使用完整流程')
  return [
    {
      ...(revision === undefined ? {} : { revision: revision as string }),
      ...(sourceIds === undefined ? {} : { assistantCandidateIds: sourceIds }),
      genre: requiredString(value.genre, 'genre', 80, '主类别'),
      subgenre: boundedString(value.subgenre, 'subgenre', 120, '细分类').trim(),
      coreIdea: requiredString(value.coreIdea, 'coreIdea', 5_000, '核心设想'),
      plannedVolumes: boundedInteger(value.plannedVolumes, 'plannedVolumes', 1, bookProfileLimits.maxVolumes, '计划卷数'),
      chaptersPerVolume: boundedInteger(
        value.chaptersPerVolume,
        'chaptersPerVolume',
        1,
        bookProfileLimits.maxChaptersPerVolume,
        '每卷章节数'
      ),
      targetWordsPerChapter: boundedInteger(
        value.targetWordsPerChapter,
        'targetWordsPerChapter',
        bookProfileLimits.minWordsPerChapter,
        bookProfileLimits.maxWordsPerChapter,
        '每章目标字数'
      ),
      targetWords: boundedInteger(
        value.targetWords,
        'targetWords',
        bookProfileLimits.minTotalWords,
        bookProfileLimits.maxTotalWords,
        '全书目标字数'
      ),
      audienceScale: boundedString(
        value.audienceScale,
        'audienceScale',
        bookProfileLimits.maxWritingConstraintLength,
        '受众与内容尺度'
      ).trim(),
      defaultPov: boundedString(value.defaultPov, 'defaultPov', bookProfileLimits.maxWritingConstraintLength, '默认视角').trim(),
      narrativeDistance: boundedString(
        value.narrativeDistance,
        'narrativeDistance',
        bookProfileLimits.maxWritingConstraintLength,
        '默认叙述距离'
      ).trim(),
      writingStyle: boundedString(
        value.writingStyle,
        'writingStyle',
        bookProfileLimits.maxWritingConstraintLength,
        '文风提示'
      ).trim(),
      proseExpansionMode: proseExpansionMode as BookProfile['proseExpansionMode'],
      reviewStrictness: reviewStrictness as BookProfile['reviewStrictness'],
      chapterGenerationMode: chapterGenerationMode as BookProfile['chapterGenerationMode'],
      autosaveEnabled: boundedBoolean(value.autosaveEnabled, 'autosaveEnabled', '自动保存'),
      autosaveDelayMs: boundedInteger(
        value.autosaveDelayMs,
        'autosaveDelayMs',
        bookProfileLimits.minAutosaveDelayMs,
        bookProfileLimits.maxAutosaveDelayMs,
        '自动保存延迟'
      ),
      autosaveMergeWindowMs: boundedInteger(
        value.autosaveMergeWindowMs,
        'autosaveMergeWindowMs',
        bookProfileLimits.minAutosaveMergeWindowMs,
        bookProfileLimits.maxAutosaveMergeWindowMs,
        '自动保存合并窗口'
      )
    }
  ]
}

export const decodeResearchSettingsArgs: ArgsDecoder<
  [{ baseUrl?: string; model?: string; apiKey?: string; clearApiKey?: boolean }]
> = (args) => {
  exactArgs(args, 1)
  const value = record(args[0], 'settings')
  rejectUnknown(value, 'settings', ['baseUrl', 'model', 'apiKey', 'clearApiKey'])
  const update: { baseUrl?: string; model?: string; apiKey?: string; clearApiKey?: boolean } = {}
  if ('baseUrl' in value) update.baseUrl = httpUrl(value.baseUrl, 'baseUrl')
  if ('model' in value) update.model = requiredString(value.model, 'model', 200)
  if ('apiKey' in value) update.apiKey = boundedString(value.apiKey, 'apiKey', 4_096).trim()
  if ('clearApiKey' in value) {
    if (typeof value.clearApiKey !== 'boolean') invalid('clearApiKey', '必须是布尔值')
    update.clearApiKey = value.clearApiKey
  }
  return [update]
}

export const decodeResearchQueryArgs: ArgsDecoder<[string, string?]> = (args) => {
  if (args.length !== 1 && args.length !== 2) invalid('query', '参数数量错误')
  const query = requiredString(args[0], 'query', 20_000)
  if (query.length < 2) invalid('query', '至少需要两个字')
  return args.length === 2 ? [query, uuid(args[1], 'operationId')] : [query]
}

/** 联网模型列表可以带一份未保存的地址/密钥草稿；缺省时使用已保存的联网凭据。 */
export const decodeResearchModelDraftArgs: ArgsDecoder<[{ baseUrl?: string; apiKey?: string }]> = (args) => {
  exactArgs(args, 1)
  if (args[0] === undefined) return [{}]
  const value = record(args[0], 'connection')
  rejectUnknown(value, 'connection', ['baseUrl', 'apiKey'])
  const draft: { baseUrl?: string; apiKey?: string } = {}
  if ('baseUrl' in value) draft.baseUrl = httpUrl(value.baseUrl, 'baseUrl')
  if ('apiKey' in value) draft.apiKey = boundedString(value.apiKey, 'apiKey', 4_096).trim()
  return [draft]
}

export const decodeSourceCardCreateArgs: ArgsDecoder<[SourceCardCreateInput]> = (args) => {
  exactArgs(args, 1)
  const value = record(args[0], 'source')
  rejectUnknown(value, 'source', [
    'title',
    'url',
    'author',
    'publishedAt',
    'excerpt',
    'userNotes',
    'sourceType',
    'provider',
    'references'
  ])
  const sourceType = value.sourceType === undefined ? 'manual' : value.sourceType
  if (sourceType !== 'manual' && sourceType !== 'web') invalid('sourceType', '当前只允许作者资料或联网采风资料')
  const input: SourceCardCreateInput = {
    title: requiredString(value.title, 'title', 200),
    excerpt: boundedString(value.excerpt, 'excerpt', 20_000).trim(),
    userNotes: boundedString(value.userNotes, 'userNotes', 20_000).trim(),
    sourceType
  }
  if (!input.excerpt && !input.userNotes) invalid('source', '摘录和个人笔记至少填写一项')
  if ('url' in value && value.url !== '') input.url = httpUrl(value.url, 'url')
  if ('author' in value && value.author !== '') input.author = boundedString(value.author, 'author', 200).trim()
  if ('publishedAt' in value && value.publishedAt !== '')
    input.publishedAt = boundedString(value.publishedAt, 'publishedAt', 100).trim()
  if ('provider' in value && value.provider !== '')
    input.provider = boundedString(value.provider, 'provider', 200).trim()
  if ('references' in value) {
    if (!Array.isArray(value.references) || value.references.length > 100)
      invalid('references', '必须是最多 100 项来源的数组')
    input.references = value.references.map((item, index) => {
      const reference = exactRecord(item, `references[${index}]`, ['title', 'url'])
      return {
        title: requiredString(reference.title, `references[${index}].title`, 500),
        url: httpUrl(reference.url, `references[${index}].url`)
      }
    })
  }
  if (sourceType === 'web' && !input.references?.length && !input.url)
    invalid('source', '联网采风资料必须保留至少一个来源网址')
  return [input]
}

export const decodeResearchSourceIdArgs: ArgsDecoder<[string]> = (args) => {
  if (args.length !== 1) invalid('args', '必须只传资料编号')
  const id = boundedString(args[0], 'id', 512).trim()
  if (!id) invalid('id', '资料编号不能为空')
  return [id]
}

export const decodeSourceCardUpdateArgs: ArgsDecoder<[string, SourceCardUpdateInput]> = (args) => {
  exactArgs(args, 2)
  const id = uuid(args[0], 'sourceId')
  const value = record(args[1], 'source')
  rejectUnknown(value, 'source', ['title', 'url', 'author', 'publishedAt', 'excerpt', 'userNotes'])
  const input: SourceCardUpdateInput = { title: requiredString(value.title, 'title', 200) }
  if ('userNotes' in value) input.userNotes = boundedString(value.userNotes, 'userNotes', 20_000).trim()
  if ('excerpt' in value) input.excerpt = boundedString(value.excerpt, 'excerpt', 20_000).trim()
  if ('url' in value) input.url = value.url === '' ? undefined : httpUrl(value.url, 'url')
  if ('author' in value) input.author = boundedString(value.author, 'author', 200).trim() || undefined
  if ('publishedAt' in value)
    input.publishedAt = boundedString(value.publishedAt, 'publishedAt', 100).trim() || undefined
  // Partial updates may retain existing content; the service validates the merged card.
  if ('excerpt' in value && 'userNotes' in value && !input.excerpt && !input.userNotes)
    invalid('source', '摘录和个人笔记至少填写一项')
  return [id, input]
}

export const decodeFoundationArgs: ArgsDecoder<[FoundationData]> = (args) => {
  exactArgs(args, 1)
  const value = record(args[0], 'foundation')
  rejectUnknown(value, 'foundation', [
    'creationPath', 'characters',
    'worldView',
    'useRealms',
    'useSystem'
  ])
  if (!('creationPath' in value)) invalid('foundation.creationPath', '不能为空')
  if (!('worldView' in value)) invalid('foundation.worldView', '不能为空')
  if (!('useRealms' in value)) invalid('foundation.useRealms', '不能为空')
  if (!('useSystem' in value)) invalid('foundation.useSystem', '不能为空')
  if (value.creationPath !== 'research' && value.creationPath !== 'materials')
    invalid('creationPath', '不是受支持的创作路径')
  if (typeof value.useRealms !== 'boolean') invalid('useRealms', '必须是布尔值')
  if (typeof value.useSystem !== 'boolean') invalid('useSystem', '必须是布尔值')
  if (value.characters !== undefined && (!Array.isArray(value.characters) || value.characters.length > 200)) invalid('characters', '必须是 200 人以内的数组')
  return [
    {
      creationPath: value.creationPath,
      worldView: boundedString(value.worldView, 'worldView', planningLimits.maxWorldViewLength),
      useRealms: value.useRealms,
      useSystem: value.useSystem,
      ...(Array.isArray(value.characters) ? {
        characters: value.characters.map((item, index) => {
          const character = exactRecord(item, `characters[${index}]`, ['id', 'name', 'introduction'])
          return {
            id: requiredString(character.id, `characters[${index}].id`, 100),
            name: requiredString(character.name, `characters[${index}].name`, 120),
            introduction: boundedString(character.introduction, `characters[${index}].introduction`, 2_000)
          }
        })
      } : {})
    }
  ]
}
export const decodeRealmsArgs: ArgsDecoder<[RealmLevel[]]> = (args) => {
  exactArgs(args, 1)
  if (!Array.isArray(args[0])) invalid('levels', '必须是数组')
  if (args[0].length > planningLimits.maxRealms) invalid('levels', `数量不能超过 ${planningLimits.maxRealms}`)
  return [
    args[0].map((item, index) => {
      const value = exactRecord(item, `levels[${index}]`, ['id', 'name', 'description'])
      return {
        id: requiredString(value.id, `levels[${index}].id`, 128),
        name: requiredString(value.name, `levels[${index}].name`, 120),
        description: requiredString(value.description, `levels[${index}].description`, 5_000)
      }
    })
  ]
}

export const decodePowerSystemArgs: ArgsDecoder<[PowerSystemData]> = (args) => {
  exactArgs(args, 1)
  const value = exactRecord(args[0], 'powerSystem', ['overview'])
  return [{ overview: boundedString(value.overview, 'overview', planningLimits.maxWorldViewLength) }]
}

export const decodeCheatSystemArgs: ArgsDecoder<[CheatSystemData]> = (args) => {
  exactArgs(args, 1)
  const value = exactRecord(args[0], 'cheatSystem', ['overview'])
  return [{ overview: boundedString(value.overview, 'cheatSystem.overview', planningLimits.maxSystemTemplateLength) }]
}

export const decodeSystemTemplateArgs: ArgsDecoder<[string]> = (args) => {
  exactArgs(args, 1)
  return [boundedString(args[0], 'template', planningLimits.maxSystemTemplateLength)]
}

/** 按块起草；人物可覆盖或新增，世界观可覆盖或依现有内容改写。 */
export const decodeFoundationSectionArgs: ArgsDecoder<[FoundationDraftSection, ('replace' | 'append')?, string?]> = (args) => {
  if (args.length < 1 || args.length > 3) invalid('foundationSection', '参数数量错误')
  const section = requiredString(args[0], 'foundationSection', 40)
  if (!['worldView', 'characters', 'realms', 'systemTemplate'].includes(section)) invalid('foundationSection', '不是受支持的设定分块')
  if (args.length === 1) return [section as FoundationDraftSection, undefined]
  let mode: 'replace' | 'append' | undefined
  if (args[1] !== undefined) {
    if (section !== 'characters' && section !== 'worldView') invalid('foundationGenerationMode', '只适用于人物或世界观生成')
    const input = requiredString(args[1], 'foundationGenerationMode', 20)
    if (input !== 'replace' && input !== 'append') invalid('foundationGenerationMode', '请选择覆盖或根据现有内容改写')
    mode = input
  } else if (args.length === 2) invalid('foundationGenerationMode', '请选择生成方式')
  return args.length === 3 ? [section as FoundationDraftSection, mode, uuid(args[2], 'operationId')] : [section as FoundationDraftSection, mode]
}
