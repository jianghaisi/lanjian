/** Stable source-organizing metadata; independent of original text and card tags. */
export type NovelGenreChannel = 'male' | 'female' | 'common'

export const NOVEL_GENRE_GROUPS = [
  { id: 'male', label: '男频' },
  { id: 'female', label: '女频' },
  { id: 'common', label: '通用' }
] as const

export const NOVEL_GENRES = [
  // 男频（起点男生网 15 大类）
  { id: 'xuanhuan', label: '玄幻', channel: 'male' },
  { id: 'fantasy', label: '奇幻', channel: 'male' },
  { id: 'wuxia', label: '武侠', channel: 'male' },
  { id: 'xianxia', label: '仙侠', channel: 'male' },
  { id: 'urban', label: '都市', channel: 'male' },
  { id: 'reality', label: '现实', channel: 'male' },
  { id: 'military', label: '军事', channel: 'male' },
  { id: 'history', label: '历史', channel: 'male' },
  { id: 'game', label: '游戏', channel: 'male' },
  { id: 'sports', label: '体育', channel: 'male' },
  { id: 'scifi', label: '科幻', channel: 'male' },
  { id: 'mystery', label: '悬疑', channel: 'male' },
  { id: 'lightnovel', label: '轻小说', channel: 'male' },
  { id: 'zhutian', label: '诸天无限', channel: 'male' },
  { id: 'short', label: '短篇', channel: 'male' },
  // 女频（起点女生网 10 大类）
  { id: 'ancient-romance', label: '古代言情', channel: 'female' },
  { id: 'xianxia-romance', label: '仙侠奇缘', channel: 'female' },
  { id: 'modern-romance', label: '现代言情', channel: 'female' },
  { id: 'youth-romance', label: '浪漫青春', channel: 'female' },
  { id: 'xuanhuan-romance', label: '玄幻言情', channel: 'female' },
  { id: 'mystery-romance', label: '悬疑推理', channel: 'female' },
  { id: 'scifi-romance', label: '科幻空间', channel: 'female' },
  { id: 'game-romance', label: '游戏竞技', channel: 'female' },
  { id: 'fanfic', label: '衍生同人', channel: 'female' },
  { id: 'life-romance', label: '现实生活', channel: 'female' },
  // 通用与历史兼容
  { id: 'romance', label: '言情', channel: 'common' },
  { id: 'unclassified', label: '未分类', channel: 'common' }
] as const

export type NovelGenreId = (typeof NOVEL_GENRES)[number]['id'] | 'other'
export const NOVEL_GENRE_IDS = NOVEL_GENRES.map((genre) => genre.id)

export function novelGenresForChannel(channel: NovelGenreChannel) {
  return NOVEL_GENRES.filter((genre) => genre.channel === channel)
}

export function novelGenreChannel(id: NovelGenreId): NovelGenreChannel {
  if (id === 'other') return 'common'
  return NOVEL_GENRES.find((genre) => genre.id === id)?.channel ?? 'common'
}

export const novelGenreLabel = (id: NovelGenreId) =>
  id === 'other' ? '未分类' : (NOVEL_GENRES.find((genre) => genre.id === id)?.label ?? '未分类')
