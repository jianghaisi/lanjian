import { inject, provide, type InjectionKey } from 'vue'

/**
 * 工作区控制器的注入上下文。
 *
 * AppShell 创建一次 useWorkspaceController() 并 provide；从 AppShell 拆出的子组件用
 * useWorkspace() 直接取所需的状态与动作，不再为每个子组件手写一份 scope 对象转发。
 * 控制器是纯 JS、没有导出类型，这里先按 Record<string, any> 收口，后续迁 TS 时再细化。
 */
export type WorkspaceContext = Record<string, any>

const workspaceKey: InjectionKey<WorkspaceContext> = Symbol('workspace-controller')

export function provideWorkspace(context: WorkspaceContext): WorkspaceContext {
  provide(workspaceKey, context)
  return context
}

export function useWorkspace(): WorkspaceContext {
  const context = inject(workspaceKey, null)
  if (!context) throw new Error('useWorkspace() 只能在 AppShell 内的组件中使用')
  return context
}
