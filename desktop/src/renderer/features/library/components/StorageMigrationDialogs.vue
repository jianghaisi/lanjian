<script setup lang="ts">
import DialogTransition from '../../../ui/DialogTransition.vue'
import StudioIcon from '../../../ui/StudioIcon.vue'
import { useWorkspace } from '../../../app/workspace-context'

/** SQLite 影子迁移、启用与工作区恢复的确认框。 */
const workspace = useWorkspace()
const {
  busy,
  closeSqliteShadowMigration,
  sqliteShadowPreview,
  sqliteShadowResult,
  confirmSqliteShadowMigration,
  closeSqliteActivation,
  sqliteActivationPreview,
  sqliteActivationResult,
  confirmSqliteActivation,
  closeWorkspaceRestore,
  workspaceRestorePreview,
  confirmWorkspaceRestore
} = workspace
</script>

<template>
<DialogTransition @escape="!busy && closeSqliteShadowMigration()">

<div v-if="sqliteShadowPreview || sqliteShadowResult" class="modal-backdrop sqlite-shadow-backdrop" @click.self="!busy && closeSqliteShadowMigration()">

  <section class="sqlite-shadow-dialog" role="dialog" aria-modal="true" aria-labelledby="sqlite-shadow-title" data-testid="sqlite-shadow-migration-dialog">

    <header><div><p class="eyebrow">项目数据 · 渐进迁移</p><h2 id="sqlite-shadow-title">{{ sqliteShadowResult ? '影子副本核对完成' : '建立 SQLite 影子副本' }}</h2><small>{{ sqliteShadowResult ? '这一步没有切换正式数据源；现在的编辑与保存方式保持不变。' : '先看清要写入什么，再决定是否建立；关闭对话框不会产生任何文件。' }}</small></div><button type="button" aria-label="关闭迁移核对" :disabled="busy" @click="closeSqliteShadowMigration"><StudioIcon name="close" :size="18"/></button></header>

    <div class="storage-confirmation-reading">

    <template v-if="sqliteShadowResult">

      <div class="shadow-success-ledger">

        <span class="shadow-success-seal" aria-hidden="true">验</span>

        <div><b>数据库与原稿逐章一致</b><p>本次写入 {{ sqliteShadowResult.insertedVersions }} 个正文版本，{{ sqliteShadowResult.unchangedVersions }} 章保持不变；数据库完整性和章节关联均已通过。</p><code>{{ sqliteShadowResult.targetRelativePath }}</code></div>

      </div>

      <div class="shadow-contract-grid success"><article><span>正式来源</span><b>仍是 Markdown / JSON</b><p>普通打开、编辑和保存尚未切换。</p></article><article><span>回退方式</span><b>可删除影子数据库</b><p>不会影响现有正文与大纲文件。</p></article><article><span>下一阶段</span><b>镜像写回与切换预演</b><p>必须再次核对后才会进入。</p></article></div>

    </template>

    <template v-else-if="sqliteShadowPreview">

      <div class="shadow-impact-strip"><div><span>扫描章节</span><b>{{ sqliteShadowPreview.chapterCount.toLocaleString() }} 章</b></div><div><span>正文总字数</span><b>{{ sqliteShadowPreview.totalWords.toLocaleString() }} 字</b></div><div><span>写入位置</span><b>作品内部</b></div></div>

      <div v-if="sqliteShadowPreview.blockers.length" class="shadow-blockers"><article v-for="blocker in sqliteShadowPreview.blockers" :key="`${blocker.code}-${blocker.message}`"><span>阻断</span><div><b>{{ blocker.code }}</b><p>{{ blocker.message }}</p></div></article></div>

      <div v-else class="shadow-contract-grid"><article><span>01</span><b>原稿不改写</b><p>Markdown、JSON、章节顺序和文件名保持原样。</p></article><article><span>02</span><b>版本只追加</b><p>相同内容不会重复，变化章节保留前一版。</p></article><article><span>03</span><b>失败即停</b><p>校验失败不会让半成品数据库接管作品。</p></article></div>

      <div class="shadow-target-path"><span>准备建立</span><code>{{ sqliteShadowPreview.targetRelativePath }}</code><small v-if="sqliteShadowPreview.expiresAt">本次核对凭证 15 分钟内有效，且仅可使用一次。</small></div>

    </template>

    </div>

    <footer><span>{{ sqliteShadowResult ? '后续正式切换仍需要独立的预览、备份和恢复验证。' : sqliteShadowPreview?.canImport ? '点击建立后会再次读取并核对原稿；核对期间若有变化会自动中止。' : '请先处理上方阻断问题；当前没有可执行的写入凭证。' }}</span><div><button class="text-action" type="button" :disabled="busy" @click="closeSqliteShadowMigration">{{ sqliteShadowResult ? '完成' : '暂不建立' }}</button><button v-if="!sqliteShadowResult" class="seal-action small" data-testid="confirm-sqlite-shadow-migration" type="button" :disabled="busy || !sqliteShadowPreview?.canImport" @click="confirmSqliteShadowMigration"><span>{{ busy ? '正在逐章核对…' : '建立并校验' }}</span><i>建</i></button></div></footer>

  </section>

</div>

</DialogTransition>

<DialogTransition @escape="!busy && closeSqliteActivation()">

<div v-if="sqliteActivationPreview || sqliteActivationResult" class="modal-backdrop sqlite-shadow-backdrop" @click.self="!busy && closeSqliteActivation()">

  <section class="sqlite-shadow-dialog" role="dialog" aria-modal="true" aria-labelledby="sqlite-activation-title" data-testid="sqlite-activation-dialog">

    <header><div><p class="eyebrow">项目数据 · 正式切换</p><h2 id="sqlite-activation-title">{{ sqliteActivationResult ? 'SQLite 已接管正文保存' : '把 SQLite 设为正式数据源' }}</h2><small>{{ sqliteActivationResult ? '书稿界面已经重新载入；Markdown 与章节顺序继续作为可读镜像。' : '这不是自动升级。请确认保存职责、可读镜像和安全退回规则后再切换。' }}</small></div><button type="button" aria-label="关闭正式切换核对" :disabled="busy" @click="closeSqliteActivation"><StudioIcon name="close" :size="18"/></button></header>

    <div class="storage-confirmation-reading">

    <template v-if="sqliteActivationResult">

      <div class="shadow-success-ledger"><span class="shadow-success-seal" aria-hidden="true">正</span><div><b>{{ sqliteActivationResult.chapterCount }} 章已进入正式存储</b><p>SQLite 正文、历史版本和章节顺序已经生效；当前没有覆盖任何外部修改。</p><code>.webnovel/workspace.sqlite</code></div></div>

      <div class="shadow-contract-grid success"><article><span>正式来源</span><b>SQLite</b><p>保存、排序、版本恢复均以数据库提交为准。</p></article><article><span>可读镜像</span><b>Markdown / JSON</b><p>每次保存后原子写回，仍可直接查看。</p></article><article><span>安全退回</span><b>逐项一致才允许</b><p>有冲突或缺失时会拒绝退回。</p></article></div>

    </template>

    <template v-else-if="sqliteActivationPreview">

      <div class="shadow-impact-strip"><div><span>准备切换</span><b>{{ sqliteActivationPreview.chapterCount.toLocaleString() }} 章</b></div><div><span>正文总字数</span><b>{{ sqliteActivationPreview.totalWords.toLocaleString() }} 字</b></div><div><span>镜像策略</span><b>持续写回</b></div></div>

      <div v-if="sqliteActivationPreview.blockers.length" class="shadow-blockers"><article v-for="blocker in sqliteActivationPreview.blockers" :key="`${blocker.code}-${blocker.message}`"><span>阻断</span><div><b>{{ blocker.code }}</b><p>{{ blocker.message }}</p></div></article></div>

      <div v-else class="shadow-contract-grid"><article><span>01</span><b>先提交数据库</b><p>正文版本只追加，保存成功后再刷新镜像。</p></article><article><span>02</span><b>不覆盖外部修改</b><p>检测到 Markdown 变化会标记冲突并保留原文件。</p></article><article><span>03</span><b>可以安全退回</b><p>只在全部镜像逐字一致时恢复文件保存。</p></article></div>

      <div class="shadow-target-path"><span>正式数据库</span><code>.webnovel/workspace.sqlite</code><small v-if="sqliteActivationPreview.expiresAt">本次切换凭证 15 分钟内有效，且仅可使用一次。</small></div>

    </template>

    </div>

    <footer><span>{{ sqliteActivationResult ? '设置页会持续显示当前存储状态和镜像异常。' : sqliteActivationPreview?.canActivate ? '点击切换后会再次核对原稿，内容变化会自动中止。' : '请先处理上方阻断问题；当前不会切换。' }}</span><div><button class="text-action" type="button" :disabled="busy" @click="closeSqliteActivation">{{ sqliteActivationResult ? '完成' : '暂不切换' }}</button><button v-if="!sqliteActivationResult" class="seal-action small" data-testid="confirm-sqlite-activation" type="button" :disabled="busy || !sqliteActivationPreview?.canActivate" @click="confirmSqliteActivation"><span>{{ busy ? '正在逐章切换…' : '确认正式切换' }}</span><i>正</i></button></div></footer>

  </section>

</div>

</DialogTransition>

<DialogTransition @escape="!busy && closeWorkspaceRestore()">

<div v-if="workspaceRestorePreview" class="modal-backdrop sqlite-shadow-backdrop" @click.self="!busy && closeWorkspaceRestore()">

  <section class="sqlite-shadow-dialog workspace-restore-dialog" role="dialog" aria-modal="true" aria-labelledby="workspace-restore-title" data-testid="workspace-restore-dialog">

    <header><div><p class="eyebrow">项目数据 · 灾难恢复</p><h2 id="workspace-restore-title">{{ workspaceRestorePreview.canRestore ? `恢复《${workspaceRestorePreview.projectName}》的备份` : '这个备份暂时不能恢复' }}</h2><small>{{ workspaceRestorePreview.canRestore ? '这里只完成了只读核对。下一步会让你选择保存位置，并建立一部独立的新作品。' : '岚笺没有写入备份或当前作品，请根据下方原因检查备份文件夹。' }}</small></div><button type="button" aria-label="关闭恢复核对" :disabled="busy" @click="closeWorkspaceRestore"><StudioIcon name="close" :size="18"/></button></header>

    <div class="storage-confirmation-reading">

    <div v-if="workspaceRestorePreview.canRestore" class="shadow-impact-strip"><div><span>备份时间</span><b>{{ workspaceRestorePreview.createdAt?.slice(0, 10) }}</b></div><div><span>正文规模</span><b>{{ workspaceRestorePreview.chapterCount.toLocaleString() }} 章</b></div><div><span>存储状态</span><b>{{ workspaceRestorePreview.storageMode === 'sqlite' ? '正式存储' : '影子存储' }}</b></div></div>

    <div v-if="workspaceRestorePreview.blockers.length" class="shadow-blockers"><article v-for="blocker in workspaceRestorePreview.blockers" :key="`${blocker.code}-${blocker.message}`"><span>阻断</span><div><b>{{ blocker.code }}</b><p>{{ blocker.message }}</p></div></article></div>

    <div v-else class="shadow-contract-grid"><article><span>01</span><b>原作品不变</b><p>当前作品和原备份都不会被覆盖或改名。</p></article><article><span>02</span><b>逐文件校验</b><p>{{ workspaceRestorePreview.fileCount }} 个文件会再次核对大小和 SHA-256。</p></article><article><span>03</span><b>恢复后再打开</b><p>只有新副本完整落盘并通过数据库检查，才会切换过去。</p></article></div>

    <div v-if="workspaceRestorePreview.canRestore" class="shadow-target-path"><span>恢复方式</span><code>另存为新的作品文件夹</code><small>本次恢复凭证 15 分钟内有效，且只能使用一次；取消保存位置不会消耗凭证。</small></div>

    </div>

    <footer><span>{{ workspaceRestorePreview.canRestore ? '确认后仍会先让你选择恢复位置；如果目标冲突或校验失败，当前作品保持原样。' : '没有生成恢复凭证，因此无法执行任何写入。' }}</span><div><button class="text-action" type="button" :disabled="busy" @click="closeWorkspaceRestore">{{ workspaceRestorePreview.canRestore ? '暂不恢复' : '关闭' }}</button><button v-if="workspaceRestorePreview.canRestore" class="seal-action small" data-testid="confirm-workspace-restore" type="button" :disabled="busy" @click="confirmWorkspaceRestore"><span>{{ busy ? '正在恢复并复核…' : '选择位置并恢复副本' }}</span><i>复</i></button></div></footer>

  </section>

</div>

</DialogTransition>
</template>
