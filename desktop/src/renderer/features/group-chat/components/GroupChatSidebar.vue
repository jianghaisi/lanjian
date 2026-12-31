<script setup lang="ts">
import type { GroupSessionView } from '../../../../contracts/group-chat/group-chat'
import UiButton from '../../../ui/UiButton.vue'
import StudioIcon from '../../../ui/StudioIcon.vue'

defineProps<{ sessions: GroupSessionView[]; session: GroupSessionView | null; bookAvailable: boolean; busy: boolean; loading: boolean; browser: boolean }>()
const emit = defineEmits<{
  create: []; select: [id: string]; member: [id: string]; models: []
  memberMenu: [id: string, event: MouseEvent]; sessionMenu: [id: string, event: MouseEvent]
}>()
const color = (value: string) => ['jade', 'blue', 'rose', 'amber', 'violet', 'orange', 'slate'].includes(value) ? value : 'slate'
</script>

<template>
  <aside class="group-team-rail" aria-label="会话与创作团队">
    <header class="group-rail-title"><h2>群聊</h2><UiButton variant="ghost" size="sm" icon-only aria-label="新建讨论" data-testid="new-group-discussion" :disabled="!bookAvailable || busy || loading" @click="emit('create')"><StudioIcon name="plus" :size="18" /></UiButton></header>
    <section class="group-sessions" aria-label="本书会话">
      <header class="group-section-heading"><h3>本书会话</h3><span>{{ sessions.length }}</span></header>
      <p v-if="!sessions.length" class="group-small-note">{{ bookAvailable ? '暂无讨论' : '请先选择作品' }}</p>
      <div class="group-session-list">
        <div v-for="s in sessions" :key="s.id" class="group-sidebar-row" :class="{ selected: s.id === session?.id }" @contextmenu.prevent="emit('sessionMenu', s.id, $event)">
          <button type="button" class="group-session-select" :aria-current="s.id === session?.id ? 'true' : undefined" :disabled="busy || loading" @click="emit('select', s.id)">
            <StudioIcon name="message" :size="17" />
            <span class="group-session-copy"><b>{{ s.title }}</b><small>{{ s.messageCount }} 条消息<span v-if="s.readOnly"> · 只读</span></small></span>
            <i v-if="s.status === 'running'" class="group-running-dot" />
          </button>
          <UiButton variant="ghost" size="sm" icon-only :aria-label="`${s.title}会话操作`" aria-haspopup="menu" :disabled="busy || loading" :data-testid="`group-session-menu-${s.id}`" @click="emit('sessionMenu', s.id, $event)">⋯</UiButton>
        </div>
      </div>
    </section>
    <section class="group-team-section" aria-label="小说创作团队">
      <header class="group-section-heading"><h3>小说创作团队</h3><span>{{ session?.team.members.length || 0 }}</span></header>
      <p class="group-small-note">点击成员设置模型，也可右键操作。</p>
      <div class="group-member-list">
        <div v-for="m in session?.team.members ?? []" :key="m.id" class="group-sidebar-row group-member-row" :class="{ working: session?.activeMember === m.id }" @contextmenu.prevent="emit('memberMenu', m.id, $event)">
          <button type="button" class="group-member-select" :disabled="busy || loading || session?.readOnly" :aria-label="m.name + '成员设置'" :data-testid="`group-member-${m.id}`" @click="emit('member', m.id)">
            <span class="group-avatar" :data-color="color(m.color)">{{ m.initials }}</span>
            <span class="group-member-info"><b>{{ m.name }}</b><small :title="session?.members.find(a => a.memberId === m.id)?.profile?.model">{{ session?.members.find(a => a.memberId === m.id)?.profile?.model || '未分配模型' }}</small></span>
          </button>
          <UiButton variant="ghost" size="sm" icon-only :aria-label="`${m.name}更多操作`" aria-haspopup="menu" :disabled="busy || loading || session?.readOnly" :data-testid="`group-member-menu-${m.id}`" @click="emit('memberMenu', m.id, $event)">⋯</UiButton>
        </div>
      </div>
    </section>
    <footer class="group-team-footer"><UiButton v-if="!browser" variant="secondary" size="sm" @click="emit('models')"><StudioIcon name="settings" :size="16" />模型接口</UiButton><small v-else>使用站长开放的模型；用量计入账户。</small></footer>
  </aside>
</template>
