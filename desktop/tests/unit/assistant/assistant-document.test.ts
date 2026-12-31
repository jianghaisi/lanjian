import assert from 'node:assert/strict'
import test from 'node:test'
import {renderAssistantDocument} from '../../../src/renderer/features/assistant/services/assistant-document'

test('long replies retain structure and every paragraph without clipping the end',()=>{
 const text='# 推敲线索\n\n'+ '先追问人物的选择。\n\n'.repeat(1000)+'1. 动机\n2. 代价\n\n> 保留作者判断\n\n| 人物 | 目标 |\n|---|---|\n|阿青|寻找旧信|\n\n最后一段。'
 const html=renderAssistantDocument(text)
 assert.match(html,/<h1>推敲线索<\/h1>/);assert.match(html,/<ol>/);assert.match(html,/<blockquote>/)
 assert.match(html,/role="region" aria-label="回复中的表格" tabindex="0"><table>/)
 assert.match(html,/最后一段。/);assert.equal(html.match(/先追问人物的选择/g)?.length,1000)
})
test('untrusted replies cannot execute HTML, load remote media or create navigation',()=>{
 const html=renderAssistantDocument('<script>alert(1)</script>\n<img src="https://example.test/a" onerror="alert(1)">\n\n[网页](https://example.test) [本地](file:///secret) [执行](javascript:alert%281%29) ![插图](https://example.test/image)\n\n```html\n<iframe src="file:///secret"></iframe>\n```')
 assert.doesNotMatch(html,/<(?:script|img|iframe|a|input|button)\b/i)
 assert.doesNotMatch(html,/<[^>]*\s(?:src|href|onerror)=/i)
 assert.match(html,/&lt;script&gt;/);assert.match(html,/插图/);assert.match(html,/<pre><code/)
})
