import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import test from 'node:test'
import { officialCreativePackages } from '@lanjian/writing-plugin-package/official'
import {
  channelForGenre,
  genreCatalog,
  genreChannelLabel,
  genreChannels,
  genresForChannel,
  genreStrategy,
  subgenresForGenre
} from '../../../src/contracts/worldbuilding/genre-catalog'
import {
  NOVEL_GENRE_IDS,
  NOVEL_GENRES,
  novelGenreChannel,
  novelGenreLabel,
  novelGenresForChannel
} from '../../../src/contracts/inspiration/genres'
import { genrePromptTemplate } from '../../../src/main/modules/worldbuilding/domain/genre-writing'
import type { BookProfile } from '../../../src/contracts/index'

const EXPECTED_MALE_GENRES = [
  '玄幻',
  '奇幻',
  '武侠',
  '仙侠',
  '都市',
  '现实',
  '军事',
  '历史',
  '游戏',
  '体育',
  '科幻',
  '悬疑',
  '轻小说',
  '诸天无限',
  '短篇'
]

const EXPECTED_FEMALE_GENRES = [
  '古代言情',
  '仙侠奇缘',
  '现代言情',
  '浪漫青春',
  '玄幻言情',
  '悬疑推理',
  '科幻空间',
  '游戏竞技',
  '衍生同人',
  '现实生活'
]

function makeProfile(genre: string, subgenre = ''): BookProfile {
  return {
    genre,
    subgenre,
    coreIdea: '测试故事核心设想',
    plannedVolumes: 3,
    chaptersPerVolume: 30,
    targetWordsPerChapter: 3000,
    targetWords: 270_000,
    audienceScale: '',
    defaultPov: '第三人称限知',
    narrativeDistance: '',
    writingStyle: '',
    proseExpansionMode: 'web-serial',
    reviewStrictness: 'balanced',
    autosaveEnabled: true,
    autosaveDelayMs: 1500,
    autosaveMergeWindowMs: 300_000
  }
}

test('genreCatalog covers all 15 Qidian male and 10 Qidian female categories with unique subgenres and backward compatibility', () => {
  assert.deepEqual(
    genreChannels.map((c) => `${c.id}:${c.label}`),
    ['male:男频', 'female:女频']
  )
  assert.deepEqual(
    genresForChannel('male').map((g) => g.id),
    EXPECTED_MALE_GENRES
  )
  assert.deepEqual(
    genresForChannel('female').map((g) => g.id),
    EXPECTED_FEMALE_GENRES
  )
  assert.equal(genreCatalog.length, 25)
  assert.equal(new Set(genreCatalog.map((g) => g.id)).size, 25)

  for (const genre of genreCatalog) {
    assert.ok(genre.guidance.trim().length >= 12, `${genre.id} must have actionable guidance`)
    assert.ok(genre.subgenres.length >= 6, `${genre.id} must provide >= 6 subgenres`)
    const labels = genre.subgenres.map(([label]) => label)
    assert.equal(new Set(labels).size, labels.length, `${genre.id} subgenres must be unique`)
    for (const [subLabel, subGuidance] of genre.subgenres) {
      assert.ok(subLabel.trim().length > 0)
      assert.ok(subGuidance.trim().length >= 12, `${genre.id}/${subLabel} must have actionable guidance`)
    }
    assert.equal(channelForGenre(genre.id), genre.channel)
    assert.equal(genreChannelLabel(genre.id), genre.channel === 'female' ? '女频' : '男频')
    assert.equal(subgenresForGenre(genre.id).length, genre.subgenres.length)
  }

  // Legacy strategy compatibility assertions
  assert.match(genreStrategy('轻小说', '中国校园轻喜剧'), /现实中国校园制度/)
  assert.match(genreStrategy('都市', '娱乐圈'), /平台、合同与团队协作/)
  assert.match(genreStrategy('现代言情', '娱乐圈'), /事业线、舆论与合作过程/)
  assert.match(genreStrategy('古代言情', '宫闱宅斗'), /嫡庶宗法/)
  assert.match(genreStrategy('诸天无限', '无限'), /主神空间/)
})

test('every canonical Qidian genre has a dedicated 4-stage writing playbook with channel header', () => {
  for (const genre of genreCatalog) {
    const firstSub = genre.subgenres[0]![0]
    const profile = makeProfile(genre.id, firstSub)
    for (const task of ['outline', 'chapterOutline', 'prose', 'review'] as const) {
      const tpl = genrePromptTemplate(profile, task)
      const expectedPrefix = genre.channel === 'female' ? '女频' : '男频'
      assert.match(tpl.content, new RegExp(`当前作品题材：${expectedPrefix} · ${genre.id} / ${firstSub}`))
      assert.doesNotMatch(tpl.content, /【通用题材策略】/, `${genre.id} (${task}) should have dedicated stage playbook`)
    }
  }
})

test('official story-planning genre-guidance.txt and compiled catalog stay 1:1 synchronized with genreCatalog', async () => {
  const guidancePath = resolve(import.meta.dirname, '../../../../packages/writing-plugin-package/official/story-planning/genre-guidance.txt')
  const diskTable = JSON.parse(await readFile(guidancePath, 'utf8')) as {
    format: string
    fallback: string
    genres: Array<{ id: string; guidance: string; subgenres: Array<{ id: string; guidance: string }> }>
  }
  const pkg = officialCreativePackages().find((p) => p.manifest.id === 'lanjian.official.story-planning')
  assert.ok(pkg, 'story-planning official package must exist')
  const bundledTable = JSON.parse(pkg.files.get('genre-guidance.txt') ?? '{}')
  assert.deepEqual(bundledTable, diskTable)

  const expectedGenres = genreCatalog.map((g) => ({
    id: g.id,
    guidance: g.guidance,
    subgenres: g.subgenres.map(([id, guidance]) => ({ id, guidance }))
  }))
  assert.equal(diskTable.format, 'genre-guidance-v1')
  assert.deepEqual(diskTable.genres, expectedGenres)
})

test('inspiration library NOVEL_GENRES covers all 25 Qidian categories and preserves legacy classification IDs', () => {
  const legacyIds = ['urban', 'xianxia', 'xuanhuan', 'fantasy', 'scifi', 'mystery', 'history', 'romance', 'game', 'wuxia', 'unclassified'] as const
  for (const id of legacyIds) {
    assert.ok(NOVEL_GENRE_IDS.includes(id), `legacy NovelGenreId ${id} must remain valid`)
  }
  assert.equal(novelGenreLabel('other'), '未分类')
  assert.equal(novelGenreChannel('other'), 'common')
  assert.deepEqual(
    novelGenresForChannel('male').map((g) => g.label),
    EXPECTED_MALE_GENRES
  )
  assert.deepEqual(
    novelGenresForChannel('female').map((g) => g.label),
    EXPECTED_FEMALE_GENRES
  )
  assert.equal(new Set(NOVEL_GENRES.map((g) => g.id)).size, NOVEL_GENRES.length)
})
