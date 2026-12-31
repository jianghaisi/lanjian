<script setup lang="ts">

import { computed, ref, watch, nextTick, onMounted, onBeforeUnmount } from 'vue'

import type { FieldAssistantApi } from '../../../../contracts/assistant/field-assistant-contracts'

import { copyAssistantText } from '../services/assistant-clipboard'
import { conversationDate, matchesConversation } from '../services/assistant-conversation'
import { wantsAttachedImageAsBackdrop } from '../services/assistant-image-intent'
import { assistantImageAttachment } from '../services/assistant-image-attachment'
import type { AssistantImageInput } from '../../../../contracts/assistant/assistant-conversation-contracts'
import { importBackdropImage, useAppearancePreferences, type AppearanceBackdrop } from '../../../app/composables/appearance-preferences'

import AssistantReplyComparison from './AssistantReplyComparison.vue'
import AgentHarnessComposerBar from './AgentHarnessComposerBar.vue'
import {
  compileHarnessOutgoingMessage,
  parseHarnessDisplayTurn,
  type AgentHarnessContextDoc,
  type AgentHarnessMode,
  type AgentHarnessSlashSkill
} from '../../../../contracts/assistant/agent-harness-protocol'
import {
  detectAtMentionQuery,
  detectSlashSkillQuery,
  filterHarnessDocuments,
  filterHarnessSlashSkills,
  splitToolTraceSegments,
  stripAtMentionToken,
  type DetectedAtMention,
  type HarnessMentionDocument,
  type HarnessModelChoice
} from '../services/agent-harness-composer'

import type { AuthorAnswer } from '../../../../contracts/assistant/author-interaction-contracts'

import { fieldScope, fieldAssistantIntent, fieldRegistry } from '../services/assistant-field-registry'
import { useFieldAssistant } from '../composables/use-field-assistant'

import AssistantChatSurface from './AssistantChatSurface.vue'

import AssistantDocument from './AssistantDocument.vue'

import AssistantSendReview from './AssistantSendReview.vue'

import { assistantCharacterCount, appendAssistantQuote, appendAssistantRequest, assistantInstructionLimit, type AssistantTurn } from '../services/assistant-presentation'

import FieldAssistantCandidate from './FieldAssistantCandidate.vue'

import AuthorQuestionCard from './AuthorQuestionCard.vue'

import StudioIcon from '../../../ui/StudioIcon.vue'
import WorkbenchIcon from '../../../ui/WorkbenchIcon.vue'
import UiButton from '../../../ui/UiButton.vue'
import UiAlert from '../../../ui/feedback/UiAlert.vue'
import { notificationStore } from '../../../ui/feedback/notification-store'

import WindowChrome from '../../../ui/windows/WindowChrome.vue'

import { useFloatingWindow } from '../../../ui/windows/use-floating-window'

import { useUiStyle } from '../../../app/composables/ui-style-preferences'

import type { AssistantWorkspaceId } from '../../../../contracts/assistant/assistant-workspace-contracts'

import ApplicationModelSettings from '../../models/components/ApplicationModelSettings.vue'



const props=defineProps<{api:FieldAssistantApi;page:string;pageLabel:string;hasBook:boolean;hasChapter:boolean;chapterId?:number|null;selectedCharacters?:number;selectionText?:string;activeDoc?:{relativePath:string;label:string;content:string}|null;bookDocuments?:HarnessMentionDocument[];modelChoices?:HarnessModelChoice[];proseSnapshot?:string;taskActive:boolean;visible?:boolean;alwaysConfirmBeforeSend?:boolean;placement?:'sidebar'|'floating'|'editor-tab';hostTarget?:string|null;navigateHandler?:(id:AssistantWorkspaceId)=>Promise<void>;proseHandler?:(input:{message:string;taskId?:string;operationId?:string;model?:string;connectionId?:string;maxTokensOverride?:number})=>Promise<void>}>()
const emit=defineEmits<{openTab:[];dockSidebar:[];openMarkdownPath:[relativePath:string]}>()

const open=defineModel<boolean>('open',{required:true}),mode=defineModel<string>('mode',{required:true})

// A Teleport root cannot inherit a parent's v-show. Hide the actual panel while

// retaining the author's open preference and the mounted draft owner.

const shown=computed(()=>open.value&&props.visible!==false)

const portal=ref<HTMLDialogElement|null>(null),composer=ref<HTMLTextAreaElement>()

const uiStyle = useUiStyle()

const floatingSurface = ref<HTMLElement | null>(null)

const floatingEnabled = computed(() => false)

const floating = useFloatingWindow({ surface: floatingSurface, enabled: floatingEnabled, key: computed(() => 'assistant:global'), kind: 'assistant' })
const pinned = ref(true)
watch(shown, (visible, wasVisible) => { if (visible && !wasVisible) pinned.value = true })

// 附件图先于 useFieldAssistant 声明：它构造请求时会同步读取这张图。
const pendingImage = ref<{ dataUrl: string; name: string; attachment: AssistantImageInput | null } | null>(null)

// Cursor / Codex 级 .md Agent Harness 上下文与模式状态
const harnessMode = ref<AgentHarnessMode>('agent')
const includeActiveDoc = ref(true)
const attachedDocPaths = ref<string[]>([])
const manualMentionOpen = ref(false)
const manualSkillOpen = ref(false)
const activeAtMention = ref<DetectedAtMention | null>(null)
const activeSlashQuery = ref<string | null>(null)
const mentionHighlight = ref(0)
const skillHighlight = ref(0)

const attachedDocs = computed<HarnessMentionDocument[]>(() => {
  const docs = props.bookDocuments ?? []
  return attachedDocPaths.value
    .map(p => docs.find(d => d.relativePath === p))
    .filter((d): d is HarnessMentionDocument => Boolean(d))
})

const mentionItems = computed(() =>
  filterHarnessDocuments(props.bookDocuments ?? [], activeAtMention.value?.query ?? '')
)
const skillItems = computed(() =>
  filterHarnessSlashSkills(activeSlashQuery.value ?? '')
)
const mentionPopoverOpen = computed(() =>
  Boolean(props.hasBook && (manualMentionOpen.value || activeAtMention.value !== null))
)
const skillPopoverOpen = computed(() =>
  Boolean(props.hasBook && !mentionPopoverOpen.value && (manualSkillOpen.value || activeSlashQuery.value !== null))
)

async function buildHarnessCompiledPrompt(rawPrompt: string): Promise<string> {
  if (!props.hasBook) return rawPrompt
  const loadedAttached: AgentHarnessContextDoc[] = []
  for (const doc of attachedDocs.value) {
    try {
      const content = await doc.readContent()
      loadedAttached.push({ relativePath: doc.relativePath, label: doc.label, content })
    } catch {
      loadedAttached.push({ relativePath: doc.relativePath, label: doc.label, content: '' })
    }
  }
  const activePayload =
    includeActiveDoc.value && props.activeDoc?.relativePath
      ? { relativePath: props.activeDoc.relativePath, snippet: props.activeDoc.content }
      : null

  return compileHarnessOutgoingMessage({
    prompt: rawPrompt,
    mode: harnessMode.value,
    activeDoc: activePayload,
    selectedText: props.selectionText || '',
    attachedDocs: loadedAttached
  })
}

const assistant=useFieldAssistant(props.api,{page:()=>props.page,chapterId:()=>props.chapterId||null,selectedCharacters:()=>props.selectedCharacters||0,proseSnapshot:()=>props.proseSnapshot||'',requiresPreview:()=>Boolean(props.hasBook&&props.alwaysConfirmBeforeSend),attachment:()=>pendingImage.value?.attachment??undefined,transformOutgoingMessage:buildHarnessCompiledPrompt,navigate:async id=>{if(!props.navigateHandler)throw new Error('当前作品暂时无法定位目标。');await props.navigateHandler(id)},prose:async input=>{if(!props.proseHandler)throw new Error('请先打开要处理的章节。');await props.proseHandler(input)}})

const {memory,run,waiting,answerBusy,stopping,runStatusError,refreshingRun,instruction,busy,error,progressText,reviewText,reviewCurrent,reviewPreparing,turns,candidate,applying,undo,canUndo,receiptPending,currentCandidate,message,model:selectedModel,connectionId:selectedConnectionId,conversations,activeConversationId,newConversation,openConversation,removeConversation,renameConversation}=assistant

const selectedModelKey = computed({
  get() {
    const choices = props.modelChoices ?? []
    const matched = choices.find(
      c => c.connectionId === selectedConnectionId.value && c.model === selectedModel.value
    )
    return matched?.key || choices[0]?.key || 'default'
  },
  set(nextKey: string) {
    const chosen = (props.modelChoices ?? []).find(c => c.key === nextKey)
    if (!chosen) {
      selectedConnectionId.value = ''
      selectedModel.value = ''
      return
    }
    selectedConnectionId.value = chosen.connectionId
    selectedModel.value = chosen.model
  }
})

function closeHarnessPopovers() {
  manualMentionOpen.value = false
  manualSkillOpen.value = false
  activeAtMention.value = null
  activeSlashQuery.value = null
}

function toggleMentionPicker() {
  manualSkillOpen.value = false
  activeSlashQuery.value = null
  manualMentionOpen.value = !manualMentionOpen.value
  mentionHighlight.value = 0
}

function toggleSkillPicker() {
  manualMentionOpen.value = false
  activeAtMention.value = null
  manualSkillOpen.value = !manualSkillOpen.value
  skillHighlight.value = 0
}

function attachHarnessDocument(doc: HarnessMentionDocument) {
  if (activeAtMention.value) {
    instruction.value = stripAtMentionToken(instruction.value, activeAtMention.value)
  }
  if (!attachedDocPaths.value.includes(doc.relativePath)) {
    attachedDocPaths.value = [...attachedDocPaths.value, doc.relativePath]
  }
  closeHarnessPopovers()
  void nextTick(() => composer.value?.focus())
}

function removeAttachedDocument(relativePath: string) {
  attachedDocPaths.value = attachedDocPaths.value.filter(p => p !== relativePath)
}

function applyHarnessSlashSkill(skill: AgentHarnessSlashSkill) {
  harnessMode.value = skill.recommendedMode
  if (skill.autoAttachPath && !attachedDocPaths.value.includes(skill.autoAttachPath)) {
    const exists = (props.bookDocuments ?? []).some(d => d.relativePath === skill.autoAttachPath)
    if (exists) {
      attachedDocPaths.value = [...attachedDocPaths.value, skill.autoAttachPath]
    }
  }
  const stripped = activeSlashQuery.value !== null
    ? instruction.value.replace(/^\s*\/[^\s\r\n]*\s*/, '')
    : instruction.value.trim()
  instruction.value = stripped ? `${skill.template}${stripped}` : skill.template
  closeHarnessPopovers()
  void nextTick(() => {
    composer.value?.focus()
    const len = instruction.value.length
    composer.value?.setSelectionRange(len, len)
  })
}

function onComposerInput() {
  const el = composer.value
  const cursor = el?.selectionStart ?? instruction.value.length
  const atMatch = detectAtMentionQuery(instruction.value, cursor)
  if (atMatch) {
    activeAtMention.value = atMatch
    manualMentionOpen.value = false
    manualSkillOpen.value = false
    activeSlashQuery.value = null
    mentionHighlight.value = 0
    return
  }
  activeAtMention.value = null
  const slashQ = detectSlashSkillQuery(instruction.value)
  if (slashQ !== null) {
    activeSlashQuery.value = slashQ
    manualSkillOpen.value = false
    skillHighlight.value = 0
    return
  }
  activeSlashQuery.value = null
}

watch(() => fieldScope.workItemId, () => {
  attachedDocPaths.value = []
  harnessMode.value = 'agent'
  includeActiveDoc.value = true
  closeHarnessPopovers()
})

const {questionDraft,position:readingPosition,revision:restoreRevision,loading:restoringChat,saving:chatSaving,saveError:chatSaveError,canRetry:canRetrySave}=memory

const answerDraftStatus=computed(()=>restoringChat.value?'正在恢复回答…':chatSaveError.value?'回答尚未保存':chatSaving.value?'正在保存…':questionDraft.value?.runId===run.value?.id&&questionDraft.value?.questionId===run.value?.question?.id&&questionDraft.value?.questionVersion===run.value?.question?.version?'回答已保留在本机':'填写后保留草稿，提交后才会继续')

const pendingContent=ref<HTMLElement>(),recoveryNotice=ref<HTMLElement>()

const pendingJump=computed(()=>receiptPending.value?'查看待确认操作':error.value?'查看错误提示':run.value?.question&&run.value.status==='waiting-input'?'查看待答问题':candidate.value?.status==='candidate'?'查看修改候选':'')

const pendingKey=computed(()=>JSON.stringify([pendingJump.value,run.value?.id,run.value?.question?.id,run.value?.question?.version,candidate.value?.id]))

const sendReview=ref<InstanceType<typeof AssistantSendReview>>()

function scrollChatTarget(target?:HTMLElement){

  const scroll=target?.closest<HTMLElement>('[data-testid="copilot-chat-view-scroll"]')

  if(target&&scroll)scroll.scrollTo({top:scroll.scrollTop+target.getBoundingClientRect().top-scroll.getBoundingClientRect().top-8,behavior:'instant'})

}

async function revealPending(){

  if(!pendingJump.value)return

  const focus=chatFocusRequest(),key=pendingKey.value

  const target=()=>receiptPending.value?pendingContent.value?.querySelector<HTMLButtonElement>('[data-field-receipt-retry]')||pendingContent.value:error.value?recoveryNotice.value:pendingContent.value

  await focus(target,()=>pendingKey.value===key,()=>scrollChatTarget(target()))

}

async function revealReview(){

  const text=reviewText.value

  await chatFocusRequest()(()=>sendReview.value?.element,()=>Boolean(text)&&reviewText.value===text,()=>scrollChatTarget(sendReview.value?.element))

}

async function returnToComposer(){await chatFocusRequest()(()=>composer.value)}

async function prepareReview(action:()=>Promise<void>){

  const focus=chatFocusRequest(),draft=instruction.value

  await action()

  const text=reviewText.value

  await focus(()=>sendReview.value?.element,()=>Boolean(text)&&reviewText.value===text&&reviewCurrent.value&&!busy.value&&!error.value&&instruction.value===draft,()=>scrollChatTarget(sendReview.value?.element))

}

const conversation=ref<HTMLElement>()

const saveStatus=computed(()=>restoringChat.value?'恢复会话中…':chatSaveError.value?'会话保存失败':chatSaving.value?'正在保存…':props.hasBook?'会话已保留在本机':'应用助笔')

const conversationButton=ref<HTMLButtonElement>(),conversationPanel=ref<HTMLElement|null>(null)

const conversationOpen=ref(false),conversationQuery=ref(''),renaming=ref(''),renameDraft=ref(''),removeConfirm=ref('')

const conversationPosition=ref({left:'0px',top:'0px',width:'320px',maxHeight:'400px'})

let removeTimer:ReturnType<typeof setTimeout>|undefined

const activeConversationTitle=computed(()=>{
  const raw=conversations.value.find(item=>item.id===activeConversationId.value)?.title||'当前对话'
  return parseHarnessDisplayTurn(raw).cleanText||raw
})

const visibleConversations=computed(()=>conversations.value.filter(item=>matchesConversation(conversationQuery.value,item)).slice().sort((a,b)=>new Date(b.updatedAt).getTime()-new Date(a.updatedAt).getTime()))

/** 历史列表按最近更新分桶：今天 / 昨天 / 本周 / 更早（成熟产品的通行做法）。 */
const conversationGroups=computed(()=>{
  const now=new Date(),startOfToday=new Date(now.getFullYear(),now.getMonth(),now.getDate()).getTime(),day=86400000
  const buckets=[
    {label:'今天',items:[] as typeof visibleConversations.value},
    {label:'昨天',items:[] as typeof visibleConversations.value},
    {label:'本周',items:[] as typeof visibleConversations.value},
    {label:'更早',items:[] as typeof visibleConversations.value}
  ]
  for(const item of visibleConversations.value){
    const time=new Date(item.updatedAt).getTime()
    const index=time>=startOfToday?0:time>=startOfToday-day?1:time>=startOfToday-day*7?2:3
    buckets[index].items.push(item)
  }
  return buckets.filter(bucket=>bucket.items.length)
})

function positionConversations(){

  const rect=conversationButton.value?.getBoundingClientRect();if(!rect)return

  const width=Math.min(340,window.innerWidth-24),top=Math.min(rect.bottom+8,window.innerHeight-160)

  conversationPosition.value={left:Math.max(12,Math.min(rect.left,window.innerWidth-width-12))+'px',top:top+'px',width:width+'px',maxHeight:Math.max(120,window.innerHeight-top-12)+'px'}

}

function closeConversations(){conversationPanel.value?.hidePopover()}

async function startNewConversation(){

  if(restoringChat.value||!props.hasBook)return

  // An empty conversation already is a new one; nothing is written for a second empty entry.

  if(!turns.value.length&&!instruction.value.trim()){composeNotice.value='当前对话还没有内容，直接写下第一条要求就可以。';closeConversations();return}

  const created=await newConversation()

  composeNotice.value=created?'已开始新对话，原对话保留在历史里。':'暂时无法新建对话，当前文字已保留。'

  if(!created)return

  conversationQuery.value='';closeConversations();await chatFocusRequest()(()=>composer.value)

}

async function switchConversation(id:string){

  if(id===activeConversationId.value){closeConversations();return}

  const opened=await openConversation(id)

  composeNotice.value=opened?'已打开这条对话，可以接着写。':'这条对话暂时无法读取，当前对话未改动。'

  if(!opened)return

  conversationQuery.value='';closeConversations()

}

function beginRename(id:string,title:string){

  renaming.value=id;renameDraft.value=title;removeConfirm.value=''

  void nextTick(()=>conversationPanel.value?.querySelector<HTMLInputElement>('input[data-rename]')?.select())

}

function commitRename(id:string){

  const title=renameDraft.value.trim();if(!title)return

  composeNotice.value=renameConversation(id,title)?'对话标题已更新。':'标题未更新，请稍后再试。'

  renaming.value=''

}

async function deleteConversation(id:string){

  // Deleting is a two-step action; the first click only arms the confirmation.

  if(removeConfirm.value!==id){removeConfirm.value=id;clearTimeout(removeTimer);removeTimer=setTimeout(()=>{removeConfirm.value=''},4000);return}

  removeConfirm.value='';clearTimeout(removeTimer)

  composeNotice.value=await removeConversation(id)?'已删除这条对话。':'这条对话暂时无法删除，记录未改动。'

}

watch([shown,mode,()=>props.page,()=>fieldScope.epoch],()=>{closeConversations();renaming.value='';removeConfirm.value='';conversationQuery.value=''})

onBeforeUnmount(()=>clearTimeout(removeTimer))

let composeVersion=0,focusVersion=0,disposed=false

function chatFocusRequest(){

  const ticket=++focusVersion,epoch=fieldScope.epoch,page=props.page,origin=document.activeElement

  return async(target:()=>HTMLElement|undefined,accept:()=>boolean=()=>true,after?:()=>void)=>{

    await nextTick()

    if(disposed||ticket!==focusVersion||epoch!==fieldScope.epoch||page!==props.page||!shown.value||mode.value!=='agent'||!accept())return false

    const active=document.activeElement

    // Only our own removed/hidden control may hand focus back through the body.

    if(active!==origin&&!(active===document.body&&(!origin?.isConnected||!origin.getClientRects().length)))return false

    const element=target()

    if(!element?.isConnected||!element.getClientRects().length||element.matches(':disabled')||element.closest('[inert]'))return false

    element.focus({preventScroll:true});after?.();return true

  }

}

const replyComparison=ref<InstanceType<typeof AssistantReplyComparison>>()

function locateReply(turn:AssistantTurn){

  if(!shown.value||mode.value!=='agent'||turn.role!=='assistant')return

  const index=turns.value.indexOf(turn)

  if(index<0)return

  const target=conversation.value?.querySelector<HTMLElement>(`:scope > .assistant-chat-message[data-turn-index="${index}"]`)

  const scroll=target?.closest<HTMLElement>('[data-testid="copilot-chat-view-scroll"]')

  if(!target?.getClientRects().length||!scroll)return

  scroll.scrollTo({top:scroll.scrollTop+target.getBoundingClientRect().top-scroll.getBoundingClientRect().top-8,behavior:'instant'})

  target.focus({preventScroll:true})

}

function editRequest(text:string){void compose(parseHarnessDisplayTurn(text).cleanText)}


watch(()=>fieldAssistantIntent.serial,async()=>{const focus=chatFocusRequest();portal.value=fieldRegistry.get(fieldAssistantIntent.key)?.element?.closest('dialog[open]') as HTMLDialogElement|null;open.value=true;mode.value='agent';await focus(()=>composer.value)})

watch(open,value=>{if(value){void assistant.refreshHistory();void assistant.refreshRuns()}})

async function submitQuestionAnswers(answers:AuthorAnswer[]){

  const focus=chatFocusRequest(),id=run.value?.id

  await assistant.submitAnswers(answers)

  await focus(()=>composer.value,()=>run.value?.id===id&&(run.value?.status==='running'||run.value?.status==='completed'))

}

const copied=ref<number|null>(null), copyError=ref(''), quoteError=ref(''), composeNotice=ref('')

const canSend=computed(()=>Boolean(instruction.value.trim()||pendingImage.value?.attachment)&&instruction.value.length<=assistantInstructionLimit&&!busy.value&&!applying.value&&!receiptPending.value&&!props.taskActive&&!waiting.value&&!answerBusy.value&&!restoringChat.value&&!reviewPreparing.value)

const taskStatusLabels={running:'生成中',completed:'修改建议已准备好',cancelled:'已停止',failed:'生成失败'}
const taskPhaseLabels={preparing:'冻结依据',generating:'请求模型',reviewing:'复核修改建议',validating:'校验候选',completed:'等待采用',cancelled:'已停止',failed:'未完成',interrupted:'已中断'}
const currentTask=computed(()=>assistant.task.value)
const taskProgress=computed(()=>currentTask.value?.progress)
const taskStatusLabel=computed(()=>{
  if(stopping.value)return '正在停止…'
  if(taskProgress.value?.phase==='interrupted')return '已中断'
  const status=currentTask.value?.status
  return status ? taskStatusLabels[status] || status : ''
})
const taskPhaseLabel=computed(()=>{
  const phase=taskProgress.value?.phase
  return phase ? taskPhaseLabels[phase] || phase : ''
})
const taskUpdatedLabel=computed(()=>{
  const value=taskProgress.value?.updatedAt || currentTask.value?.updatedAt
  if(!value)return ''
  const date=new Date(value)
  return Number.isFinite(date.getTime()) ? date.toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}) : '时间未记录'
})
const taskStale=computed(()=>{
  const value=taskProgress.value?.updatedAt || currentTask.value?.updatedAt
  return Boolean(value && currentTask.value?.status==='running' && Date.now()-new Date(value).getTime()>15_000)
})

const composerStatus=computed(()=>{

  if(receiptPending.value)return '文字已保留，本次操作记录待确认。'

  if(runStatusError.value)return '进度暂时无法读取，本轮处理可能仍在继续。'

  if(reviewPreparing.value)return '正在准备发送核对，输入内容会保留。'

  if(busy.value)return ''

  if(waiting.value){

    return ''

  }

  if(props.taskActive)return '写作仍在进行，可以先在这里写下下一条要求。'

  return run.value?.status==='cancelled'?'本轮已停止，可以修改要求后再次发送。':''

})

let capturedQuote:{index:number;text:string|null}|null=null,clipboardVersion=0

watch(instruction,()=>{quoteError.value='';composeNotice.value=''}, {flush:'sync'})

async function submitMessage(){
  if(!canSend.value)return
  if(!instruction.value.trim()&&pendingImage.value?.attachment)instruction.value='请查看这张图片。'
  // 附件 + 明确说"把这张图当背景"时直接在本机执行，不必等模型（工具链路补齐前的等价效果）。
  if(pendingImage.value&&wantsAttachedImageAsBackdrop(instruction.value)){instruction.value='';applyPendingImageAsBackdrop();return}
  // 附图随这条消息一起发给模型；发送成功（多出一轮对话）后清掉，避免下一轮重复发送。
  const before=turns.value.length
  await prepareReview(reviewText.value&&!reviewCurrent.value?assistant.previewContext:assistant.send)
  if(pendingImage.value&&turns.value.length>before)pendingImage.value=null
}

// 附件图在本机压缩：data URL 用于全站背景，另存一份更小的副本随消息发给模型。
const appearancePreferences = useAppearancePreferences()
const imageUndo = ref<AppearanceBackdrop | null>(null)
const imageBusy = ref(false), imageError = ref(''), imageDropActive = ref(false)
async function takeImageFile(file: File | null | undefined) {
  if (!file || imageBusy.value) return
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) { imageError.value = '只支持 PNG / JPEG / WebP 图片。'; return }
  imageBusy.value = true; imageError.value = ''
  try {
    const name = file.name || '粘贴的图片'
    const dataUrl = await importBackdropImage(file)
    // 模型看不到这张图时，这条消息就只剩文字；副本压不到上限时只保留「设为背景」。
    const attachment = await assistantImageAttachment(dataUrl, name)
    pendingImage.value = { dataUrl, name, attachment }
    if (!attachment) composeNotice.value = '这张图片太大，只能设为背景，不会随消息发送。'
  } catch (cause) {
    imageError.value = cause instanceof Error ? cause.message : '图片读取失败，请重试。'
  } finally { imageBusy.value = false }
}
function takeImageFromClipboard(event: ClipboardEvent) {
  const file = [...(event.clipboardData?.files ?? [])].find(item => item.type.startsWith('image/'))
  if (file) { event.preventDefault(); void takeImageFile(file) }
}
function takeImageFromDrop(event: DragEvent) {
  imageDropActive.value = false
  const file = [...(event.dataTransfer?.files ?? [])].find(item => item.type.startsWith('image/'))
  if (file) void takeImageFile(file)
}
function pickImage(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  void takeImageFile(file)
}
function applyPendingImageAsBackdrop() {
  const image = pendingImage.value
  if (!image) return
  imageUndo.value = { ...appearancePreferences.backdrop.value }
  appearancePreferences.setBackdrop({ image: image.dataUrl, mode: 'image' })
  pendingImage.value = null
  composeNotice.value = '已把你上传的图片设为背景：我的作品、作品首页与写作界面都会使用它。'
  notificationStore.snackbar(
    '已将图片设为全局工作台背景壁纸',
    { label: '撤销', onClick: undoImageBackdrop },
    { id: 'backdrop-image-applied', tone: 'success' }
  )
}
function undoImageBackdrop() {
  const previous = imageUndo.value
  if (!previous) return
  appearancePreferences.setBackdrop(previous)
  imageUndo.value = null
  composeNotice.value = '已撤销，背景恢复到之前的设置。'
}
function composerKeydown(event:KeyboardEvent){
  if (event.isComposing || event.keyCode === 229) return

  if (mentionPopoverOpen.value && mentionItems.value.length > 0) {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      mentionHighlight.value = (mentionHighlight.value + 1) % mentionItems.value.length
      return
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault()
      mentionHighlight.value = (mentionHighlight.value - 1 + mentionItems.value.length) % mentionItems.value.length
      return
    }
    if ((event.key === 'Enter' && !event.ctrlKey && !event.metaKey) || event.key === 'Tab') {
      event.preventDefault()
      const chosen = mentionItems.value[mentionHighlight.value]
      if (chosen) attachHarnessDocument(chosen)
      return
    }
    if (event.key === 'Escape') {
      event.preventDefault()
      closeHarnessPopovers()
      return
    }
  }

  if (skillPopoverOpen.value && skillItems.value.length > 0) {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      skillHighlight.value = (skillHighlight.value + 1) % skillItems.value.length
      return
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault()
      skillHighlight.value = (skillHighlight.value - 1 + skillItems.value.length) % skillItems.value.length
      return
    }
    if ((event.key === 'Enter' && !event.ctrlKey && !event.metaKey) || event.key === 'Tab') {
      event.preventDefault()
      const chosen = skillItems.value[skillHighlight.value]
      if (chosen) applyHarnessSlashSkill(chosen)
      return
    }
    if (event.key === 'Escape') {
      event.preventDefault()
      closeHarnessPopovers()
      return
    }
  }

  if (event.key === 'Escape' && (mentionPopoverOpen.value || skillPopoverOpen.value)) {
    event.preventDefault()
    closeHarnessPopovers()
    return
  }

  if(event.key==='Enter'&&(event.ctrlKey||event.metaKey)){event.preventDefault();closeHarnessPopovers();void submitMessage()}

}

function selectedMessageText(event:Event){

  const body=(event.currentTarget as HTMLElement).closest('article')?.querySelector('.assistant-message-body')

  const selection=window.getSelection()

  if(!body||!selection||selection.isCollapsed||!selection.rangeCount)return null

  const range=selection.getRangeAt(0)

  return body.contains(range.startContainer)&&body.contains(range.endContainer)?selection.toString():null

}

function captureQuote(index:number,event:Event){capturedQuote={index,text:selectedMessageText(event)}}

async function quoteTurn(index:number,event:Event){

  const turn=turns.value[index];if(!turn)return

  copyError.value=''

  const fromPointer=event instanceof MouseEvent&&event.detail>0&&capturedQuote?.index===index

  const selection=fromPointer?capturedQuote!.text:selectedMessageText(event);capturedQuote=null

  const result=appendAssistantQuote(instruction.value,selection??turn.content,turn.role)

  if(result.value===undefined){quoteError.value=result.error;return}

  const focus=chatFocusRequest(),value=result.value

  instruction.value=value;quoteError.value=''

  await focus(()=>composer.value,()=>instruction.value===value,()=>composer.value?.setSelectionRange(value.length,value.length))

}

watch(turns,()=>{clipboardVersion++;copied.value=null;copyError.value='';quoteError.value='';capturedQuote=null})

async function copyTurn(index:number){

  const turn=turns.value[index];if(!turn)return

  copied.value=null

  const ticket=++clipboardVersion,epoch=fieldScope.epoch,text=turn.content

  const current=()=>ticket===clipboardVersion&&epoch===fieldScope.epoch&&shown.value&&mode.value==='agent'&&turns.value[index]===turn&&turn.content===text

  quoteError.value=''

  try{if(await copyAssistantText(text,current)){copied.value=index;copyError.value=''}}catch{if(current())copyError.value='复制未完成，可以直接选择文字复制。'}

}

function panelKeydown(event:KeyboardEvent){

  if(event.isComposing||event.keyCode===229)return

  if(event.key==='Escape')event.stopPropagation()

}

watch([shown, floatingEnabled], async ([visible, enabled]) => {

  if (visible && enabled) { await nextTick(); if (shown.value && floatingEnabled.value) floating.raise() }

}, { flush: 'post' })

function closePortal(event:Event){if(event.target===portal.value){portal.value=null;closeAssistant()}}

onMounted(()=>document.addEventListener('close',closePortal,true))

function closeAssistant(){composeVersion++;focusVersion++;composeNotice.value='';open.value=false}

watch([shown,mode],([visible,tab],[wasVisible,previousTab])=>{
  if(previousTab!==tab&&tab!=='agent')mode.value='agent'
  if(wasVisible&&!visible){composeVersion++;focusVersion++;composeNotice.value=''}
}, {flush:'sync'})

watch([()=>props.page,()=>fieldScope.epoch],()=>{composeVersion++;focusVersion++;composeNotice.value=''}, {flush:'sync'})

onBeforeUnmount(()=>{disposed=true;composeVersion++;focusVersion++;clipboardVersion++;document.removeEventListener('close',closePortal,true)})

async function compose(text:string){

  const version=++composeVersion,epoch=fieldScope.epoch,focus=chatFocusRequest()

  if(!await memory.ready()||disposed||version!==composeVersion||epoch!==fieldScope.epoch)return false

  const previous=instruction.value,result=appendAssistantRequest(previous,text)

  copyError.value='';quoteError.value='';composeNotice.value=''

  if(result.value===undefined){quoteError.value=result.error;return false}

  open.value=true;mode.value='agent';instruction.value=result.value

  composeNotice.value=''

  return focus(()=>composer.value,()=>version===composeVersion&&instruction.value===result.value,()=>composer.value?.setSelectionRange(instruction.value.length,instruction.value.length))

}

async function sendInstruction(text:string){if(await compose(text)&&instruction.value===text)await submitMessage()}

defineExpose({sendInstruction,compose})

</script>

<template>

  <Teleport :disabled="!portal && !hostTarget" :to="portal || hostTarget || 'body'">

  <Transition name="workbench-drawer">

    <aside ref="floatingSurface" :data-floating-window="floatingEnabled ? 'assistant' : undefined" :data-window-front="floating.front.value" :data-window-pinned="floatingEnabled && pinned ? 'true' : undefined" :data-window-dragging="floating.dragging.value" @pointerdown.capture="floating.raise" v-show="shown" :inert="!shown || undefined" :aria-hidden="!shown" id="assistant-drawer" class="assistant-panel global-assistant-host assistant-workspace" :style="floating.style.value" :class="{'application-assistant':!hasBook,'dialog-assistant':Boolean(portal),'editor-tab-assistant':placement==='editor-tab'}" role="complementary" aria-label="AI 创作对话" data-testid="assistant-sidebar" :data-layout="placement || 'sidebar'" @keydown="panelKeydown">

    <WindowChrome v-if="floatingEnabled" kind="assistant" title="智能助笔" :maximized="floating.maximized.value" :error="floating.error.value" @begin="floating.begin" @keyboard="floating.keyboard" @reset="floating.reset" @maximize="floating.maximize" @close="closeAssistant">
      <template #tools>
        <button type="button" class="assistant-header-tool assistant-pin-trigger" :aria-pressed="pinned" :aria-label="pinned ? '取消置顶智能助笔' : '置顶智能助笔'" :title="pinned ? '取消置顶' : '置顶'" data-testid="assistant-pin-toggle" @click="pinned = !pinned"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 3l5 5-3 1-3 3v4l-3 1-5-5 1-3h4l3-3zM9 15l-6 6"/></svg></button>
        <button v-if="hasBook" ref="conversationButton" type="button" class="assistant-header-tool assistant-history-trigger" :aria-expanded="conversationOpen" :aria-label="`当前对话：${activeConversationTitle}；打开历史对话（共 ${conversations.length} 个）`" title="历史对话" data-testid="assistant-conversation-bar" popovertarget="assistant-conversations" @click="positionConversations"><StudioIcon name="history" :size="16"/></button>
        <button v-if="hasBook" type="button" class="assistant-header-tool" data-testid="assistant-new-conversation" aria-label="新建对话" title="新建对话" :disabled="restoringChat" @click="startNewConversation"><StudioIcon name="plus" :size="17"/></button>
      </template>
    </WindowChrome>

    <header v-if="!floatingEnabled" class="assistant-header"><div class="assistant-brand"><WorkbenchIcon name="ai-chat" :size="15"/><span class="assistant-brand-title">{{ activeConversationTitle }}</span><span class="assistant-save-indicator" role="status" :title="saveStatus" :aria-label="saveStatus" :data-pending="restoringChat||chatSaving" :data-error="Boolean(chatSaveError)"></span></div><div class="assistant-header-actions"><button v-if="hasBook && placement !== 'floating'" type="button" class="assistant-header-tool" data-testid="assistant-popout-window" aria-label="弹出为独立浮动窗口" title="弹出为独立浮动窗口（不占用编辑区）" @click="emit('openTab')"><WorkbenchIcon name="expand-tab" :size="14"/></button><button v-if="hasBook && placement === 'floating'" type="button" class="assistant-header-tool" data-testid="assistant-dock-to-sidebar" aria-label="停靠回右侧边栏" title="停靠回右侧边栏" @click="emit('dockSidebar')"><WorkbenchIcon name="dock-right" :size="14"/></button><button v-if="hasBook" ref="conversationButton" type="button" class="assistant-header-tool assistant-history-trigger" :aria-expanded="conversationOpen" :aria-label="`当前对话：${activeConversationTitle}；打开历史对话（共 ${conversations.length} 个）`" title="历史对话" data-testid="assistant-conversation-bar" popovertarget="assistant-conversations" @click="positionConversations"><StudioIcon name="history" :size="15"/></button><button v-if="hasBook" type="button" class="assistant-header-tool" data-testid="assistant-new-conversation" aria-label="新建对话" title="新建对话" :disabled="restoringChat" @click="startNewConversation"><WorkbenchIcon name="plus" :size="14"/></button><button v-if="placement !== 'floating'" type="button" class="assistant-header-tool" aria-label="关闭智能助笔侧栏" title="收起侧栏" @click="closeAssistant"><WorkbenchIcon name="close" :size="14"/></button></div></header>

    <div class="assistant-panel-body">

      <section v-show="mode==='agent'" class="assistant-mode-page assistant-agent-page" data-testid="assistant-agent-page">

        <section class="field-assistant" data-testid="field-assistant-panel">

          <section id="assistant-conversations" ref="conversationPanel" popover="auto" class="assistant-conversation-popover" data-testid="assistant-conversation-popover" aria-label="历史对话" :style="conversationPosition" @toggle="conversationOpen=($event.target as HTMLElement).matches(':popover-open')" @keydown.esc.stop>

            <header><strong>历史对话</strong><small class="assistant-conversation-hint" title="快捷键：Ctrl / ⌘ + K">Ctrl K</small><span>{{ conversations.length }} 个</span><button type="button" popovertarget="assistant-conversations" popovertargetaction="hide" aria-label="关闭历史对话"><StudioIcon name="close" :size="16"/></button></header>

            <button type="button" class="assistant-conversation-create" data-testid="assistant-conversation-create" :disabled="restoringChat" @click="startNewConversation"><StudioIcon name="plus" :size="15"/>新建对话</button>

            <label class="assistant-conversation-search"><span class="visually-hidden">搜索历史对话</span><input ref="searchInput" v-model="conversationQuery" type="search" maxlength="64" placeholder="搜索对话标题" aria-label="搜索历史对话"></label>

            <p v-if="!visibleConversations.length" class="assistant-conversation-empty">{{ conversationQuery.trim()?'没有匹配的对话。':'还没有历史对话；发送第一条要求后会自动保留。' }}</p>

            <div v-else class="assistant-conversation-groups">

              <section v-for="group in conversationGroups" :key="group.label" class="assistant-conversation-group">

                <h3 class="assistant-conversation-group-title">{{ group.label }}</h3>

                <ul class="assistant-conversation-list">

                  <li v-for="item in group.items" :key="item.id" :class="{active:item.id===activeConversationId}">

                    <form v-if="renaming===item.id" class="assistant-conversation-rename" @submit.prevent="commitRename(item.id)"><input v-model="renameDraft" data-rename type="text" maxlength="40" aria-label="对话标题" @keydown.esc.prevent="renaming=''"><button type="submit" :disabled="!renameDraft.trim()">保存</button><button type="button" @click="renaming=''">取消</button></form>

                    <template v-else><button type="button" class="assistant-conversation-open" :aria-current="item.id===activeConversationId?'true':undefined" :data-testid="`assistant-conversation-${item.id}`" @click="switchConversation(item.id)"><b>{{ item.title }}</b><small>{{ conversationDate(item.updatedAt) }} · {{ item.turnCount }} 条{{ item.id===activeConversationId?' · 当前':'' }}</small></button><span class="assistant-conversation-actions"><button type="button" :aria-label="`重命名对话：${item.title}`" title="重命名" @click="beginRename(item.id,item.title)">✎</button><button type="button" :data-confirm="removeConfirm===item.id" :aria-label="removeConfirm===item.id?`确认删除对话：${item.title}`:`删除对话：${item.title}`" :title="removeConfirm===item.id?'再点一次删除':'删除'" @click="deleteConversation(item.id)">{{ removeConfirm===item.id?'确认':'✕' }}</button></span></template>

                  </li>

                </ul>

              </section>

            </div>

          </section>


          <AssistantChatSurface :turns="turns" :busy="busy" :position="readingPosition" :restore-revision="restoreRevision" :scope-epoch="fieldScope.epoch" :loading="restoringChat" :visible="shown&&mode==='agent'" @position="readingPosition=$event">

          <div ref="conversation" class="assistant-conversation" aria-label="助笔对话记录">

            <div v-if="!turns.length&&!candidate" class="field-assistant-intro"><h3>.md 创作 Agent · 读写协同工作台</h3><p class="assistant-starter-hint">支持键入 <code>@</code> 附加任意 `.md` 文档、键入 <code>/</code> 调出快捷创作技能，并在底部切换 <b>Agent 读写 / Plan 规划 / Ask 问答</b> 模式。</p><div class="assistant-starters"><button type="button" @click="compose('帮我确定作品定义与每卷章数规划，重点打磨核心设想、主角目标和冲突悬念。我的初步构想是：')">1. 作品定义与每卷章数</button><button type="button" @click="compose('帮我构建本书《设定/世界观.md》《设定/人物设定.md》《设定/境界与力量.md》与《设定/伏笔与关系.md》：')">2. 世界观·人物·境界·伏笔</button><button type="button" @click="compose('结合当前作品定义与设定，先帮我起草《总纲.md》与分卷脉络，准备逐卷生成详细章纲：')">3. 规划总纲与分卷章纲</button><button v-if="hasChapter" type="button" @click="compose('结合本章详细章纲、伏笔关系和已有前文，帮我续写或润色接下来的正文情节。希望突出：')">4. 结合章纲续写本章正文</button><button v-else type="button" @click="compose('先与我推敲开篇第一章的切入场景、人物出场与冲突钩子，暂不改写正式文档。我的想法是：')">4. 推敲开篇第一章切入点</button></div></div>

            <article v-for="(turn,index) in turns" :key="index" class="assistant-chat-message" :class="turn.role" :data-turn-index="index" tabindex="-1" :data-speaker="turn.role" :data-answer-submission="turn.answerSubmissionId" :aria-label="turn.answerSubmissionId?'你已提交的回答':turn.role==='user'?'你发送的消息':'智能助笔回复'">

              <header class="assistant-message-meta" :class="{'assistant-message-reading-header':turn.role==='assistant'}">

                <span class="assistant-speaker"><span class="assistant-speaker-mark" aria-hidden="true"><StudioIcon v-if="turn.role==='assistant'" name="spark" :size="13"/><svg v-else width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="8" r="3.5"/><path d="M5 21v-2a7 7 0 0 1 14 0v2"/></svg></span><b>{{ turn.role==='user'?(turn.answerSubmissionId?'你 · 回答':'你'):'智能助笔' }}</b></span>

                <span v-if="turn.role==='user'&&parseHarnessDisplayTurn(turn.content).mode!=='agent'" class="assistant-harness-mode-pill">{{ parseHarnessDisplayTurn(turn.content).mode.toUpperCase() }}</span>
                <span v-if="turn.answerSubmissionId" class="assistant-message-count">已提交回答</span><span v-if="turn.incomplete" class="assistant-message-count">未完成片段</span><span class="assistant-message-count">{{ assistantCharacterCount(turn.role==='user'?parseHarnessDisplayTurn(turn.content).cleanText:turn.content).toLocaleString() }} 字</span>

                <div v-if="turn.role==='assistant'" class="assistant-message-actions"><button type="button" :aria-label="`复制第 ${index+1} 条消息`" @click="copyTurn(index)">{{ copied===index?'已复制':'复制' }}</button><button type="button" :aria-label="`引用第 ${index+1} 条消息`" title="引用到输入框；可先选中消息中的几句话" @pointerdown="captureQuote(index,$event)" @click="quoteTurn(index,$event)">引用</button></div>

              </header>

              <div v-if="turn.role==='user'&&parseHarnessDisplayTurn(turn.content).attachedPaths.length" class="assistant-turn-context-chips">
                <button v-for="refPath in parseHarnessDisplayTurn(turn.content).attachedPaths" :key="refPath" type="button" class="assistant-turn-doc-pill" :title="`打开 ${refPath}`" @click="emit('openMarkdownPath', refPath)">
                  <WorkbenchIcon name="file-md" :size="11" />
                  <span>@{{ refPath.split('/').at(-1) }}</span>
                </button>
              </div>

              <div class="assistant-message-body"><AssistantDocument v-if="turn.role==='assistant'" :content="turn.content"/><p v-else>{{ parseHarnessDisplayTurn(turn.content).cleanText }}</p></div>

              <details v-if="turn.tools?.length" class="assistant-tool-receipt" :open="turn.tools.length <= 3">
                <summary>已完成 {{ turn.tools.length }} 步工作区操作</summary>
                <ol class="harness-trace-list">
                  <li v-for="(step,i) in turn.tools" :key="i" class="harness-trace-item">
                    <template v-for="(seg, sIdx) in splitToolTraceSegments(step)" :key="sIdx">
                      <button
                        v-if="seg.mdPath"
                        type="button"
                        class="harness-trace-file-link"
                        :title="`点击在编辑器打开 ${seg.mdPath}`"
                        @click="emit('openMarkdownPath', seg.mdPath!)"
                      >
                        {{ seg.text }}
                      </button>
                      <span v-else>{{ seg.text }}</span>
                    </template>
                  </li>
                </ol>
              </details>

              <footer v-if="turn.role==='user'" class="assistant-message-actions"><button type="button" :aria-label="`复制第 ${index+1} 条消息`" @click="copyTurn(index)">{{ copied===index?'已复制':'复制' }}</button><button type="button" :aria-label="`引用第 ${index+1} 条消息`" title="引用到输入框；可先选中消息中的几句话" @pointerdown="captureQuote(index,$event)" @click="quoteTurn(index,$event)">引用</button><button v-if="!turn.answerSubmissionId" type="button" @click="editRequest(turn.content)">编辑后再发</button></footer>

            </article>

            <article v-if="busy&&run?.partial" class="assistant-chat-message assistant assistant-streaming"><header class="assistant-message-meta">智能助笔 · {{ runStatusError?'进度待刷新':'正在回复' }}</header><div class="assistant-message-body"><AssistantDocument :content="run.partial"/></div></article>

            <article v-else-if="busy" class="assistant-chat-message assistant assistant-streaming" data-testid="assistant-run-progress" role="status"><header class="assistant-message-meta">智能助笔 · {{ taskStatusLabel || '正在处理' }}</header><div class="assistant-message-body"><p>{{ taskProgress?.message || progressText||'正在处理本轮要求……' }}</p><small v-if="taskPhaseLabel">阶段：{{ taskPhaseLabel }}</small><small v-if="taskUpdatedLabel">最近更新：{{ taskUpdatedLabel }}<span v-if="taskStale"> · 暂无新进展，状态待核实</span></small></div></article>

            <article v-if="error&&!turns.some(turn=>turn.role==='assistant'&&turn.content===error)" class="assistant-chat-message assistant assistant-error-message" role="alert"><header class="assistant-message-meta">智能助笔 · 本轮未完成</header><div class="assistant-message-body"><p>{{ error }}</p><small>可以编辑上方的要求后再次发送。</small></div></article>

            <AssistantReplyComparison ref="replyComparison" :turns="turns" :scope-epoch="fieldScope.epoch" :active="shown&&mode==='agent'" @locate="locateReply"/>

            <div ref="pendingContent" class="assistant-pending-content" data-testid="assistant-pending-content" tabindex="-1" :aria-label="pendingJump || '本轮处理结果'">

            <div v-if="pendingJump" class="assistant-pending-actions"><button type="button" data-testid="assistant-reveal-pending" @click="revealPending">{{ pendingJump }} ↑</button></div>

            <AuthorQuestionCard v-if="run?.question && run.status==='waiting-input'" v-model:draft="questionDraft" :run-id="run.id" :draft-status="answerDraftStatus" :question="run.question" :book-title="run.bookTitle" :busy="answerBusy" :unavailable="Boolean(runStatusError)||refreshingRun" :needs-resume="run.needsResume" @submit="submitQuestionAnswers" @defer="closeAssistant" @cancel="assistant.cancel" @resume="assistant.resumeRun"/>

            <article v-if="currentTask && (currentTask.status==='running'||currentTask.status==='completed'||currentTask.status==='cancelled'||currentTask.status==='failed')" class="assistant-chat-message assistant assistant-task-status-card" data-testid="assistant-field-task-status" :data-status="currentTask.status" role="status">
              <header class="assistant-message-meta"><b>智能助笔 · {{ taskStatusLabel }}</b><span v-if="taskPhaseLabel">{{ taskPhaseLabel }}</span></header>
              <div class="assistant-message-body"><p>{{ taskProgress?.message || currentTask.error || (currentTask.status==='cancelled' ? '本轮已停止。当前输入没有改变，可以修改要求后再次发送。' : currentTask.status==='completed' ? '修改建议已准备好，请核对后采用。' : '正在准备修改建议。') }}</p>
              <small v-if="taskUpdatedLabel">最近更新：{{ taskUpdatedLabel }}<span v-if="taskStale"> · 暂无新进展，状态待核实</span></small>
              <details v-if="currentTask.status==='failed'&&currentTask.error"><summary>错误详情</summary><p>{{ currentTask.error }}</p></details></div>
              <footer class="assistant-task-status-actions"><button v-if="currentTask.status==='running'" type="button" class="control-button secondary" :disabled="stopping" @click="assistant.cancel">{{ stopping ? '正在停止…' : '停止任务' }}</button><button v-if="runStatusError" type="button" class="control-button secondary" :disabled="refreshingRun" @click="assistant.refreshRunStatus">{{ refreshingRun ? '正在读取…' : '重新读取状态' }}</button></footer>
            </article>

            <section v-else-if="waiting&&!busy" class="assistant-run-wait" role="status"><p>{{ run?.message }}</p><button v-if="run?.needsResume || run?.status==='paused-limit' || run?.handoff?.result.kind==='navigate'" type="button" class="control-button primary" :disabled="answerBusy||Boolean(runStatusError)||refreshingRun" @click="assistant.resumeRun">核对后继续</button><button type="button" class="control-button secondary" @click="assistant.cancel">停止处理</button></section>

            <FieldAssistantCandidate v-if="candidate" :candidate="candidate" :current="currentCandidate" :busy="applying||(!receiptPending&&(Boolean(runStatusError)||refreshingRun))" :confirmation-pending="receiptPending" :has-undo="Boolean(undo)" :can-undo="canUndo" :message="message" @apply="assistant.apply" @undo="assistant.undoApply" @retry="assistant.retryReceipt"/>

            <button v-if="candidate?.status==='candidate' && !receiptPending && api.reject" type="button" class="control-button secondary" :disabled="applying||Boolean(runStatusError)||refreshingRun" @click="assistant.rejectCandidate">不用这份候选</button>

            </div>

            <div v-if="hasChapter" class="assistant-prose-results"><slot name="prose"/></div>

            <AssistantSendReview v-if="reviewText" ref="sendReview" :text="reviewText" :current="reviewCurrent" @return-input="returnToComposer"/>



          </div>

          <template #composer><form class="field-assistant-composer" :class="{ 'image-drop-active': imageDropActive }" @submit.prevent="submitMessage" @paste="takeImageFromClipboard" @dragover.prevent="imageDropActive = true" @dragleave="imageDropActive = false" @drop.prevent="takeImageFromDrop">
            <div class="assistant-composer-surface" data-testid="assistant-composer-surface">
              <AgentHarnessComposerBar
                v-if="hasBook"
                section="context"
                :mode="harnessMode"
                :active-doc="activeDoc ?? null"
                :include-active-doc="includeActiveDoc"
                :selected-characters="selectedCharacters || 0"
                :attached-docs="attachedDocs"
                :mention-open="mentionPopoverOpen"
                :mention-items="mentionItems"
                :mention-highlight="mentionHighlight"
                :skill-open="skillPopoverOpen"
                :skill-items="skillItems"
                :skill-highlight="skillHighlight"
                :model-choices="modelChoices ?? []"
                :selected-model-key="selectedModelKey"
                @update:mode="harnessMode = $event"
                @update:include-active-doc="includeActiveDoc = $event"
                @update:selected-model-key="selectedModelKey = $event"
                @toggle-mention-picker="toggleMentionPicker"
                @toggle-skill-picker="toggleSkillPicker"
                @select-mention="attachHarnessDocument"
                @remove-attached="removeAttachedDocument"
                @open-doc="emit('openMarkdownPath', $event)"
                @select-skill="applyHarnessSlashSkill"
                @close-popovers="closeHarnessPopovers"
              />
              <textarea id="assistant-message-draft" ref="composer" :disabled="restoringChat" v-model="instruction" data-testid="field-assistant-instruction" aria-label="给智能助笔发送消息" :maxlength="assistantInstructionLimit" rows="1" :placeholder="hasBook ? '输入写作要求（@ 引用 .md 文档，/ 选择快捷技能）…' : '写下你的要求…'" @input="onComposerInput" @keydown="composerKeydown"></textarea>
              <footer class="assistant-composer-toolbar">
                <AgentHarnessComposerBar
                  v-if="hasBook"
                  section="controls"
                  :mode="harnessMode"
                  :active-doc="activeDoc ?? null"
                  :include-active-doc="includeActiveDoc"
                  :selected-characters="selectedCharacters || 0"
                  :attached-docs="attachedDocs"
                  :mention-open="false"
                  :mention-items="[]"
                  :mention-highlight="0"
                  :skill-open="false"
                  :skill-items="[]"
                  :skill-highlight="0"
                  :model-choices="modelChoices ?? []"
                  :selected-model-key="selectedModelKey"
                  @update:mode="harnessMode = $event"
                  @update:include-active-doc="includeActiveDoc = $event"
                  @update:selected-model-key="selectedModelKey = $event"
                  @toggle-mention-picker="toggleMentionPicker"
                  @toggle-skill-picker="toggleSkillPicker"
                  @select-mention="attachHarnessDocument"
                  @remove-attached="removeAttachedDocument"
                  @open-doc="emit('openMarkdownPath', $event)"
                  @select-skill="applyHarnessSlashSkill"
                  @close-popovers="closeHarnessPopovers"
                />
                <label class="assistant-image-pick" :title="imageBusy ? '正在处理图片' : '添加图片：可粘贴、拖入或选择'" :aria-label="imageBusy ? '正在处理图片' : '添加图片'"><input type="file" accept="image/png,image/jpeg,image/webp" data-testid="assistant-image-input" @change="pickImage" /><StudioIcon name="plus" :size="16"/></label>
                <div v-if="pendingImage" class="assistant-image-chip" data-testid="assistant-image-chip">
                  <img :src="pendingImage.dataUrl" alt="" draggable="false" />
                  <span><b>{{ pendingImage.name }}</b><small>{{ pendingImage.attachment ? '随消息发送' : '仅用于背景' }}</small></span>
                  <button type="button" data-testid="assistant-image-apply" aria-label="设为背景" title="设为背景" @click="applyPendingImageAsBackdrop"><StudioIcon name="manuscript" :size="14"/></button>
                  <button type="button" aria-label="移除这张图片" title="移除" @click="pendingImage = null"><StudioIcon name="close" :size="13"/></button>
                </div>
                <span v-if="imageBusy || imageDropActive" class="assistant-composer-hint" role="status">{{ imageBusy ? '正在处理图片…' : '松开以添加图片' }}</span>
                <span v-else-if="!hasBook" class="assistant-composer-shortcut" aria-hidden="true">Ctrl+Enter 发送</span>
                <UiButton v-if="busy&&!reviewPreparing" variant="secondary" size="sm" type="button" class="assistant-composer-action" :disabled="stopping" @click="assistant.cancel" aria-label="停止生成" title="停止生成">{{ stopping ? '停止中' : '停止' }}</UiButton><UiButton v-else variant="primary" size="sm" type="submit" class="assistant-composer-action" data-testid="send-field-assistant" :disabled="!canSend&&!reviewPreparing" :aria-disabled="!canSend" :aria-label="reviewPreparing?'准备核对':reviewText?(reviewCurrent?'确认发送':'更新核对'):'发送给智能助笔'" :title="reviewPreparing?'准备核对':reviewText?(reviewCurrent?'确认发送':'更新核对'):'发送 (Ctrl+Enter)'"><span>发送</span></UiButton>
              </footer>
            </div>
            <UiAlert v-if="imageError" tone="danger" density="compact" :description="imageError" />
            <p v-if="imageUndo" class="assistant-image-undo" role="status" data-testid="assistant-image-undo-bar">背景已更换。<button type="button" data-testid="assistant-image-undo" @click="undoImageBackdrop">撤销</button></p>
            <UiAlert v-if="chatSaveError" tone="danger" density="compact" :description="chatSaveError">
              <template v-if="canRetrySave" #actions><button type="button" class="vsc-inline-btn" @click="memory.retry">重试保存</button></template>
            </UiAlert>
            <div v-if="composerStatus||runStatusError||error||copyError||quoteError||composeNotice||reviewText||imageUndo" class="assistant-composer-status" data-testid="assistant-composer-status">
              <p v-if="composerStatus" class="assistant-chat-progress" role="status">{{ composerStatus }}</p>
              <div v-if="runStatusError||(reviewText&&!busy)" class="assistant-status-actions">
                <button v-if="runStatusError" type="button" data-testid="assistant-refresh-status" :disabled="refreshingRun" @click="assistant.refreshRunStatus">{{ refreshingRun?'正在读取…':'重新读取状态' }}</button>
                <button v-if="reviewText&&!busy" type="button" data-testid="assistant-reveal-review" @click="revealReview">查看发送核对 ↑</button>
              </div>
              <p v-if="runStatusError" class="field-assistant-error" role="alert">{{ runStatusError }} 已保留本轮文字，重新读取不会重发要求。</p>
              <p v-if="reviewText&&!busy" role="status">{{ reviewCurrent?'发送内容已准备好，核对后确认发送。':'要求或资料已变化，请更新核对后再发送。' }}</p>
              <p v-if="copyError||quoteError" role="status">{{ copyError||quoteError }}</p>
            </div>
            <ApplicationModelSettings v-if="!hasBook" :api="api"/>
          </form></template>

          </AssistantChatSurface>

        </section>

      </section>

    </div>

  </aside>

  </Transition>

  </Teleport>

</template>



<style scoped>

:global(.global-assistant-host.assistant-workspace .assistant-composer-surface > textarea) {
  height:auto!important;min-height:40px!important;max-height:160px!important;field-sizing:content;overflow-y:auto;
}
:global(.global-assistant-host.assistant-workspace .assistant-composer-surface:focus-within) {
  border-color:var(--vsc-accent,var(--jade))!important;box-shadow:none!important;
}
:global(.narrative-terminal.redesigned-studio .global-assistant-host.assistant-workspace .assistant-composer-surface > textarea:focus-visible) {
  outline:0!important;box-shadow:none!important;border-color:transparent!important;
}
:global(.global-assistant-host.assistant-workspace .floating-window-tools .assistant-header-tool) {
  display:grid;place-items:center;flex:none;width:30px;min-width:30px;height:30px;min-height:30px;padding:0;
  border:0;border-radius:7px;background:transparent;color:var(--muted);
}
:global(.global-assistant-host.assistant-workspace .floating-window-tools .assistant-header-tool:hover) {
  background:var(--surface-muted);color:var(--ink);
}
:global(.global-assistant-host.assistant-workspace .floating-window-tools .assistant-header-tool:focus-visible) {
  outline:2px solid var(--jade);outline-offset:2px;
}
:global(.studio.windowed-workspace > [data-floating-window="assistant"] > .floating-window-chrome) {
  background:var(--surface)!important;border-bottom:1px solid var(--line)!important;box-shadow:0 1px 0 var(--surface);
}

button[aria-disabled="true"]{opacity:.55;cursor:not-allowed}

.assistant-task-status-card{display:grid;gap:.4rem;margin:.75rem 0;padding:.75rem;border:1px solid var(--line);border-inline-start:3px solid var(--jade);border-radius:8px;background:var(--surface-muted);color:var(--ink)}
.assistant-task-status-card[data-status="failed"]{border-inline-start-color:var(--cinnabar)}
.assistant-task-status-card[data-status="cancelled"]{border-inline-start-color:var(--muted)}
.assistant-task-status-card header{display:flex;align-items:baseline;justify-content:space-between;gap:.75rem;font-size:.82rem}
.assistant-task-status-card header span,.assistant-task-status-card small{color:var(--muted);font-size:.7rem}
.assistant-task-status-card p{margin:0;font-size:.78rem;line-height:1.6;white-space:pre-wrap;overflow-wrap:anywhere}
.assistant-task-status-card details{font-size:.72rem;color:var(--muted)}
.assistant-task-status-card dl{display:grid;gap:.25rem;margin:.4rem 0 0}.assistant-task-status-card dl div{display:flex;gap:.5rem}.assistant-task-status-card dt{min-width:4.5rem}.assistant-task-status-card dd{margin:0;color:var(--ink)}
.assistant-task-status-actions{display:flex;gap:.4rem;flex-wrap:wrap}
.assistant-task-status-actions button{font-size:.72rem;padding:.3rem .55rem}


/* 附件图：只在本机压缩保存，点「设为背景」才写入全站背景。 */
.assistant-composer-surface{position:relative}
.assistant-image-chip{display:flex;align-items:center;gap:.35rem;flex:none;max-width:min(38%,210px);min-width:0;padding:2px 3px 2px 2px;border:0;border-radius:7px;background:var(--surface-muted);color:var(--ink)}
.assistant-image-chip img{width:32px;height:32px;flex:none;object-fit:cover;border-radius:5px;border:1px solid var(--line)}
.assistant-image-chip>span{display:grid;gap:0;min-width:0;flex:1}
.assistant-image-chip b{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font:600 .68rem/1.25 var(--sans);color:var(--ink)}
.assistant-image-chip small{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font:.6rem/1.2 var(--sans);color:var(--muted)}
.assistant-image-chip button{display:grid;place-items:center;flex:none;width:24px;min-width:24px;height:24px;min-height:24px;padding:0;border:0;border-radius:5px;background:transparent;color:var(--muted);cursor:pointer}
.assistant-image-chip button:hover{background:var(--surface);color:var(--jade)}
.assistant-image-pick{display:grid;place-items:center;flex:none;width:26px;min-width:26px;height:26px;min-height:26px;margin:0;padding:0;border:1px solid transparent;border-radius:5px;color:var(--vsc-fg-muted,var(--muted));cursor:pointer}
.assistant-image-pick:hover{background:var(--vsc-hover,var(--surface-muted));color:var(--vsc-fg,var(--ink))}
.assistant-image-pick:focus-within{outline:2px solid var(--jade);outline-offset:2px}
.assistant-composer-shortcut{margin-left:auto;font:500 11px/1 var(--sans);color:var(--vsc-fg-muted,var(--muted));white-space:nowrap}
.assistant-composer-action{display:inline-flex!important;align-items:center;justify-content:center;flex:none!important;height:26px!important;min-height:26px!important;padding:0 12px!important;border-radius:5px!important;font:500 12px/1 var(--sans)!important}
.assistant-composer-action.primary:not(:disabled){background:var(--vsc-accent,var(--jade))!important;border-color:var(--vsc-accent,var(--jade))!important;color:var(--action-primary-text,#ffffff)!important}
.assistant-composer-surface:has(.assistant-image-chip) > textarea{min-width:30px}
@media(max-width:520px){.assistant-composer-surface{gap:4px}.assistant-image-chip{max-width:38%}.assistant-image-chip small,.assistant-composer-shortcut{display:none}}
.assistant-image-pick input{display:none}
.assistant-harness-mode-pill{padding:1px 6px;border:1px solid color-mix(in srgb,var(--vsc-accent,var(--jade)) 55%,transparent);border-radius:4px;background:color-mix(in srgb,var(--vsc-accent,var(--jade)) 12%,transparent);color:var(--vsc-accent,var(--jade));font:600 10px/1.3 var(--sans)}
.assistant-turn-context-chips{display:flex;flex-wrap:wrap;gap:4px;margin:2px 0 6px}
.assistant-turn-doc-pill{display:inline-flex;align-items:center;gap:4px;height:20px;padding:0 6px;border:1px solid var(--vsc-border,var(--line));border-radius:4px;background:var(--vsc-bg-sidebar,var(--surface-muted));color:var(--vsc-fg-secondary,var(--ink));font:500 11px/1 var(--sans);cursor:pointer}
.assistant-turn-doc-pill:hover{border-color:var(--vsc-accent,var(--jade));color:var(--vsc-accent,var(--jade))}
.harness-trace-list{display:grid;gap:3px;margin:4px 0 0;padding-inline-start:16px}
.harness-trace-item{font:400 11.5px/1.5 var(--sans);color:var(--vsc-fg-secondary,var(--muted))}
.harness-trace-file-link{padding:0 4px;border:1px solid color-mix(in srgb,var(--vsc-accent,var(--jade)) 42%,var(--vsc-border,var(--line)));border-radius:3px;background:color-mix(in srgb,var(--vsc-accent,var(--jade)) 10%,transparent);color:var(--vsc-accent,var(--jade));font:500 11px/1.35 var(--sans);cursor:pointer}
.harness-trace-file-link:hover{background:color-mix(in srgb,var(--vsc-accent,var(--jade)) 18%,transparent)}
.assistant-image-undo{display:flex;align-items:center;gap:.5rem;margin:.2rem 0 .5rem;font:.72rem/1.5 var(--sans);color:var(--muted)}
.assistant-image-undo button{border:0;background:none;padding:0;color:var(--jade);font:inherit;text-decoration:underline;cursor:pointer}
.field-assistant-composer.image-drop-active{outline:2px dashed var(--jade);outline-offset:4px}
</style>

<style src="../assets/assistant-workspace.css"></style>
<style src="../assets/assistant-compact.css"></style>
<style src="../assets/assistant-conversations.css"></style>
