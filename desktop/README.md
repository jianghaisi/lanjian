# 岚笺桌面工程 / Lanjian Desktop (`desktop/`)

Electron + Vue 3 + TypeScript 本地优先长篇小说创作工作台工程。主进程领域服务、受限 preload 桥接、VS Code × Astryx 单窗口 `.md` 渲染层与跨进程强校验契约在此统一构建。

- [中文项目主文档](../README.md) / [English Overview](../README.en.md)
- [内置示例小说《潮声灯塔》](../examples/README.md)
- [工程目录与模块职责](../docs/PROJECT-STRUCTURE.md)
- [开发、隔离验证与构建指南](../docs/DEVELOPMENT.md)
- [第三方开源许可说明](licenses/THIRD-PARTY-NOTICES.md)

## 快速启动

先按根目录 `README.md` 构建 `packages/*` 与 `services/plugin-marketplace`，随后在 `desktop/` 执行：

```powershell
npm ci
npm run desktop:dev
```

常用质量检查命令：

```powershell
npm run typecheck
npm run typecheck:vue
npm run check:architecture
npm run test:desktop
npm run desktop:build
```

`out/` 为构建产物目录。执行自动化冒烟或截图检查时，请通过 `LANJIAN_HEADLESS_AUDIT=1` 并显式将 `LANJIAN_USER_DATA_PATH` 与 `LANJIAN_GLOBAL_MODEL_DATA_PATH` 指向独立临时目录，切勿干扰正在运行的创作窗口或覆盖真实用户配置。
