/**
 * 本地识别「把已附的这张图设为全站背景」的明确意图。
 *
 * 为什么需要它：附件图只留在本机（压缩成 data URL），模型看不到图片，
 * 所以在补上多模态与 apply_attachment 工具之前，这类一句话指令必须由
 * 渲染进程自己执行。判定要偏保守——判错方向有两个：
 *   - 漏判：退回给模型处理，代价只是多一轮对话；
 *   - 误判：直接改掉用户的全站背景，代价是用户被打断。
 * 因此这里只认「图片 ↔ 背景」被应用动词直接连起来的句式，并要求整句
 * 没有否定、没有反问。
 */

/** 背景相关的名词。 */
const BACKDROP_WORD = /(背景|墙纸|底图|backdrop)/i

/** 指代图片的名词。 */
const IMAGE_WORD = '(图片|照片|截图|图像|图)'

/** 把图片连到背景上的动词。 */
const APPLY_VERB = '(作为|当作|用作|设为|设置成|设成|换成|替换成|改成|改为|做|当|用)'

/** 句式 A：把这张图作为背景 / 用这张图做背景 / 这张图当背景吧。 */
const IMAGE_TO_BACKDROP = new RegExp(
  `(?:把|将|拿|用)?\\s*(?:这张|这幅|这个|这一张|这)?\\s*${IMAGE_WORD}[^，。；;！!？?]{0,8}${APPLY_VERB}[^，。；;！!？?]{0,8}(?:背景|墙纸|底图)`,
)

/** 句式 B：把背景换成这张图 / 背景改成图片。 */
const BACKDROP_TO_IMAGE = new RegExp(
  `(?:把|将)?\\s*(?:背景|墙纸|底图)[^，。；;！!？?]{0,8}(?:换成|替换成|改成|改为|设为|设置成|设成|用)[^，。；;！!？?]{0,8}(?:这张|这幅|这个|这一张)?\\s*${IMAGE_WORD}`,
)

/** 句式 C：已经附了图，只说「设为背景」「用作背景」。 */
const BARE_BACKDROP_COMMAND =
  /(?:设为|设置成|设成|作为|用作|当作|换成|替换成)[^，。；;！!？?]{0,4}(?:背景|墙纸|底图)/

/** 否定：不要用这张图做背景 / 别换成背景 / 恢复原来的背景。 */
const NEGATION =
  /(?:不|别|勿|无需|不用|不要|先别|暂时不|取消|撤销|还原|恢复)[^，。；;]{0,10}(?:背景|墙纸|底图)|(?:背景|墙纸|底图)[^，。；;]{0,8}(?:不要|别|去掉|删除|清除|还原|恢复|撤销)/

/** 反问：这张图片做背景会不会太亮 / 背景怎么换 / 是否合适。 */
const QUESTION =
  /会不会|是不是|要不要|怎么|如何|为什么|为何|是否|合不合适|合适吗|好看吗|太亮|太暗/

/** 一句话指令够用了；长段落的意图交给模型判断。 */
const MAX_LENGTH = 240

function normalize(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

export function wantsAttachedImageAsBackdrop(text: string): boolean {
  if (typeof text !== 'string') return false
  const sentence = normalize(text)
  if (!sentence || sentence.length > MAX_LENGTH) return false
  if (!BACKDROP_WORD.test(sentence)) return false
  if (NEGATION.test(sentence)) return false
  if (QUESTION.test(sentence)) return false
  return (
    IMAGE_TO_BACKDROP.test(sentence) ||
    BACKDROP_TO_IMAGE.test(sentence) ||
    BARE_BACKDROP_COMMAND.test(sentence)
  )
}
