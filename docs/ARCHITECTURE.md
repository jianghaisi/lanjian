# 岚笺桌面架构

本页说明岚笺 V3 桌面工作台的运行边界、跨进程数据流与安全门禁。产品业务规则见 [产品基线](PRODUCT-BASELINE.md)，各存储文件与 SQLite 权威分工见 [数据权威矩阵](DATA-AUTHORITY-MATRIX.md)。

## 进程分层与依赖方向

```mermaid
flowchart LR
  UI["renderer (Vue 3 单窗口 .md 工作台 / Magpie 设置)"] --> Bridge["preload (固定命名强类型接口)"]
  Ext["外部 MCP 客户端 / Skydive 语音"] --> Bus["main/modules/mcp & LanjianToolBus"]
  Bridge --> IPC["main/modules/*/runtime (双向参数与返回值校验)"]
  Bus --> UseCase
  Boot["main/bootstrap (生命周期与依赖注入)"] --> IPC
  IPC --> UseCase["application (领域用例与写入协调)"]
  UseCase --> Domain["domain (纯业务规则与题材策略)"]
  Adapter["adapters / platform (SQLite WAL、可读 .md 镜像、模型协议、加密凭据)"] --> Domain
  UseCase --> Port["core/ports (能力端口)"]
  Adapter -. 实现 .-> Port
  Contract["contracts (跨进程 DTO、IPC 校验、25 大类题材目录)"] -. 共享类型与纯校验 .-> UI
  Contract -. 共享类型与纯校验 .-> IPC
```

- **单一桌面工程构建**：`main`、`preload`、`renderer` 与共享 `contracts` 在同一工程内由 `electron-vite` 构建，桌面核心功能无需依赖远程业务后端。
- **单向架构门禁**：`contracts/` 纯共享层绝不反向引用 `main/`；`renderer/` 与 `preload/` 严禁经 barrel 或动态导入接触 Node 原生能力；所有业务模块不得反向导入 `bootstrap` 装配入口。每次构建与 CI 均通过 `npm run check:architecture` 验证 `violations: []`。
- **工作台状态装配**：`AppShell.vue` 承载 VS Code × Astryx 单窗口壳层（顶栏、左侧 `.md` 资源管理器、中部多标签/双栏分屏编辑区、右侧 `.md` 创作 Agent 栏、底部审校/任务面板与状态栏）；`use-workspace-controller.js` 显式连接各领域 composables 与作品切换代次，防止跨书异步竞态。

## 作者数据权威与并发安全

- **主进程独占 I/O 与凭据**：文件系统、`.webnovel/workspace.sqlite`、操作系统加密密钥（Windows DPAPI / SafeStorage）及外部模型网络请求全部由主进程托管；renderer 只提交草稿、版本号与作者意图，任何 IPC 返回值在解码层均主动拦截密钥字段回显。
- **双轨存储与并发护稿**：SQLite 作为正式修订历史、结构化实体关系与章节顺序的权威源，同时实时写出标准可读的 `总纲.md`、`卷纲/`、`章纲/`、`正文/` 等磁盘 Markdown 镜像；覆盖已有内容或外部编辑器改动均校验修订指纹，绝不静默吞稿。
- **Windows WAL 快照稳定性**：跨模块只读事件快照池通过锚定只读连接与容量管理避免 Windows 下 `.sqlite-shm` 并发打开抖动，确保多部作品高频切换稳定可靠。
- **ToolBus 与 MCP 分级门禁**：内置语音助手、命令总线与外部 HTTP/`stdio` MCP Server 共享同一 `LanjianToolBus`。只读检索、导航与草稿追加属于 Tier 1 即时执行；覆盖非空 `.md` 文档、删除作品或章节等高危动作属于 Tier 2，必须生成待确认令牌并经作者显式批准后方可落盘。

## V3 创作上下文与模型路由

- **扁平分层、作者拍板**：不设独立的“全书章节骨架”层。总纲、卷名、详细卷纲、按 `chaptersPerVolume` 逐卷生成的详细章纲（同次响应附带章节纪事计划）及章节正文均由作者主动点击生成；无需再跑一套事后“实际事件结算”才能写下一章。
- **按需正文检查**：作者点击「检查正文」时，主进程组装当前正文、相关详细章纲与纪事计划、世界设定（留空的境界/系统文档自动转化为不臆造超凡设定的边界约束）及必要前文摘要，输出带原句引用的核对建议，由作者自主决定是否采纳。
- **多协议服务商池**：模型层原生适配 OpenAI Chat Completions、OpenAI Responses、Google Gemini Native、Anthropic Messages 四大远端协议及本地 GGUF Python 推理子进程，支持全书统一路由或按「总纲 / 章纲 / 正文 / 审校」四项任务独立绑定。

## 窗口安全基线

- 生产窗口强制 `contextIsolation: true`、`nodeIntegration: false`、`sandbox: true`。
- 外部 URL 统一经主进程白名单协议校验后调用系统浏览器打开，主窗口拦截一切越界导航与未授权权限请求。
