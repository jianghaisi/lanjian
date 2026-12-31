<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import type { BookProfile } from '../../../../contracts/index'
import { calculateBookLength } from '../../../../contracts/worldbuilding/book-length'
import {
  channelForGenre,
  genreChannels,
  type GenreChannel
} from '../../../../contracts/worldbuilding/genre-catalog'
const bookProfile = defineModel<BookProfile>({ required: true })
const props = defineProps<{
  genreCatalog: ReadonlyArray<{ id: string; label: string; channel?: GenreChannel }>
  bookSubgenreOptions: string[]
  legacyBookSubgenre: string
  saveProgress?: 'idle' | 'saving' | 'saved' | 'error'
}>()
const emit = defineEmits<{ genreChange: []; save: [] }>()
const lengthPlan = computed(() => calculateBookLength(bookProfile.value))
const formatCount = (value: number) => value.toLocaleString('zh-CN')
const legacyBookGenre = computed(() =>
  bookProfile.value.genre && !props.genreCatalog.some((item) => item.id === bookProfile.value.genre)
    ? bookProfile.value.genre
    : ''
)
const activeChannel = computed<GenreChannel>(() => channelForGenre(bookProfile.value.genre))
const channelGenreOptions = computed(() =>
  props.genreCatalog.some((item) => item.channel !== undefined)
    ? props.genreCatalog.filter((item) => (item.channel ?? 'male') === activeChannel.value)
    : props.genreCatalog
)

/* 自动保存只比较本页真正编辑的字段。revision、targetWords 由保存回写，
   一起比较会让每次保存都触发下一次保存。 */
const trackedKeys = [
  'coreIdea',
  'genre',
  'subgenre',
  'plannedVolumes',
  'chaptersPerVolume',
  'targetWordsPerChapter',
  'audienceScale',
  'defaultPov',
  'narrativeDistance',
  'writingStyle'
] as const
const snapshot = () => JSON.stringify(trackedKeys.map((key) => bookProfile.value[key] ?? null))
const submitted = ref(snapshot())
const dirty = computed(() => snapshot() !== submitted.value)
const saving = computed(() => props.saveProgress === 'saving')
/* 篇幅三项是数字输入，清空重填的中间态不能写进正式作品定义。 */
const lengthValid = computed(() =>
  [bookProfile.value.plannedVolumes, bookProfile.value.chaptersPerVolume, bookProfile.value.targetWordsPerChapter].every(
    (value) => Number.isFinite(Number(value)) && Number(value) > 0
  )
)

const saveDelay = 600
let timer: ReturnType<typeof setTimeout> | undefined
let queued = false
let submittedBeforeSave = submitted.value
let savingSnapshot = ''

function stopTimer() {
  if (timer !== undefined) clearTimeout(timer)
  timer = undefined
}

function submit() {
  stopTimer()
  if (!dirty.value) {
    queued = false
    return
  }
  if (!lengthValid.value) return
  // 上一次保存还没回来：保留排队，回来后再落盘，避免两次写入互相覆盖。
  if (saving.value) {
    queued = true
    timer = setTimeout(submit, 200)
    return
  }
  queued = false
  submittedBeforeSave = submitted.value
  savingSnapshot = snapshot()
  submitted.value = savingSnapshot
  emit('save')
}

function schedule() {
  stopTimer()
  queued = true
  timer = setTimeout(submit, saveDelay)
}

/** 下拉这类一次点完的改动不等停顿，直接落盘。 */
function commitNow() {
  stopTimer()
  timer = setTimeout(submit, 0)
}

function changeGenre() {
  emit('genreChange')
  commitNow()
}

function selectChannel(channel: GenreChannel) {
  if (activeChannel.value === channel && !legacyBookGenre.value) return
  const target = props.genreCatalog.find((item) => (item.channel ?? 'male') === channel)
  if (!target) return
  bookProfile.value.genre = target.id
  changeGenre()
}

/* 切换作品时整份资料被替换：以新资料为基线，避免把上一本的改动当成待保存内容。 */
watch(() => bookProfile.value, () => { submitted.value = snapshot() }, { flush: 'sync' })

watch(snapshot, (value) => {
  if (value === submitted.value) {
    stopTimer()
    queued = false
    return
  }
  schedule()
})

watch(saving, (value) => {
  if (value) return
  if (props.saveProgress === 'saved') {
    submitted.value = savingSnapshot
    if (snapshot() !== savingSnapshot) {
      queued = true
      schedule()
    } else queued = false
    return
  }
  submitted.value = submittedBeforeSave
  if (snapshot() !== savingSnapshot) {
    queued = true
    schedule()
  } else queued = false
})

onBeforeUnmount(stopTimer)
</script>

<template>
<div class="profile-grid profile-cards" data-testid="book-definition-fields">
  <section class="profile-card profile-premise" aria-label="核心设想">
    <header>
      <div><h3>核心设想</h3></div>
    </header>
    <label class="profile-row"><span class="profile-row-label">故事核心</span><textarea v-assist-field="{ id: 'definition.bookProfile.coreIdea', read: () => bookProfile.coreIdea, write: value => { bookProfile.coreIdea = String(value) }, identity: () => bookProfile }" v-model="bookProfile.coreIdea" class="profile-content-sized" rows="1" placeholder="先写一个大概：主角是谁，遇到什么处境，故事最大的反差是什么……"></textarea></label>
  </section>
  <section class="profile-card profile-kind" data-testid="book-definition-kind" aria-label="作品类型">
    <header>
      <div><h3>作品类型</h3></div>
    </header>
    <div class="profile-row" data-testid="book-channel" role="group" aria-label="作品频道">
      <span class="profile-row-label">频道</span>
      <div class="vsc-genre-channel-tabs">
        <button
          v-for="ch in genreChannels"
          :key="ch.id"
          type="button"
          class="vsc-genre-channel-tab"
          :class="{ active: activeChannel === ch.id && !legacyBookGenre }"
          :aria-pressed="activeChannel === ch.id && !legacyBookGenre"
          :data-testid="`book-channel-${ch.id}`"
          @click="selectChannel(ch.id)"
        >
          {{ ch.label }}
        </button>
      </div>
    </div>
    <label class="profile-row"><span class="profile-row-label">主类别</span><select v-assist-field="{ id: 'definition.bookProfile.genre', read: () => bookProfile.genre, write: value => { bookProfile.genre = String(value) }, identity: () => bookProfile }" v-model="bookProfile.genre" data-testid="book-genre" @change="changeGenre"><option v-if="legacyBookGenre" :value="legacyBookGenre">原有主类：{{ legacyBookGenre }}</option><option v-for="item in channelGenreOptions" :key="item.id" :value="item.id">{{ item.label }}</option></select></label>
    <label class="profile-row"><span class="profile-row-label">细分类</span><select v-assist-field="{ id: 'definition.bookProfile.subgenre', read: () => bookProfile.subgenre, write: value => { bookProfile.subgenre = String(value) }, identity: () => bookProfile }" v-model="bookProfile.subgenre" data-testid="book-subgenre" @change="commitNow"><option value="">暂不细分</option><option v-if="legacyBookSubgenre" :value="legacyBookSubgenre">原有分类：{{ legacyBookSubgenre }}</option><option v-for="item in bookSubgenreOptions" :key="item" :value="item">{{ item }}</option></select></label>
  </section>
  <section class="profile-card profile-length-plan" data-testid="book-length-plan" aria-label="篇幅计划">
    <header>
      <div><h3>篇幅计划</h3></div>
    </header>
    <label class="profile-row"><span class="profile-row-label">计划卷数</span><div class="profile-number-input"><input id="book-planned-volumes" data-testid="book-planned-volumes" v-assist-field="{ id: 'definition.bookProfile.plannedVolumes', read: () => bookProfile.plannedVolumes, write: value => { bookProfile.plannedVolumes = Number(value) }, identity: () => bookProfile }" v-model.number="bookProfile.plannedVolumes" type="number" min="1" max="100" step="1"><span aria-hidden="true">卷</span></div></label>
    <span class="profile-length-op" aria-hidden="true">×</span>
    <label class="profile-row"><span class="profile-row-label">每卷章节数</span><div class="profile-number-input"><input id="book-chapters-per-volume" data-testid="book-chapters-per-volume" v-assist-field="{ id: 'definition.bookProfile.chaptersPerVolume', read: () => bookProfile.chaptersPerVolume, write: value => { bookProfile.chaptersPerVolume = Number(value) }, identity: () => bookProfile }" v-model.number="bookProfile.chaptersPerVolume" type="number" min="1" max="500" step="1"><span aria-hidden="true">章</span></div></label>
    <span class="profile-length-op" aria-hidden="true">×</span>
    <label class="profile-row"><span class="profile-row-label">每章目标字数</span><div class="profile-number-input profile-number-input-words"><input id="book-words-per-chapter" data-testid="book-words-per-chapter" v-assist-field="{ id: 'definition.bookProfile.targetWordsPerChapter', read: () => bookProfile.targetWordsPerChapter, write: value => { bookProfile.targetWordsPerChapter = Number(value) }, identity: () => bookProfile }" v-model.number="bookProfile.targetWordsPerChapter" type="number" min="300" max="50000" step="100"><span aria-hidden="true">字</span></div></label>
    <span class="profile-length-op" aria-hidden="true">=</span>
    <div class="profile-row profile-length-summary">
      <span id="book-length-label" class="profile-row-label">全书目标字数</span>
      <output data-testid="book-target-total-words" for="book-planned-volumes book-chapters-per-volume book-words-per-chapter" aria-labelledby="book-length-label" aria-live="polite" aria-atomic="true">{{ lengthPlan ? formatCount(lengthPlan.targetWords) : '—' }}<span v-if="lengthPlan" aria-hidden="true">字</span></output>
    </div>
  </section>
  <section class="profile-card profile-writing-brief" data-testid="book-writing-constraints" aria-label="默认写作约束">
    <header>
      <div><h3>默认写作约束</h3></div>
    </header>
    <label class="profile-row"><span class="profile-row-label">受众与内容尺度</span><textarea v-assist-field="{ id: 'definition.bookProfile.audienceScale', read: () => bookProfile.audienceScale, write: value => { bookProfile.audienceScale = String(value) }, identity: () => bookProfile }" v-model="bookProfile.audienceScale" class="profile-content-sized" rows="1" data-testid="book-audience-rating" maxlength="2000" placeholder="例如：成年读者；暴力写实但不渲染血腥"></textarea></label>
    <label class="profile-row"><span class="profile-row-label">默认视角</span><textarea v-assist-field="{ id: 'definition.bookProfile.defaultPov', read: () => bookProfile.defaultPov, write: value => { bookProfile.defaultPov = String(value) }, identity: () => bookProfile }" v-model="bookProfile.defaultPov" class="profile-content-sized" rows="1" data-testid="book-default-viewpoint" maxlength="2000" placeholder="例如：第三人称限知，主要跟随女主"></textarea></label>
    <label class="profile-row"><span class="profile-row-label">默认叙述距离</span><textarea v-assist-field="{ id: 'definition.bookProfile.narrativeDistance', read: () => bookProfile.narrativeDistance, write: value => { bookProfile.narrativeDistance = String(value) }, identity: () => bookProfile }" v-model="bookProfile.narrativeDistance" class="profile-content-sized" rows="1" data-testid="book-narrative-distance" maxlength="2000" placeholder="例如：近距离，贴近当下感受但不直接读心"></textarea></label>
    <label class="profile-row profile-style-guide"><span class="profile-row-label">文风提示</span><textarea v-assist-field="{ id: 'definition.bookProfile.writingStyle', read: () => bookProfile.writingStyle, write: value => { bookProfile.writingStyle = String(value) }, identity: () => bookProfile }" v-model="bookProfile.writingStyle" class="profile-content-sized" rows="1" data-testid="book-style-guide" maxlength="2000" placeholder="例如：句式克制，动作和对白推进；少用总结性旁白，不堆叠形容词。"></textarea></label>
  </section>
</div>
</template>
