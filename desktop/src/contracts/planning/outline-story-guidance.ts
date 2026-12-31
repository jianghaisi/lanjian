export const outlineNamePolicyVersion = 'clear-references-v2'

export const outlineNameGuidance = `【大纲人物指代｜${outlineNamePolicyVersion}】
总纲、卷纲、章节安排、章纲和可见人物名单中的已命名人物首次出现时使用本书完整规范姓名；后文允许自然使用他、她、自己、昵称等指代，只要结合相邻语句能明确判断行动者与所指人物。多人同场、跨段落或换行动者时如有歧义，写清完整姓名。关键对白可转为间接叙述，保留意思、反应和后果。
姓名依据来自当前作品正式人物、作者确认别名、已采用父级及作者明确资料；名单不完整不表示父级已有人物是外来角色。只有具体指代无法确定或简称可能指向多人时，提出逐字问题和缺少的依据，不猜名字。不为没有姓名的店员、老师等配角编造姓名。
此规则检查人读故事和人物身份；内部ID、执行类别、历史引文、批注原句和差异删除侧不改。固定作品题名与正常词语不因包含人称字而违规。正文与正文对白允许自然人称；禁止全局替换代词。`

/** One story, progressively unfolded. Shared by generation, revision and writing help. */
export const outlineStoryMethod = `先规划故事，再组织文档。总纲扩写成卷纲，卷纲扩写成章纲，章纲扩写成正文：下一级补足上一级中人物的行动、回应、过程和结果，保持同一事件、时间与关系。
先想清楚从开始到结束发生了什么、人物为何这样选择、选择造成什么结果、结果为何引出下一件事，再写连贯故事。不要先搭目标、推进、边界、回收等字段填句子。
给作者和编辑读的故事主体用自然段，明确谁在眼前处境中做了什么，别人怎样回应，事情与关系怎样变化。每句话都应有来源和作用：建立必要处境、说明动机、呈现行动或回应、造成结果、连接后事，或为眼前场景提供有作用的人物反应与笑点；删去不改变理解的空话和重复。
人物设定、世界规则、叙事风格、禁忌、锁定状态由共用上下文读取，不重复印在每卷每章。内部约束、元数据和检查意见与故事主体分开，不能替代剧情；不出现需查表才懂的E01/P03等代号。
不擅自改变已批准设定、定稿或重要情节。展开遇到上级缺口，具体说明缺什么、影响哪里及修正理由，先修正上级并同步受影响下级候选，不在下级偷偷发明重要事实。
按实际事件、场景和节奏分章。预计章数是参考，不为凑数拆一句小事；作者明确要求固定数量时须遵守，若冲突则提出有理由的调整建议。避免同一误会重演、人物关系归零和没有变化的结尾。
${outlineNameGuidance}`

export const outlineLevelGuidance = {
  total: '总纲按发展顺序讲清全书起因、相遇、矛盾产生与发展、关键转折及结局。把人物经历连入现实主线；开放结尾也交代结束时处境和关系。陌生读者只读它就能理解完整故事，不是人物介绍或阶段概念清单。',
  volume: '卷纲展开总纲对应的一段：承接前卷结果，具体讲主要事件如何发生、人物选择与回应如何推动冲突和关系变化，讲到本卷阶段结果，以及该结果为何引出下一卷。不能用本卷推进一句话或章节列表代替。',
  chapter: '章纲保留章号、标题与所属卷，主体按实际发生顺序写一个或几个自然段：开始处境、人物行动、其他人回应、必要场景、误会与关键对话内容、章末结果及后续缘由。比卷纲增加可据以写作的过程，但不写成完整正文。吐槽须针对眼前发生的事。',
  skeleton: '先依据已完整展开的卷故事确定章节边界，再提取轻量章节安排。每章必须有足够的事件过程和实际变化；人物与地点只取本章实际参与者。核心事件应描述行动与回应，不是推进关系等效果标签。'
} as const



export const outlineTemplates = {
  total: '# 全书总纲\n\n',
  volume: '# 第＿卷 · 卷名\n\n',
  chapter: '# 第＿章 · 章名\n所属卷：第＿卷\n\n'
} as const

/** Explicit field capabilities; ordinary prose, queries and system templates stay outside outline review. */
export const storyOutlineFieldIds: ReadonlySet<string> = new Set([
  'AppShell.totalOutline', 'AppShell.volumeOutline', 'AppShell.chapterOutline',
  'PlannedChapterEditor.title', 'PlannedChapterEditor.content', 'OutlineVolumeName.title',
  ...['title', 'summary', 'content'].map(field => `AppShell.planningDraft.totalOutline.${field}`),
  ...['worldView', 'powerSystem', 'cheatSystem'].map(field => `AppShell.planningDraft.blueprint.${field}`),
  ...['name', 'role', 'arcSeed'].map(field => `AppShell.item.${field}`),
  ...['title', 'goal', 'summary', 'ending'].map(field => `AppShell.volume.${field}`),
  ...['title', 'storyContent', 'coreEvent', 'result', 'characters', 'entryState', 'exitState', 'beats', 'allowedFacts', 'forbiddenEvents'].map(field => `AppShell.chapter.${field}`),
  ...['characters', 'event', 'result'].map(field => `ChronicleEvents.${field}`),
  ...['characters', 'event', 'result'].map(field => `AppShell.eventDraft.${field}`)
])
