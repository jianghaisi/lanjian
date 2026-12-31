export type WorkspaceLocation = {
  active: string
  materialSection?: string
  timelineMode?: string
  outlineMode?: string
  preparationMode?: string
  settingsSection?: string
}

export type WorkspaceTarget = {
  active: string
  materialSection?: string
  timelineMode?: string
  outlineMode?: string
  preparationMode?: string
  settingsSection?: string
}

export type WorkspaceNavigationLeaf = {
  id: string
  label: string
  description: string
  icon: string
  target: WorkspaceTarget
  auxiliary?: boolean
}

export type WorkspaceNavigationGroup = {
  id: string
  sequence: string
  label: string
  description: string
  icon: string
  utility?: boolean
  children: readonly WorkspaceNavigationLeaf[]
}

export const workspaceNavigationTree: readonly WorkspaceNavigationGroup[] = [
  {
    id: 'definition', sequence: '01', label: '定义', icon: 'nav-definition',
    description: '先定下作品方向、篇幅与写作约束',
    children: [
      { id: 'profile', label: '作品定义', icon: 'definition', description: '题材、篇幅与本书写作约束', target: { active: 'profile' } }
    ]
  },
  {
    id: 'materials', sequence: '02', label: '素材', icon: 'nav-materials',
    description: '收集灵感与资料，再提炼为候选事实',
    children: [
      { id: 'ideas', label: '灵感便签', icon: 'spark', description: '随手记录尚未确认的想法', target: { active: 'research', materialSection: 'notes' } },
      { id: 'manual-sources', label: '自备资料', icon: 'folder', description: '整理手工录入或导入的资料', target: { active: 'research', materialSection: 'manual' } },
      { id: 'web-research', label: '联网采风', icon: 'search', description: '保留来源的公开资料检索', target: { active: 'research', materialSection: 'research' } }
    ]
  },
  {
    id: 'foundation', sequence: '03', label: '设定', icon: 'nav-foundation',
    description: '维护人物、世界与力量规则',
    children: [
      { id: 'characters-foundation', label: '人物', icon: 'folder', description: '维护人物姓名与简介', target: { active: 'characters' } },
      { id: 'world', label: '世界观', icon: 'world', description: '时代、秩序、规则与核心矛盾', target: { active: 'world' } },
      { id: 'realms', label: '境界与力量', icon: 'events', description: '力量来源、等级与能力边界', target: { active: 'realms' } },
      { id: 'system-template', label: '金手指与系统模板', icon: 'panel', description: '特殊优势与固定呈现模板', target: { active: 'system' } },
      { id: 'foreshadow-relations', label: '伏笔与关系', icon: 'spark', description: '维护全书伏笔线索与人物势力关系', target: { active: 'foreshadow-relations' } }
    ]
  },
  {
    id: 'planning', sequence: '04', label: '谋篇', icon: 'nav-planning',
    description: '整理总纲、卷纲和章纲，安排故事如何展开',
    children: [
      { id: 'total-outline', label: '全书总纲', icon: 'outline', description: '全书主线、关键转折与最终结局', target: { active: 'outline', outlineMode: 'total' } },
      { id: 'volume-outline', label: '卷纲', icon: 'outline', description: '维护当前篇卷的阶段目标和落点', target: { active: 'outline', outlineMode: 'volume' } },
      { id: 'chapter-outline', label: '章纲', icon: 'manuscript', description: '按已确认卷纲维护每章详细大纲', target: { active: 'outline', outlineMode: 'chapter' } }
    ]
  },
  {
    id: 'chronicle', sequence: '05', label: '纪事', icon: 'nav-chronicle',
    description: '先按已确认章纲浏览，再整理实际纪事与档案',
    children: [
      { id: 'event-timeline', label: '实际事件', icon: 'events', description: '记录正文中实际发生的事件，可选关联章节计划', target: { active: 'timeline', timelineMode: 'events' } },
      { id: 'characters', label: '档案馆', icon: 'folder', description: '人物、地点、物品、组织、关系与资源账本', target: { active: 'timeline', timelineMode: 'archive' } },
      { id: 'chapter-panel', label: '档案总览', icon: 'panel', description: '全书资料总览：人物、地点、物品、组织与关系，各标来源章节', target: { active: 'timeline', timelineMode: 'panel' } },
      { id: 'foreshadows', label: '伏笔备忘', icon: 'spark', auxiliary: true, description: '', target: { active: 'timeline', timelineMode: 'foreshadows' } },
      { id: 'world-map', label: '地图', icon: 'world', description: '按地点查看人物与事件', target: { active: 'timeline', timelineMode: 'map' } }
    ]
  },
  {
    id: 'manuscript', sequence: '06', label: '书稿', icon: 'nav-manuscript',
    description: '撰写章节正文并完成审校',
    children: [
      { id: 'chapters', label: '正文', icon: 'manuscript', description: '撰写本章正文并保存', target: { active: 'desk' } },
      { id: 'review', label: '审校', icon: 'search', description: '核对连续性、事实与表达问题', target: { active: 'review' } }
    ]
  },
  {
    id: 'settings', sequence: 'SYS', label: '设置', icon: 'settings', utility: true,
    description: '模型、外观、存储、备份与应用选项',
    children: []
  }
] as const

export const workspaceCreationNavigation = workspaceNavigationTree.filter((group) => !group.utility)
export const workspaceUtilityNavigation = workspaceNavigationTree.filter((group) => group.utility)
export const workspaceNavigationLeaves = workspaceNavigationTree.flatMap((group) => group.children)

export function childrenForParent(parentId: string): readonly WorkspaceNavigationLeaf[] {
  return workspaceNavigationTree.find((group) => group.id === parentId)?.children || []
}

export function parentForLeaf(leafId: string): WorkspaceNavigationGroup | undefined {
  return workspaceNavigationTree.find((group) => group.children.some((leaf) => leaf.id === leafId))
}

export function targetForLeaf(leafId: string): WorkspaceTarget | undefined {
  if (leafId === 'book-home') return { active: 'book-home' }
  if (leafId === 'preparation') return { active: 'preparation' }
  return workspaceNavigationLeaves.find((leaf) => leaf.id === leafId)?.target
}

function targetMatchesLocation(target: WorkspaceTarget, location: WorkspaceLocation): boolean {
  return Object.entries(target).every(([key, value]) => location[key as keyof WorkspaceLocation] === value)
}

export function leafForLocation(location: WorkspaceLocation): WorkspaceNavigationLeaf | undefined {
  if (location.active === 'settings') return undefined
  const exact = workspaceNavigationLeaves.find((leaf) => targetMatchesLocation(leaf.target, location))
  if (exact) return exact

  if (location.active === 'outline' && ['plannedChapter', 'recovery'].includes(location.outlineMode || '')) {
    return workspaceNavigationLeaves.find((leaf) => leaf.id === 'chapter-outline')
  }
  if (location.active === 'preparation' && location.preparationMode === 'skeleton') {
    return workspaceNavigationLeaves.find((leaf) => leaf.id === 'chapter-outline')
  }
  if (location.active === 'preparation' && location.preparationMode === 'continuation') {
    return workspaceNavigationLeaves.find((leaf) => leaf.id === 'preparation')
  }
  return workspaceNavigationLeaves.find((leaf) => leaf.target.active === location.active)
}

export function groupForLocation(location: WorkspaceLocation): WorkspaceNavigationGroup {
  if (location.active === 'settings') {
    return workspaceNavigationTree.find((group) => group.id === 'settings')!
  }
  if (location.active === 'preparation') {
    return workspaceNavigationTree.find((group) => group.id === 'planning')!
  }
  return parentForLeaf(leafForLocation(location)?.id || '') || workspaceNavigationTree.find(group => group.id === 'definition')!
}

/** Presentation level only; document selection remains owned by the guarded workspace. */
export function workspaceListForLeaf(leaf?: string): '' | 'volume' | 'chapter' | 'manuscript' | 'sources' {
  if (leaf === 'volume-outline') return 'volume'
  if (leaf === 'chapter-outline') return 'chapter'
  // 自备资料的列表现在直接渲染在页面里，不再占用窗口导航侧栏。
  if (leaf === 'chapters') return 'manuscript'
  return ''
}
