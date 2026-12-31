<script setup lang="ts">
defineProps<{ compact: boolean }>()
</script>

<template>
  <div v-if="compact" class="book-header-tools" data-testid="book-header-tools">
    <div class="book-tool-palette" role="group" aria-label="作品工具"><slot /><slot name="tasks" /></div>
    <div class="book-quick-access"><slot name="quick" /></div>
  </div>
  <template v-else><slot /><slot name="quick" /><slot name="tasks" /></template>
</template>

<style scoped>
.book-header-tools{display:flex;align-items:center;flex:none;gap:12px;min-width:0;color:var(--ink)}
.book-tool-palette,.book-quick-access{display:flex;align-items:center;gap:2px;min-width:0}
.book-tool-palette{gap:4px;padding:2px 4px;border:1px solid color-mix(in srgb,var(--surface-raised) 75%,var(--line));border-radius:24px;background:color-mix(in srgb,var(--surface) 95%,transparent);box-shadow:0 2px 8px #153f3910;isolation:isolate}
.book-header-tools .book-tool-palette :deep(.labeled-title-action),.book-header-tools .book-tool-palette :deep(.header-task-action){display:inline-flex;align-items:center;justify-content:center;gap:0;min-width:36px;height:36px;min-height:36px;padding:0 8px;margin:0;border:1px solid var(--line);border-radius:18px;background:var(--surface-raised);color:var(--ink);transition:background 140ms ease,border-color 140ms ease;font:500 14px/1.4 var(--sans);white-space:nowrap;cursor:pointer}
.book-header-tools .book-tool-palette :deep(.labeled-title-action>svg),.book-header-tools .book-tool-palette :deep(.header-task-action>svg){flex:none;width:18px;height:18px}
.book-header-tools .book-tool-palette :deep(.header-action-label){display:inline-block;max-width:0;overflow:hidden;opacity:0;white-space:nowrap;transition:max-width 180ms ease,opacity 140ms ease,margin-left 180ms ease}
.book-header-tools .book-tool-palette :deep(button:is(:hover,:focus,[aria-expanded=true])>.header-action-label){max-width:100px;opacity:1;margin-left:6px}
.book-header-tools .book-tool-palette :deep(button:is(:hover,:focus-visible)){background:var(--jade-wash)}
.book-header-tools .book-tool-palette :deep(.book-task-menu){height:36px}
.book-header-tools .book-tool-palette :deep(.header-task-action>b){font-size:10px;margin-left:4px;border-radius:50%;background:var(--jade-wash);min-width:16px}
.book-header-tools .book-tool-palette :deep(.book-task-summary){font-size:10px;max-width:0;overflow:hidden;white-space:nowrap}
.book-header-tools .book-tool-palette :deep(.header-task-action:is(:hover,:focus,[aria-expanded=true])>.book-task-summary){max-width:110px}
.book-quick-access:empty{display:none}
.book-quick-access :deep(.title-actions){display:contents}
.book-header-tools .book-quick-access :deep([data-testid=open-quick-chapter]){display:flex;align-items:center;justify-content:flex-start;gap:8px;width:clamp(150px,13vw,210px);height:36px;min-height:36px;padding:0 14px;border:1px solid color-mix(in srgb,var(--surface-raised) 75%,var(--line));border-radius:24px;background:color-mix(in srgb,var(--surface) 95%,transparent);box-shadow:0 2px 8px #153f3910;color:var(--muted);font:400 14px/1.4 var(--sans);cursor:pointer}
.book-header-tools .book-quick-access :deep([data-testid=open-quick-chapter]>span){display:inline;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.book-header-tools .book-quick-access :deep([data-testid=open-quick-chapter]>svg){flex:none}
.book-header-tools .book-quick-access :deep(.archive-companion-controls){height:36px;block-size:36px;padding:0 2px;border-radius:24px;background:var(--surface);box-shadow:0 2px 8px #153f3910}
.book-header-tools .book-quick-access :deep(.archive-companion-badge){height:36px;block-size:36px;padding:0;border:0;border-radius:50%;background:none}
.book-header-tools .book-quick-access :deep(.archive-companion-badge>span:last-child){display:none}
.book-header-tools .book-quick-access :deep(.archive-companion-portrait){inline-size:32px;flex-basis:32px;border:0}
.book-header-tools .book-quick-access :deep(.archive-pet-tools){width:22px;inline-size:22px;height:36px;block-size:36px;border-radius:50%}
.book-header-tools :deep(button:focus-visible){outline:2px solid var(--jade);outline-offset:2px}
@media(max-width:1100px){.book-header-tools{gap:6px}.book-header-tools .book-quick-access :deep([data-testid=open-quick-chapter]){width:150px}}
@media(max-width:700px){.book-header-tools{flex-wrap:wrap;gap:4px}.book-header-tools .book-quick-access :deep([data-testid=open-quick-chapter]){width:142px}.book-header-tools .book-tool-palette :deep(button:is(:hover,:focus,[aria-expanded=true])>.header-action-label){max-width:76px}}
@media(prefers-reduced-motion:reduce){.book-header-tools .book-tool-palette :deep(.header-action-label){transition:none}}
</style>
