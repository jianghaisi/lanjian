#!/usr/bin/env node
/**
 * Type-check the Vue layer with vue-tsc.
 *
 * The project compiles with TypeScript 7 (the native port), which no longer exposes the classic
 * compiler API (`createProgram`, `createLanguageService`) that vue-tsc patches. Instead of pinning
 * the whole repo to TypeScript 5, this wrapper points vue-tsc at the `typescript5` alias — `run()`
 * accepts an explicit tsc path — so `npm run typecheck` keeps using the native compiler unchanged.
 *
 * Usage: node scripts/typecheck-vue.mjs --noEmit -p tsconfig.json
 */
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
require('vue-tsc/index.js').run(require.resolve('typescript5/lib/tsc'))
