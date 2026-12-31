
export const libraryClient = {
  async recentChapter(path: string): Promise<number | undefined> {
    const desktop = window.novelDesktop
    if (!desktop) throw new Error('桌面客户端尚未就绪')
    const result = await desktop.projects.list()
    return result.projects.find(project => project.path === path)?.manuscript.lastEditedChapter?.id
  },
}
