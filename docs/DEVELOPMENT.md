# 开发与验证指南

源码开发使用 **Node.js 24 LTS + npm**（运行全量测试另需 **Python 3.10+** 标准库，CI 使用 3.12，无需下载大模型权重）。根目录 [README.md](../README.md#快速开始) 列出了共享契约与插件包的构建顺序；请先构建共享包，再运行桌面工程或测试。

桌面集成测试会导入 `services/plugin-marketplace/dist`。即使不在本地单独启动市场服务，运行桌面类型检查、测试或打包前，也需先在 `services/plugin-marketplace` 执行 `npm ci` 与 `npm run build`。

在仓库根目录执行 `node scripts/ci.mjs all` 可一键顺序完成所有子包的依赖安装、构建、类型检查、架构边界检查与全量测试；`node scripts/ci.mjs install` 仅安装并构建共享包，`node scripts/ci.mjs check` 在已安装依赖的前提下执行全部检查。

## 常用命令

| 目录 | 命令 | 用途 |
| --- | --- | --- |
| `desktop` | `npm run desktop:dev` | 启动桌面端开发热重载工作台 |
| `desktop` | `npm run typecheck` | TypeScript 主进程、preload、契约与测试类型检查 |
| `desktop` | `npm run typecheck:vue` | Vue SFC 模板与脚本严格类型检查 |
| `desktop` | `npm run check:architecture` | 跨层导入、模块权限边界与运行时循环依赖检查 |
| `desktop` | `npm run test:desktop` | 运行全部自动发现的单元与集成测试 |
| `desktop` | `npm run desktop:build` | 构建 `out/main`、`out/preload` 与 `out/renderer` |
| `desktop` | `npm run desktop:dist` | 打包 Windows x64 NSIS 安装程序 |
| `web` | `npm run typecheck` / `npm test` / `npm run build` | 在线版前端检查与构建 |
| `services/hosted-app` | `npm run typecheck` / `npm test` / `npm run build` | 在线托管后端检查与构建 |
| `services/plugin-marketplace` | `npm run typecheck` / `npm test` / `npm run build` | 可选写作插件分发服务检查与构建 |

在 `desktop/` 下执行 `node scripts/test-desktop.mjs --list` 可列出所有被测试运行器发现的 `.test.ts` 文件。

## 示例作品与隔离原则

- **内置示例小说**：仓库在 [`examples/潮声灯塔`](../examples/README.md) 下提供了一部完整的原创 V3 示例小说《潮声灯塔》。本地手工验证时建议先复制一份到临时目录再导入，避免弄脏 Git 工作树。
- **不干扰正在运行的窗口**：若开发机已有正在运行的桌面窗口，请勿强杀既有进程或直接覆盖正在使用的配置；必要时使用 `npx electron-vite build --outDir out-release-check` 输出到独立目录，并以 `LANJIAN_HEADLESS_AUDIT=1` 运行无头自动化验收。
- **双路径完全隔离**：所有 Electron 自动化检查必须**同时**将 `LANJIAN_USER_DATA_PATH` 与 `LANJIAN_GLOBAL_MODEL_DATA_PATH` 指向独立临时目录，并使用合成数据或 `examples/潮声灯塔` 副本；绝不读取或复制开发机真实用户配置与真实 API 密钥。

## 干净发布树与隐私红线

公开仓库仅包含经审计的产品源码、测试、许可说明与原创合成示例小说 `examples/潮声灯塔`：
- 严禁将私人小说稿件、本机书库迁移脚本、个人用户名路径、API Key、测试运行临时目录或内部会话日志提交至公开仓库。
- 提交与发布前需核对 `git status`、`git diff` 与敏感信息扫描结果；发版打标与安装包校验流程详见 [发布流程](RELEASE.md)。
