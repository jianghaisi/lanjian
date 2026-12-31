/**
 * Make the app-level directive visible to the language service.
 *
 * `assist-field` is registered in `main.js` through `createApp(...).directive(...)`, which the type
 * checker cannot see, so every inline `v-assist-field="{ read: ..., write: value => ... }"` in a
 * template lost its contextual type and reported an implicit `any`. Declaring the global directive
 * here restores the `FieldBinding` type for those bindings.
 */
import type { assistFieldDirective } from '../features/assistant/services/assistant-field-registry'

declare module 'vue' {
  interface GlobalDirectives {
    vAssistField: typeof assistFieldDirective
  }
}
