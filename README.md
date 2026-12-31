<p align="center"><img src="docs/assets/logo.svg" width="96" alt="岚笺 Logo"></p>

<h1 align="center">岚笺 · Lanjian</h1>
<p align="center">面向长篇网文与类型小说创作的本地优先 <code>.md</code> 桌面工作台。</p>
<p align="center">
<a href="https://github.com/jianghaisi/lanjian/stargazers"><img alt="Stars" src="https://img.shields.io/github/stars/jianghaisi/lanjian?style=flat-square"></a>
<a href="https://github.com/jianghaisi/lanjian/forks"><img alt="Forks" src="https://img.shields.io/github/forks/jianghaisi/lanjian?style=flat-square"></a>
<a href="LICENSE"><img alt="源码 MIT" src="https://img.shields.io/badge/code-MIT-356653?style=flat-square"></a>
<a href="https://github.com/jianghaisi/lanjian/actions/workflows/ci.yml"><img alt="Build" src="https://img.shields.io/github/actions/workflow/status/jianghaisi/lanjian/ci.yml?branch=main&style=flat-square"></a>
<a href="https://lanjian.jiangai.space/"><img alt="在线试用" src="https://img.shields.io/badge/在线试用-立即打开-d89b38?style=flat-square"></a>
</p>
<p align="center"><a href="https://github.com/jianghaisi/lanjian/releases/latest"><strong>下载 Windows 安装包 (v0.2.0) ↗</strong></a> · <a href="examples/README.md"><strong>内置示例小说《潮声灯塔》 ↗</strong></a> · <a href="https://lanjian.jiangai.space/"><strong>在线试用 ↗</strong></a> · <a href="README.en.md">English</a></p>

岚笺（Lanjian）是一款**本地优先（Local-First）**的长篇小说创作工作台。它将作品定义、人物与世界设定、灵感素材、总纲、分卷卷纲、详细章纲（含章节纪事计划）与章节正文统一组织在单窗口 VS Code × Astryx 风格的 `.md` 资源管理器与双轨 SQLite 版本库中：既可以完全离线、零密钥纯粹手写，也可以接入云端或本机大模型与 `.md` 创作 Agent 协同推敲，所有 AI 候选与审校建议均由作者最终拍板。

## 赞助商

| 合作伙伴 | 介绍 |
| --- | --- |
| [<img src="docs/assets/fastaitoken.png" width="48" height="48" alt="FastAIToken Logo">](https://www.fastaitoken.com/register?aff=YD326MA7UYAU)<br>**[FastAIToken](https://www.fastaitoken.com/register?aff=YD326MA7UYAU)**<br>AI API 聚合平台 | 感谢 FastAIToken 对岚笺的支持！FastAIToken 面向开发者提供 AI API 聚合服务，可用于接入 OpenAI、Claude、Gemini 等模型（已在岚笺 API 服务商预设中内置一键接入）。**[通过岚笺邀请链接注册 ↗](https://www.fastaitoken.com/register?aff=YD326MA7UYAU)** |

*赞助推广 · 模型、渠道与价格以平台说明为准；第三方充值不计入岚笺站内积分。*

## 实际界面预览

<p align="center">
  <img src="docs/assets/v3-workbench-split.png" alt="岚笺 V3 单窗口 .md 创作工作台：左侧分卷资源管理器、中央正文与详细章纲双栏分屏对照、右侧 .md 创作 Agent" width="100%">
  <br>
  <sub>V3 单窗口 <code>.md</code> 创作工作台（示例作品《潮声灯塔》：左侧分卷目录树 + 中央正文/章纲双栏对照 + 右侧 <code>.md</code> 创作 Agent）</sub>
</p>

| 本地作品书架与继续创作 | 起点 25 大类 · 267 流派作品定义 |
| --- | --- |
| ![本地作品书架](docs/assets/v3-bookshelf.png) | ![起点 25 大类作品定义](docs/assets/v3-genre-definition.png) |
| **Magpie 风格 API 服务商池与一键预设** | **Astryx 深色主题与分环节模型路由** |
| ![Magpie API 服务商池](docs/assets/v3-magpie-providers.png) | ![Astryx 深色主题模型路由](docs/assets/v3-dark-routing.png) |

<sub>全部截图均为岚笺 <code>0.2.0</code> 真实桌面端运行画面（隔离配置与示例书库），详见 <a href="docs/assets/README.md">截图说明</a>。</sub>

## 核心特性（V3 单窗口 `.md` 工作台）

### 1. VS Code × Astryx 单窗口 `.md` 双轨创作体验
- **`1:1` 作品 `.md` 资源管理器**：左侧树清晰呈现 `作品定义`、`设定/`（世界观、人物设定、境界与力量、金手指与系统模板、伏笔与关系）、`素材/`（灵感便签、自备资料、联网采风）、`总纲.md`、`卷纲/`、`章纲/` 与 `正文/`。
- **多标签与左右双栏分屏对照**：支持 `Ctrl` 点击或右键在右侧分屏并排打开任意章纲、设定与正文，标签栏一键互跳「打开章纲 ↔ 打开正文」。
- **SQLite 权威 + 磁盘可读 Markdown 实时镜像**：底层由 `.webnovel/workspace.sqlite` 保障修订历史、并发防覆盖与实体关系，同时实时同步标准分卷 `.md` 文件，随时可用外部编辑器查阅或归档备份。

### 2. 起点中文网全量男频 / 女频题材库（25 大类 · 267 细分流派）
- 完整内置 **男频 15 大类**（玄幻、奇幻、武侠、仙侠、都市、现实、军事、历史、游戏、体育、科幻、诸天无限、悬疑、轻小说、短篇）与 **女频 10 大类**（古代言情、仙侠奇缘、现代言情、浪漫青春、玄幻言情、悬疑推理、科幻空间、游戏竞技、衍生同人、现实生活）共 **267 个细分流派**。
- 每个大类配备专属四阶段（总纲 / 卷纲 / 章纲 / 正文）网文节奏基线，可在「作品定义」、「灵感库」及「设置 → 题材提示词工坊」随时按频道切换。
- **极简留空即无**：写无金手指、无系统面板或无修炼境界的都市日常、现实悬疑、历史小说时，直接将 `设定/金手指与系统模板.md` 或 `设定/境界与力量.md` 留空即可，无需任何繁琐开关，AI 上下文会自动禁止臆造超凡系统。

### 3. 作者主导的扁平逐层创作与按需审校
- **无臃肿骨架卡点**：总纲、卷名、详细卷纲、详细章纲和正文均由作者按需主动点击生成；按 `BookProfile.chaptersPerVolume` 逐卷生成详细章纲，并在同一次响应中产出该章四要素纪事计划。
- **按需正文检查**：点击「检查正文」时，模型结合当前正文、对应章纲与纪事计划、设定及必要前文，给出附原句引用的矛盾、遗漏与计划偏差提示；绝不自动改写正文，亦不阻塞继续写作。
- **右侧 `.md` 创作 Agent**：支持 `@` 引用任意项目 `.md` 文档、`/` 快捷创作指令，以及 **Agent 读写 / Plan 规划 / Ask 问答** 三种协同模式。

### 4. Magpie 风格 API 服务商池、插件市场与在线模型商店
- **统一四级排版设置中心**：全设置面板统一 `16px / 14px / 13px / 12px` 四级无衬线排版体系与明暗多主题配色（Astryx 浅色/深色、清昼、宣纸、墨夜等 18 套配色）。
- **Magpie 风格 API 服务商池与一键预设**：内置 **DeepSeek、硅基流动 SiliconFlow、OpenRouter、Google Gemini、Anthropic Claude、OpenAI、Kimi、智谱 GLM、阿里百炼 Qwen、火山方舟豆包、MiniMax、FastAIToken、Ollama 本地、LM Studio 本地** 一键预设，自动填充协议与 Base URL，粘贴密钥即可拉取模型列表、连通探测，并支持全书统一路由或按「总纲 / 章纲 / 正文 / 审校」分环节水平绑定。
- **写作插件市场与 GGUF 在线模型商店**：内置官方故事规划与审校插件包，支持远程插件源检索安装，以及 GGUF 本地离线推理模型目录在线热更新与国内外镜像源切换。

### 5. Open-Skydive 语音操控与双通道标准 MCP Server
- 全项目能力统一收敛为 **`LanjianToolBus`**，对覆盖非空稿件、删除章节等高风险操作实施 **Tier 2 待确认安全门禁**。
- 支持快捷键唤起语音助手实时操控导航、分屏、建章与审校，并原生暴露本地 **HTTP MCP** 与 **`stdio` MCP** 双通道，供 Claude Code、Cursor、Codex、Antigravity 等外部 AI 客户端安全读写协同。

## 从岚笺沉淀的设计 Skill

在开发岚笺的过程中，围绕界面改造、风格把控与动效迭代沉淀的经验已整理为 **[Design Style Library · 由人把控方向的设计 Skill](https://github.com/jianghaisi/lanjian-arknights-ui)**，支持风格选择、完整设计稿与现有项目 UI 改造，方向与取舍始终由使用者决定。

**[查看设计 Skill、安装方式与生成效果 →](https://github.com/jianghaisi/lanjian-arknights-ui#readme)**

## 立即体验内置示例小说《潮声灯塔》

仓库 [`examples/潮声灯塔`](examples/README.md) 内置了一部开箱即用的原创海港悬疑示例小说 **《潮声灯塔》**（无私人数据）：
- 包含完整的 `总纲.md`、两卷 `卷纲/`、第一卷 3 章详细 `章纲/`、前 2 章精写 `正文/`（第 3 章待续写）、世界书人物/地点/信物档案、伏笔与灵感便签；
- 启动岚笺后在书架点击 **「导入已有作品」** 并选择 `examples/潮声灯塔` 即可零配置浏览与续写。详见 [示例小说说明](examples/README.md)。

## 创作流程与架构

~~~mermaid
flowchart LR
  A["作品定义与灵感素材"] --> B["世界观与人物设定 (.md)"]
  B --> C["总纲.md"]
  C --> D["分卷卷纲"]
  D --> E["详细章纲 + 本章纪事计划"]
  E --> F["章节正文创作 / AI 候选"]
  F --> G["作者按需检查正文与定稿"]
~~~

~~~mermaid
flowchart TB
  UI["Vue 3 单窗口 .md 工作台"] --> Bridge["受限类型化 Preload 桥接"]
  MCP["外部 MCP 客户端 / Skydive 语音"] --> Bus["LanjianToolBus (分级安全门禁)"]
  Bridge --> Main["Electron 主进程与领域服务"]
  Bus --> Main
  Main --> Local["SQLite 权威库 + 可读 Markdown 镜像"]
  Main --> Model["Magpie 服务商池 / 本地 GGUF 推理"]
~~~

## 技术栈

| 部分 | 技术 |
| --- | --- |
| 桌面工作台 | Electron、Vue 3、TypeScript、electron-vite |
| 编辑器与界面 | CodeMirror 6、统一 CSS 变量主题引擎、线性 SVG 图标体系 |
| 本地存储与安全 | SQLite (`node:sqlite` WAL) + `1:1` Markdown 镜像、操作系统加密凭据存储 |
| 扩展与协议 | QuickJS 沙箱写作插件、标准 MCP Server (HTTP + `stdio`)、OpenAI 兼容语音引擎 |
| 在线版（可选托管） | Vue / Vite、Fastify、Better Auth、Node.js 24 |
| 交付与质量门禁 | electron-builder、Windows NSIS、架构边界静态检查、GitHub Actions |

## 快速开始

### 1. 下载安装（普通创作者）

1. 前往 [GitHub Releases](https://github.com/jianghaisi/lanjian/releases/latest) 下载最新 Windows x64 安装包（`Lanjian-0.2.0-Setup-x64.exe`）。
2. 安装并启动后，可直接新建作品，或导入本仓库的 [`examples/潮声灯塔`](examples/README.md) 体验。
3. 无需配置 API Key 即可完整使用本地 `.md` 编辑、分屏对照、历史版本与备份；需要 AI 辅助时，打开 **「设置 → API 接口」** 点选厂商预设粘贴密钥即可。

可通过 PowerShell 校验安装包 SHA-256 并与 Release 中的 `SHA256SUMS.txt` 核对：

~~~powershell
Get-FileHash .\Lanjian-0.2.0-Setup-x64.exe -Algorithm SHA256
~~~

### 2. 从源码运行（开发者）

源码开发建议使用 **Node.js 24 LTS + npm**（运行全量测试另需 **Python 3.10+** 标准库，无需下载大模型权重）：

~~~powershell
git clone https://github.com/jianghaisi/lanjian.git
cd lanjian

# 1. 安装并构建共享契约与插件包
npm --prefix packages/hosted-contracts ci
npm --prefix packages/hosted-contracts run build
npm --prefix packages/writing-plugin-contracts ci
npm --prefix packages/writing-plugin-contracts run build
npm --prefix packages/writing-plugin-package ci
npm --prefix packages/writing-plugin-package run build
npm --prefix services/plugin-marketplace ci
npm --prefix services/plugin-marketplace run build

# 2. 安装并启动桌面工作台
npm --prefix desktop ci
npm --prefix desktop run desktop:dev
~~~

### 3. 类型、架构、测试与打包检查

~~~powershell
npm --prefix desktop run typecheck
npm --prefix desktop run typecheck:vue
npm --prefix desktop run check:architecture
npm --prefix desktop run test:desktop
npm --prefix desktop run desktop:build
npm --prefix desktop run desktop:dist
~~~

或者在仓库根目录直接运行全栈 CI 脚本：`node scripts/ci.mjs all`。详细隔离验证规范见 [开发与验证指南](docs/DEVELOPMENT.md)。

## 环境变量与模型配置

**桌面端用户直接在图形界面「设置 → API 接口」配置即可，无需编写 `.env` 文件。** 请勿将任何真实 API Key 或私人书稿提交进代码仓库。

| 变量 | 用途 |
| --- | --- |
| `LANJIAN_USER_DATA_PATH` | 显式指定独立桌面配置目录（用于自动化测试与隔离验证） |
| `LANJIAN_GLOBAL_MODEL_DATA_PATH` | 隔离全局模型服务商配置与加密凭据根目录（测试必须单独指定） |
| `LANJIAN_HEADLESS_AUDIT` | 设为 `1` 时以无头离屏模式启动 Electron 供自动化测试或截图验收 |
| `LANJIAN_TEST_PYTHON` | 多 Python 环境下显式指定测试用 Python 解释器路径 |
| `LANJIAN_WEB_BASE` / `LANJIAN_PUBLIC_ORIGIN` | 可选在线托管版静态前缀与 HTTPS Origin（见 [部署指南](docs/DEPLOYMENT.md)） |
| `LANJIAN_DATA_DIR` / `LANJIAN_MASTER_KEY_FILE` | 可选在线托管版数据目录与主密钥路径 |

## 在线试用与自托管

**[打开在线试用](https://lanjian.jiangai.space/)** · [进入工作区](https://lanjian.jiangai.space/app)

| 维度 | 桌面版（主推） | 在线托管版 |
| --- | --- | --- |
| **作品存储** | 作者自选本地目录（SQLite + 可读 `.md` 镜像） | 登录账号的服务器隔离私有书库 |
| **模型接入** | Magpie 服务商池自配密钥 + 本地 GGUF 离线推理 | 站点管理员开放的模型与积分规则 |
| **无密钥体验** | 完整本地手工写作、分屏对照、导入导出与备份 | 公开示例作品只读浏览 |
| **本地原生能力** | 本地文件镜像、MCP Server、Skydive 语音、离线模型下载 | 浏览器沙箱权限内功能 |

自托管部署说明见 [部署指南](docs/DEPLOYMENT.md) 与 [托管运维说明](docs/HOSTED-DEPLOYMENT.md)。

## 项目结构

~~~text
desktop/                       Electron + Vue 3 + TypeScript 桌面工作台
  src/main/                    主进程领域服务、SQLite/Markdown 双轨存储、ToolBus 与 MCP
  src/preload/                 命名受限的安全桥接层
  src/renderer/                VS Code × Astryx 单窗口界面、Magpie API 设置与编辑器
  src/contracts/               跨进程 DTO、IPC 参数/返回值校验与起点 25 大类题材契约
  tests/                       单元、集成与隔离 Electron 冒烟测试
examples/                      随仓分发的原创示例小说
  潮声灯塔/                    即开即用的 V3 标准示例作品（SQLite + 可读 .md 镜像）
packages/                      跨端与写作插件共享契约及官方插件包
web/                           浏览器前端与官网界面
services/hosted-app/           可选在线托管后端服务
services/plugin-marketplace/   可选写作插件注册表与分发服务
docs/                          架构、数据权威、开发、部署与发布文档
scripts/ci.mjs                 全仓库统一安装、构建与分片测试入口
~~~

## 贡献与反馈

欢迎提交可复现的 Issue、文档改进或经过测试的 Pull Request（请勿在 Issue 或 PR 中附带真实 API Key 或私人书稿）。提交前请阅读 [CONTRIBUTING.md](CONTRIBUTING.md)、[产品基线](docs/PRODUCT-BASELINE.md) 与 [后续更新计划](docs/PRODUCT-ROADMAP.md)。

## 友情链接

[LINUX DO](https://linux.do/) —— 一个有温度的社区，欢迎交流

## License

项目原创**源码**采用 [MIT License](LICENSE)。第三方依赖及字体、音效、图像等非代码资源适用各自的许可条款，详见 [资源许可边界](ASSETS.md)、[桌面第三方说明](desktop/licenses/THIRD-PARTY-NOTICES.md) 与 [网页第三方说明](web/THIRD-PARTY-NOTICES.md)。
