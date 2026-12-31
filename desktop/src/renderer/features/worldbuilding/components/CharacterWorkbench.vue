<script setup>
import DeleteConfirmDialog from '../../../ui/DeleteConfirmDialog.vue'
import ArchivePageHeader from '../../../ui/ArchivePageHeader.vue'
import CatalogEntryActions from './CatalogEntryActions.vue'
import StudioIcon from '../../../ui/StudioIcon.vue'
import UiButton from '../../../ui/UiButton.vue'
import { computed, nextTick, ref, watch } from 'vue'

const props = defineProps({
  characters: { type: Array, required: true },
  busy: { type: Boolean, default: false },
  saveCharacter: { type: Function, required: true },
  drafting: { type: Boolean, default: false },
  generateCharacters: { type: Function, required: true },
})
const emit = defineEmits(['deleted', 'request-generation'])

const search = ref('')
const filteredCharacters = computed(() => {
  const query = search.value.trim().toLocaleLowerCase()
  return query
    ? props.characters.filter((item) => `${item.name || ''}\n${item.introduction || ''}`.toLocaleLowerCase().includes(query))
    : props.characters
})
const selectedCharacterId = ref('')
const creatingCharacter = ref(false)
const characterDraft = ref({ name: '', introduction: '' })
const editDraft = ref({ name: '', introduction: '' })
const nameInput = ref(null)
const deleteTarget = ref(null)
const savingCharacter = ref(false)
const deletingCharacter = ref(false)
const characterIssue = ref('')
const deleteIssue = ref('')
function requestCharacterGeneration() {
  if (props.drafting || props.busy) return
  if (editDirty.value) {
    characterIssue.value = '请先保存当前人物的修改，再生成人物。'
    return
  }
  if (!props.characters.length) {
    void props.generateCharacters('append')
    return
  }
  emit('request-generation')
}
const selectedCharacter = computed(() => creatingCharacter.value
  ? null
  : props.characters.find((item) => item.id === selectedCharacterId.value) || null
)
const editDirty = computed(() => Boolean(selectedCharacter.value &&
  (editDraft.value.name !== selectedCharacter.value.name || editDraft.value.introduction !== selectedCharacter.value.introduction)))

watch(() => props.characters.map((item) => item.id), (ids) => {
  if (!ids.includes(selectedCharacterId.value)) selectedCharacterId.value = ''
}, { immediate: true })
watch(() => selectedCharacter.value?.id, () => {
  editDraft.value = { name: selectedCharacter.value?.name || '', introduction: selectedCharacter.value?.introduction || '' }
  characterIssue.value = ''
}, { immediate: true })

function cancelCharacterDraft() {
  if (savingCharacter.value) return false
  if ((characterDraft.value.name.trim() || characterDraft.value.introduction.trim())
    && !window.confirm('放弃未建立的人物？')) return false
  creatingCharacter.value = false
  selectedCharacterId.value = ''
  characterDraft.value = { name: '', introduction: '' }
  characterIssue.value = ''
  return true
}

async function addNewCharacter() {
  if (savingCharacter.value || deletingCharacter.value) return
  if (creatingCharacter.value && !cancelCharacterDraft()) return
  if (editDirty.value && !window.confirm('人物还有未保存的修改，放弃后新建？')) return
  selectedCharacterId.value = ''
  characterDraft.value = { name: '', introduction: '' }
  creatingCharacter.value = true
  characterIssue.value = ''
  search.value = ''
  await nextTick()
  nameInput.value?.focus()
}

async function saveNewCharacter() {
  const name = characterDraft.value.name.trim()
  if (!name || savingCharacter.value) return
  savingCharacter.value = true
  characterIssue.value = ''
  const id = crypto.randomUUID()
  try {
    const saved = await props.saveCharacter({ characters: [...props.characters, { id, name, introduction: characterDraft.value.introduction.trim() }] })
    if (!saved) throw new Error('建立人物失败，请重试。')
    creatingCharacter.value = false
    selectedCharacterId.value = id
    characterIssue.value = '已保存'
  } catch (error) {
    characterIssue.value = error?.message || '建立人物失败，请重试。'
  } finally { savingCharacter.value = false }
}

async function saveCharacterChanges() {
  const character = selectedCharacter.value
  const name = editDraft.value.name.trim()
  if (!character || !name || savingCharacter.value) return
  savingCharacter.value = true
  characterIssue.value = ''
  try {
    const saved = await props.saveCharacter({ characters: props.characters.map((item) => item.id === character.id
      ? { ...item, name, introduction: editDraft.value.introduction.trim() } : item) })
    if (!saved) throw new Error('保存人物失败，请重试。')
    characterIssue.value = '已保存'
  } catch (error) {
    characterIssue.value = error?.message || '保存人物失败，请重试。'
  } finally { savingCharacter.value = false }
}

function selectCharacter(id) {
  if (savingCharacter.value || deletingCharacter.value) return
  if (creatingCharacter.value && !cancelCharacterDraft()) return
  if (editDirty.value && !window.confirm('人物还有未保存的修改，放弃并切换？')) return
  selectedCharacterId.value = id
}

function requestCharacterDeletion() {
  if (selectedCharacter.value && !props.busy && !savingCharacter.value) {
    deleteIssue.value = ''
    deleteTarget.value = selectedCharacter.value
  }
}
function cancelCharacterDeletion() { if (!deletingCharacter.value) deleteTarget.value = null }
async function confirmCharacterDeletion() {
  const target = deleteTarget.value
  if (!target || deletingCharacter.value) return
  deletingCharacter.value = true
  deleteIssue.value = ''
  try {
    const saved = await props.saveCharacter({ characters: props.characters.filter((item) => item.id !== target.id) })
    if (!saved) throw new Error('删除人物失败，请重试。')
    selectedCharacterId.value = ''
    deleteTarget.value = null
    emit('deleted', `已删除人物「${target.name}」`)
  } catch (error) {
    deleteIssue.value = error?.message || '删除人物失败，请重试。'
  } finally { deletingCharacter.value = false }
}

</script>
<template>
  <div class="source-editor material-workbench character-workbench archive-page" data-testid="character-workbench">
    <ArchivePageHeader
      eyebrow="03 / CHARACTERS · 本书设定"
      title="人物"
      description="在这里整理人物姓名与人物简介，记得保存。"
    >
      <div class="idea-header-tools">
        <label class="idea-search">
          <StudioIcon name="search" :size="15" />
          <input v-model="search" type="search" data-testid="character-search" aria-label="搜索我的人物" placeholder="搜索我的人物" />
        </label>
        <UiButton
          class="ai-function-button" variant="secondary" size="sm" type="button"
          data-testid="draft-foundation-characters"
          :disabled="drafting"
          @click="requestCharacterGeneration"
        >
          <StudioIcon name="spark" :size="15" />{{ drafting ? 'AI 生成中…' : 'AI 生成人物' }}
        </UiButton>
      </div>
    </ArchivePageHeader>
    <p v-if="drafting" class="workspace-action-hint" role="status" data-testid="character-generation-note">AI 正在生成人物。生成期间手动新增的人物会被保留，AI 人物会追加在现有名单之后。</p>

    <section class="material-section material-catalog-view" data-testid="character-catalog-view">
      <aside class="material-catalog source-list">
        <header class="idea-catalog-tools material-catalog-tools">
          <b>我的人物</b>
          <UiButton variant="secondary" size="sm" type="button" data-testid="add-foundation-character" aria-label="新建人物" @click="addNewCharacter">
            <StudioIcon name="plus" :size="15" />新建
          </UiButton>
        </header>
        <div class="material-source-list" data-testid="character-list">
          <button
            v-for="item in filteredCharacters" :key="item.id" type="button"
            :class="{ selected: selectedCharacter?.id === item.id }"
            @click="selectCharacter(item.id)"
          >
            <span><b>{{ item.name || '未命名人物' }}</b><small>{{ item.introduction || '尚未填写简介' }}</small></span>
            <em>查看</em>
          </button>
          <p v-if="!filteredCharacters.length">
            {{ characters.length ? '没有匹配的人物。' : '还没有我的人物。可以新建人物，或让 AI 直接生成。' }}
          </p>
        </div>
      </aside>

      <form v-if="creatingCharacter" class="source-detail-editor source-capture character-detail-editor" data-testid="character-create-editor" @submit.prevent="saveNewCharacter">
        <header><div><b>新建人物</b></div></header>
        <label class="source-title">人物姓名
          <input ref="nameInput" v-model="characterDraft.name" maxlength="120" data-testid="character-new-name" placeholder="例如：楚小菲" />
        </label>
        <label class="source-body">人物简介
          <textarea v-model="characterDraft.introduction" maxlength="2000" data-testid="character-new-introduction" placeholder="写下这个人物的身份、性格和故事中的作用"></textarea>
        </label>
        <footer class="idea-save-actions">
          <span class="idea-save-status" role="status">{{ characterIssue || (savingCharacter ? '正在建立…' : '填好姓名后建立人物') }}</span>
          <CatalogEntryActions stage="draft" create-label="建立人物" create-test-id="save-new-character"
            :create-disabled="busy || savingCharacter || !characterDraft.name.trim()" :cancel-disabled="savingCharacter" @cancel="cancelCharacterDraft" />
        </footer>
      </form>
      <section v-else-if="selectedCharacter" class="source-detail-editor source-capture character-detail-editor" data-testid="character-detail-editor">
        <header><div><b>整理我的人物</b></div></header>
        <label class="source-title">人物姓名
          <input v-model="editDraft.name" maxlength="120" data-testid="character-name-input"
            placeholder="例如：楚小菲" @input="characterIssue = ''" />
        </label>
        <label class="source-body">人物简介
          <textarea v-model="editDraft.introduction" maxlength="2000" data-testid="character-introduction-input"
            placeholder="写下这个人物的身份、性格和故事中的作用" @input="characterIssue = ''"></textarea>
        </label>
        <footer class="idea-save-actions">
          <span class="idea-save-status" role="status">{{ characterIssue || (savingCharacter ? '保存中…' : !editDraft.name.trim() ? '请填写人物姓名' : editDirty ? '尚未保存，请点击保存' : '已保存') }}</span>
          <CatalogEntryActions stage="saved" save-test-id="save-foundation-character" delete-test-id="remove-foundation-character"
            :save-disabled="busy || savingCharacter || !editDraft.name.trim()" :delete-disabled="busy || savingCharacter || deletingCharacter"
            @save="saveCharacterChanges" @delete="requestCharacterDeletion" />
        </footer>
      </section>
      <div v-else class="material-detail-empty">
        <i>人</i><b>从左侧选择一位人物</b>
        <p>或新建一位人物，填写姓名和简介。</p>
        <UiButton variant="secondary" size="sm" type="button" @click="addNewCharacter">新建人物</UiButton>
      </div>
    </section>
    <DeleteConfirmDialog :open="Boolean(deleteTarget)" title="删除这位人物？" :message="`“${deleteTarget?.name || '未命名人物'}”会从本书人物列表中永久删除。`" :busy="deletingCharacter" :error="deleteIssue" test-id="character-delete-dialog" confirm-test-id="confirm-delete-character" @cancel="cancelCharacterDeletion" @confirm="confirmCharacterDeletion" />
  </div>
</template>

<style scoped>
/* 人物页沿用双栏独立滚动；简介是可调整的输入框，不随右侧整理面填满整列。 */
.character-workbench .material-catalog { grid-template-rows: auto minmax(0, 1fr); }
.character-workbench .character-detail-editor { grid-template-rows: auto auto auto auto; align-content: start; }
.character-workbench .character-detail-editor > label.source-body { min-height: 0; }
.character-workbench .character-detail-editor > label.source-body textarea { height: 220px; min-height: 200px; resize: vertical; }
@media (max-width: 780px) {
  .character-workbench .material-catalog-view { height: auto; overflow: visible; }
}
</style>
