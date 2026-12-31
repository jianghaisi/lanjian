import assert from 'node:assert/strict'
import test from 'node:test'
import { compileScript, parse } from '@vue/compiler-sfc'
import { readAppShellFiles } from '../../helpers/app-shell-source'

test('壳层组件模板里的字符串 ref 都绑定到 setup 中的同名 ref', async () => {
  // 从 AppShell 拆出的组件里，ref="name" 只会绑定本组件 setup 的同名变量；
  // 没从工作区上下文解构出来时，控制器拿不到元素（例如新建作品时输入框不再自动聚焦）。
  for (const file of await readAppShellFiles()) {
    const { descriptor } = parse(file.source, { filename: file.path })
    const compiled = compileScript(descriptor, { id: 'shell', inlineTemplate: true })
    const unbound = [...compiled.content.matchAll(/\bref: "([A-Za-z_$][\w$]*)"/g)].map(match => match[1])
    assert.deepEqual(unbound, [], `${file.path} 的字符串 ref 没有对应的 setup 绑定`)
  }
})

test('拆出的壳层组件从工作区上下文取值，不再逐个透传 scope', async () => {
  for (const file of await readAppShellFiles()) {
    if (file.path === 'app/AppShell.vue') {
      assert.match(file.source, /const workspace = provideWorkspace\(useWorkspaceController\(\)/)
      continue
    }
    assert.match(file.source, /const workspace = useWorkspace\(\)/, `${file.path} 应通过 useWorkspace() 读取控制器`)
    assert.doesNotMatch(file.source, /defineProps\(\{ scope/, `${file.path} 不应再接收 scope 透传`)
  }
})
