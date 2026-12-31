# Frontend Quality Guidelines & Executable Contracts

> Concrete styling, typography, and component test-sandbox contracts enforced across the desktop renderer.

---

## Scenario 1: Settings Center 4-Level Typography & Token Scale

### 1. Scope / Trigger
- Trigger: Adding or editing any settings panel, subcard, or teleported popover mounted from `desktop/src/renderer/app/components/SettingsWorkbench.vue`.

### 2. Signatures & Authoritative CSS Scope
- Root scope: `.vsc-settings-workbench` in `desktop/src/renderer/assets/astryx-vscode-workbench.css`
- Teleported model selector scope: `.model-catalog-panel` in `desktop/src/renderer/features/models/components/ModelCatalogPicker.vue`

### 3. Contracts (Typography & Control Metrics)
- **Font Family**: `var(--sans)` across all headings, labels, descriptions, inputs, selects, and buttons; `var(--vsc-mono, var(--mono))` strictly for URLs, model IDs, and code/JSON blocks. Zero `var(--serif)` overrides inside settings.
- **4-Level Font Sizes**:
  - `L1` (`--settings-title-size: 1rem` / `16px`, weight `600`): `.vsc-pane-breadcrumb h2`
  - `L2` (`--form-heading: 0.875rem` / `14px`, weight `600`): Top-level card `h3` and `.settings-page-section > header b`
  - `L3` (`--form-text: 0.8125rem` / `13px`, weight `400–600`): Setting row `b`, field `label`, sub-section `h4`, and all form inputs/selects/buttons
  - `L4` (`--form-help: 0.75rem` / `12px`, weight `400–500`): Helper copy (`small`, `p`), status pills/badges, and left TOC items
- **Control Geometry**: `--form-control-height: 2rem` (`32px`), `--form-control-compact: 1.75rem` (`28px`), `--radius-panel: 0.375rem` (`6px`), `--radius-control: 0.25rem` (`4px`).

### 4. Validation & Error Matrix
- Hardcoded `font-size: <N>px` or `font: ... <N>px` in `<style>` of `SettingsWorkbench.vue`, `SoundPreferences.vue`, `WritingPluginSettings.vue`, `ModelConnectionsSettings.vue` -> Fails `settings-scale.test.ts`.
- Hardcoded `(min-)?(block-size|height): <N>px` on `select|input|button|textarea` -> Fails `settings-scale.test.ts`.
- Hardcoded `border-radius: <N>px` (other than `999px`) -> Fails `settings-scale.test.ts`.
- Hardcoded `#hex` colour in tokenized settings panels -> Fails `settings-palette.test.ts`.
- Missing `settings-card` class on a settings module root element -> Fails `settings-cards.test.ts`.

### 5. Good / Base / Bad Cases
- **Good**: `font: 600 var(--form-heading, 0.875rem) / 1.4 var(--sans); min-height: var(--form-control-height, 2rem); border-radius: var(--radius-panel);`
- **Base**: Teleported `<Teleport to="body">` popovers explicitly redeclare `--form-heading`, `--form-text`, `--form-help`, `--form-control-height`, `--radius-panel` on their root panel class so they do not fall back to global `20px` / `38px` / `2px` defaults in `narrative-tokens.css`.
- **Bad**: Using `0.65rem` (`10.4px`), `9px`, `22px`, `var(--serif)`, or `#fff` inside a settings component.

### 6. Tests Required
- `desktop/tests/unit/app/settings-scale.test.ts`
- `desktop/tests/unit/app/settings-cards.test.ts`
- `desktop/tests/unit/app/settings-palette.test.ts`
- `desktop/tests/unit/app/settings-typography-and-magpie.test.ts`

### 7. Wrong vs Correct
#### Wrong
```css
.connection-form-heading h4 { font: 700 22px/1.5 var(--serif); }
.preset-chip { height: 28px; border-radius: 6px; color: #333; }
```
#### Correct
```css
.connection-form-heading h4 { font: 600 var(--form-text, 0.8125rem) / 1.4 var(--sans); }
.preset-chip { min-height: 1.75rem; border-radius: var(--radius-panel); color: var(--color-ink); }
```

---

## Scenario 2: Model Settings & Routing SFC Compilation Sandbox Contract

### 1. Scope / Trigger
- Trigger: Modifying `ModelConnectionsSettings.vue`, `ModelRoutingForm.vue`, `ModelCatalogPicker.vue`, or `ModelParameterEditor.vue`.

### 2. Signatures & Harness Mechanism
- `desktop/tests/unit/models/model-settings-feedback.test.ts`
- `desktop/tests/unit/models/model-routing-undo.test.ts`
- `desktop/tests/unit/models/model-parameter-input.test.ts`
- These tests compile real Vue `<script setup lang="ts">` blocks via `@vue/compiler-sfc` + `transformWithEsbuild`, rewrite specific known `import` lines with regexes, and execute the resulting script inside `new Function(...)`.

### 3. Contracts
- Runtime imports in `ModelConnectionsSettings.vue` and `ModelRoutingForm.vue` must stay within the regex-rewritten allowlist (`vue`, `book-model-settings`, `model-connections-state`, `model-quick-setup`, `local-model-contracts`, `generation-parameters`, `model-catalog`, `model-catalog-session`, `model-rule-registry`, `model-connections`, `Archive*`, `Model*`), or the test harness regexes must be updated in lockstep. Prefer inline linear `<svg>` icons and self-contained typed constants (such as `VENDOR_PRESETS`).
- Required DOM hooks & copy: `:data-model-slot="slot"`, `把统一选择复制到四项任务`, `撤销这次切换`, `撤销参数模式调整`, `撤销这项参数调整`, `此项恢复自动`, and `:data-budget-task`.

### 4. Validation & Error Matrix
- Unrecognized runtime `import` in `ModelConnectionsSettings.vue` -> `SyntaxError: Cannot use import statement outside a module` in `model-settings-feedback.test.ts`.
- Renaming undo or copy action labels in `ModelRoutingForm.vue` / `ModelParameterEditor.vue` -> `AssertionError: missing button` in `model-routing-undo.test.ts`.

### 5. Good / Base / Bad Cases
- **Good**: Self-contained `VENDOR_PRESETS` constant + inline `<svg>` in `ModelConnectionsSettings.vue`.
- **Base**: Type-only imports (`import type { ... }`) are erased by `esbuild` and safe.
- **Bad**: Importing a new icon component in `ModelConnectionsSettings.vue` without checking `model-settings-feedback.test.ts`.

### 6. Tests Required
- `npx --prefix desktop tsx --test desktop/tests/unit/models/*.test.ts`

### 7. Wrong vs Correct
#### Wrong
```ts
import WorkbenchIcon from '../../../ui/WorkbenchIcon.vue' // breaks regex loader in model-settings-feedback.test.ts
```
#### Correct
```html
<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
  <path d="M8 3v10M3 8h10" stroke-linecap="round" />
</svg>
```
