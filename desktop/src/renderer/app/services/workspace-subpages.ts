/** View-only subdivisions; formal routes and drafts keep their existing owners. */
export type WorkspaceSubpage = { id: string; label: string; description: string; parent: string; page: string }
export const workspaceSubpages: Record<string, WorkspaceSubpage[]> = {
 story: [
  { id: 'story-entities', label: '资料档案', description: '人物、地点、物品与世界规则', parent: 'story', page: 'entities' },
  { id: 'story-relations', label: '人物关系', description: '角色之间的联系与变化', parent: 'story', page: 'relations' },
  { id: 'story-resources', label: '资源台账', description: '物品数量与收支记录', parent: 'story', page: 'resources' }
 ],
 project: [
  { id: 'project-backup', label: '备份与恢复', description: '作品副本、自动护稿与导出', parent: 'project', page: 'backup' },
  { id: 'project-storage', label: '存储与迁移', description: '数据版本、保存方式与镜像', parent: 'project', page: 'storage' },
  { id: 'project-diagnostics', label: '诊断检查', description: '一致性能力与校验记录', parent: 'project', page: 'diagnostics' }
 ]
}
export function selectedSubpage(parent: string, pages: Record<string, string>) {
 return workspaceSubpages[parent]?.find(item => item.page === pages[parent]) || workspaceSubpages[parent]?.[0]
}
