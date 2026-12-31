# 岚笺工程目录与模块结构

应用主仓库为 `lanjian/`，核心本地工作台位于 `desktop/`，随仓提供的即开即用原创示例作品位于 `examples/潮声灯塔/`。

```text
lanjian/
├─ desktop/
│  ├─ src/
│  │  ├─ main/
│  │  │  ├─ bootstrap/       应用生命周期、窗口安全策略、运行时服务装配
│  │  │  ├─ modules/         按领域划分的业务规则、应用服务、存储适配与 IPC
│  │  │  ├─ platform/        文件系统、SQLite、系统加密凭据与通用 IPC 校验包装
│  │  │  └─ core/            统一错误模型、存储端口与作品写入协调器
│  │  ├─ preload/            固定命名、强类型受限的桌面桥接层
│  │  ├─ renderer/
│  │  │  ├─ app/             VS Code × Astryx 单窗口壳层、.md 资源管理器与统一设置中心
│  │  │  ├─ features/        按业务领域组织的编辑器、Magpie 模型池、插件市场与助笔视图
│  │  │  ├─ ui/              基础通用无状态 UI 与线性 SVG 图标组件
│  │  │  └─ assets/          四级排版令牌、多主题配色表与单窗口工作台样式
│  │  └─ contracts/          跨进程 DTO、IPC 双向校验器与起点 25 大类题材契约
│  ├─ tests/
│  │  ├─ unit/               领域逻辑、契约与前端组件单测
│  │  ├─ integration/        跨模块流程、SQLite/镜像一致性与 IPC 安全边界测试
│  │  ├─ smoke/              完全隔离的 Electron 端到端场景
│  │  └─ fixtures/           合成测试数据与桩进程
│  ├─ scripts/               架构边界检查、SFC 类型检查与测试发现脚本
│  ├─ resources/             内置静态资源与官方音效/图标素材
│  ├─ licenses/              第三方开源归属声明
│  └─ electron.vite.config.ts
├─ examples/
│  ├─ README.md              示例小说导入与体验说明
│  └─ 潮声灯塔/               V3 标准原创示例作品（含 .webnovel/workspace.sqlite 与可读 .md 镜像）
├─ packages/
│  ├─ hosted-contracts/      在线托管端纯 HTTP 契约
│  ├─ writing-plugin-contracts/ 写作插件与创作策略契约（含题材策略预算校验）
│  └─ writing-plugin-package/   内置官方写作插件包与历史版本目录
├─ services/
│  ├─ hosted-app/            可选在线托管身份、私有书库与计量服务
│  └─ plugin-marketplace/    可选写作插件注册表与分发服务
├─ web/                      在线版浏览器前端与产品主页
├─ deploy/hosted/            在线托管版自托管部署与备份恢复脚本
├─ docs/                     架构、数据权威矩阵、开发、部署与发布文档
└─ scripts/ci.mjs            全仓库统一构建与分片测试流水线入口
```

## 桌面端核心业务模块（`desktop/src/main/modules/` & `renderer/features/`）

| 模块名 | 核心职责 |
| --- | --- |
| `library` | 作品书架、新建/导入/切换作品、SQLite 与可读 `.md` 镜像双轨加载、定时与手动备份恢复 |
| `worldbuilding` | 作品定义、起点男频 15 + 女频 10 全题材体系与阶段创作策略、世界观/境界/系统模板与联网采风资料 |
| `planning` | 作者按需触发的 `总纲.md`、卷名与详细 `卷纲/`、按卷生成的详细 `章纲/`（同次产出本章纪事计划） |
| `timeline` | 四要素（时间、人物、地点、事件）纪事时间线、跨连接安全只读快照与历史作品迁移 |
| `manuscript` | CodeMirror 6 章节正文 `.md` 编辑、防抖自动保存、修订历史命名回滚、分屏对照与整书导出 |
| `characters` | 人物、地点、物品、组织、世界规则档案（世界书）、实体关系网、伏笔账本与资源期初账本 |
| `world-map` | 故事地点标注、事件关联投影与沙盘视图 |
| `assistant` | 右侧 `.md` 创作 Agent（`Agent` / `Plan` / `Ask` 模式、`@` 文档引用）、流式候选与上下文预算装配 |
| `review` | 作者主动触发的正文一致性检查（结合当前正文、章纲、纪事计划、设定与前文输出带原句依据的核对建议） |
| `models` | Magpie 风格全局 API 服务商池、15 项厂商预设、连通性探测、单书/新书默认任务路由与 GGUF 在线模型商店 |
| `writing-plugins` | QuickJS 沙箱写作插件执行器、官方与远程插件市场、个人插件组合策略 |
| `mcp` / `voice` | `LanjianToolBus` 全能力工具总线（含 Tier 2 确认门禁）、双通道 MCP Server（HTTP + `stdio`）与 Open-Skydive 语音操控 |

## 关键架构约束

- **进程安全隔离**：renderer 仅通过 preload 暴露的固定命名强校验接口与主进程通信，严禁直接或间接引入 Node.js / Electron 主进程模块（由 `npm run check:architecture` 静态强制拦截）。
- **设置与视觉一致性**：设置中心统一由 `.vsc-settings-workbench` 实施四级无衬线排版刻度（`16px / 14px / 13px / 12px`）与主题色令牌驱动，禁止硬编码十六进制颜色与杂乱像素字号。
- **作品数据独立**：真实用户作品、备份与 API 密钥保存在用户自选本地目录及系统加密存储中，绝不写入应用源码树；随仓仅分发脱敏原创示例 `examples/潮声灯塔`。
