// Copyright (c) 2026 左岚. All rights reserved.
// main.js - Vue 应用入口（6 层 CSS @layer 级联 + 纯单窗口 VS Code × Meta Astryx 权威工作台层）

import { createApp } from 'vue'
import App from './AppShell.vue'
import { assistFieldDirective } from '../features/assistant/services/assistant-field-registry'

// 1. 分层导入 tokens -> base -> components -> features -> feedback
import '../assets/css-layers.css'

// 2. VS Code × Meta Astryx 纯单窗口工作台唯一顶层权威视觉层
import '../assets/astryx-vscode-workbench.css'

const app = createApp(App)
app.directive('assist-field', assistFieldDirective)
app.config.errorHandler = (error, _instance, info) => {
  console.error(`[renderer] component error at ${info}`, error)
}
window.addEventListener('unhandledrejection', event => {
  console.error('[renderer] unhandled rejection', event.reason)
})
window.addEventListener('error', event => {
  console.error('[renderer] uncaught error', event.error ?? event.message)
})
app.mount('#app')
