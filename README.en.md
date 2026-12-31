# Lanjian · 岚笺

[中文主文档 (Primary Documentation)](README.md) · [Sample Novel (`examples/潮声灯塔`)](examples/README.md)

A **local-first `.md` desktop writing workbench** for long-form web novels and genre fiction — combining a single-window VS Code × Astryx Markdown explorer, SQLite revision authority with real-time readable `.md` mirrors, a 25-category / 267-subgenre Qidian genre playbook system, Magpie-style API Providers Pool & task routing, GGUF local model hub, Open-Skydive voice control, and a dual-transport MCP Server.

- [Download the Windows x64 installer (`v0.2.0`)](https://github.com/jianghaisi/lanjian/releases/latest)
- [Explore the bundled V3 sample novel (`examples/潮声灯塔`)](examples/README.md)
- [Try the hosted web preview](https://lanjian.jiangai.space/)
- [Development & verification guide](docs/DEVELOPMENT.md)
- [Deployment guide](docs/DEPLOYMENT.md)
- [Contributing](CONTRIBUTING.md)

## Sponsors

| Partner | Introduction |
| --- | --- |
| [<img src="docs/assets/fastaitoken.png" width="48" height="48" alt="FastAIToken Logo">](https://www.fastaitoken.com/register?aff=YD326MA7UYAU)<br>**[FastAIToken](https://www.fastaitoken.com/register?aff=YD326MA7UYAU)**<br>AI API platform | Thank you to FastAIToken for supporting Lanjian! FastAIToken offers aggregated AI API access for developers, including OpenAI, Claude and Gemini models (built into Lanjian's one-click API vendor presets). **[Register through Lanjian’s referral link ↗](https://www.fastaitoken.com/register?aff=YD326MA7UYAU)** |

*Sponsored placement · Available models, channels and prices are determined by the provider. Third-party purchases do not add credits to Lanjian.*

## Real Workspace Preview

<p align="center">
  <img src="docs/assets/v3-workbench-split.png" alt="Lanjian V3 Single-Window .md Workbench: Volume Explorer, Split Prose/Chapter Outline Editor, and .md Writing Agent" width="100%">
  <br>
  <sub>V3 Single-Window <code>.md</code> Workbench (Sample novel <em>Tidewater Lighthouse</em>: Volume folder tree + side-by-side Prose / Chapter Outline split + right <code>.md</code> Writing Agent)</sub>
</p>

| Local Bookshelf & Continuation | 25-Category / 267-Subgenre Definition |
| --- | --- |
| ![Local Bookshelf](docs/assets/v3-bookshelf.png) | ![Qidian 25-Category Definition](docs/assets/v3-genre-definition.png) |
| **Magpie-Style API Providers Pool & Presets** | **Astryx Dark Theme & Per-Task Routing** |
| ![Magpie API Providers Pool](docs/assets/v3-magpie-providers.png) | ![Astryx Dark Model Routing](docs/assets/v3-dark-routing.png) |

## Highlights

- **Single-Window `.md` Writing Workbench**: `1:1` virtual Markdown folder tree (`作品定义`, `设定/`, `素材/`, `总纲.md`, `卷纲/`, `章纲/`, `正文/`), multi-tab & side-by-side split editor (`Chapter Outline ↔ Prose` one-click pairing), and right-hand `.md` Writing Agent (`Agent` / `Plan` / `Ask` modes with `@` file mentions).
- **Author-Driven Layered Creation**: Pure manual writing works completely offline with zero API keys. When using AI, authors trigger Total Outline, Volume Outlines, per-volume Detailed Chapter Outlines (with bundled chapter chronicle plans), Prose candidates, and non-blocking on-demand Prose Consistency Checks at their own pace.
- **Full 25-Category Qidian Genre Taxonomy**: 15 Male-Channel + 10 Female-Channel primary categories and 267 subgenres with dedicated 4-stage writing playbooks. Slice-of-life or historical books without golden fingers/systems simply leave `设定/金手指与系统模板.md` and `设定/境界与力量.md` blank.
- **Magpie-Style API Providers Pool & Unified Settings**: Clean 4-level sans-serif Settings typography (`16px / 14px / 13px / 12px`), 15 one-click provider presets (DeepSeek, SiliconFlow, OpenRouter, Google Gemini, Anthropic Claude, OpenAI, Kimi, Zhipu GLM, DashScope Qwen, Volcengine Ark, MiniMax, FastAIToken, Ollama, LM Studio), searchable model probe table, horizontal `Task → Provider / Model` routing, Plugin Marketplace, and live GGUF Model Store.
- **Open-Skydive Voice & Standard MCP Server**: Unified `LanjianToolBus` with Tier-2 confirmation gates for destructive/overwrite actions, exposed over both local HTTP MCP and `stdio` MCP for external AI clients.
- **Ready-to-Open Sample Novel**: Import [`examples/潮声灯塔`](examples/README.md) (*Tidewater Lighthouse*, an original harbor mystery novel with zero personal data) straight from the Bookshelf to explore a populated V3 workspace immediately.

## Quick Development Setup

Requires **Node.js 24 LTS + npm** (and **Python 3.10+** standard library for the full test suite; no model weights download required):

```powershell
npm --prefix packages/hosted-contracts ci && npm --prefix packages/hosted-contracts run build
npm --prefix packages/writing-plugin-contracts ci && npm --prefix packages/writing-plugin-contracts run build
npm --prefix packages/writing-plugin-package ci && npm --prefix packages/writing-plugin-package run build
npm --prefix services/plugin-marketplace ci && npm --prefix services/plugin-marketplace run build
npm --prefix desktop ci
npm --prefix desktop run desktop:dev
```

Run `node scripts/ci.mjs check` from the repository root to execute full cross-package typechecks, architecture boundary checks, unit/integration tests, and production builds.

## License

Original source code is licensed under [MIT](LICENSE). Third-party software and non-code assets retain their respective licenses; see [ASSETS.md](ASSETS.md) and [desktop/licenses/THIRD-PARTY-NOTICES.md](desktop/licenses/THIRD-PARTY-NOTICES.md).
