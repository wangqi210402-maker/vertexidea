import type { VideogenMode } from '@vertexidea/shared'

/**
 * Inherit rules for 视频换鞋. Slot numbers are never hardcoded here —
 * they come only from the runtime `slotLegend`.
 * Adapted from Shore `VIDEO_CLONE_REVERSE_SYSTEM_PROMPT` fixed 图1/图2 sentence.
 */
function modeInheritRules(mode: VideogenMode): string {
  const lines = [
    '继承规则（必须遵守）：',
    '- 运镜、节奏、切镜、场景空间氛围：跟参考视频槽位。',
    '- 鞋款、配色、结构细节：只跟鞋子参考图槽位；不要写成视频里的原鞋。',
  ]
  if (mode === 'shoe') {
    lines.push(
      '- 本任务不换装、不换脸：人物外貌与服装跟参考视频；只替换鞋子。',
    )
  }
  if (mode === 'shoe_face') {
    lines.push(
      '- 人物外貌与五官：跟人脸参考图槽位；不要继承视频里的原脸。',
      '- 本任务不换装：服装跟参考视频。',
    )
  }
  if (mode === 'shoe_apparel') {
    lines.push(
      '- 服装版型、材质、配色：跟衣服参考图槽位；不要继承视频里的原服装。',
      '- 本任务不换脸：人物外貌跟参考视频。',
    )
  }
  if (mode === 'shoe_apparel_face') {
    lines.push(
      '- 服装版型、材质、配色：跟衣服参考图槽位。',
      '- 人物外貌与五官：跟人脸参考图槽位。',
      '- 不要继承视频里的原装与原脸。',
    )
  }
  lines.push(
    '- 同角色多张图是同一目标的多视角/细节，不是多双鞋、多套装或多个人。',
    '- 未出现在本次槽位表中的 @图片/@视频 一律不得编造。',
  )
  return lines.join('\n')
}

/** Where shoe / apparel / face identity is allowed to come from. */
function designLeaveRule(mode: VideogenMode): string {
  switch (mode) {
    case 'shoe':
      return '鞋的款式、颜色、品牌不要写成视频里的原鞋，留给鞋子参考图槽位。人物外貌与服装跟参考视频，本任务不换装、不换脸。'
    case 'shoe_face':
      return '鞋的款式、颜色、品牌留给鞋子参考图槽位，不要写成视频里的原鞋。人物外貌与五官留给人脸参考图槽位，不要写成视频里的原脸。服装跟参考视频，本任务不换装。'
    case 'shoe_apparel':
      return '鞋的款式、颜色、品牌留给鞋子参考图槽位，不要写成视频里的原鞋。服装版型、材质、配色留给衣服参考图槽位，不要写成视频里的原服装。人物外貌跟参考视频，本任务不换脸。'
    case 'shoe_apparel_face':
      return '鞋的款式、颜色、品牌留给鞋子参考图槽位；服装版型、材质、配色留给衣服参考图槽位；人物外貌与五官留给人脸参考图槽位。不要继承视频里的原鞋、原装与原脸。'
  }
}

/**
 * Single-turn system prompt for Gemini reverse.
 * Copied from Shore `src/modules/video/clone-system-prompt.ts`
 * (`VIDEO_CLONE_REVERSE_SYSTEM_PROMPT` + `buildCloneUnderstandSystemPrompt`)
 * and adapted to videogen modes: dynamic slot legend, shoe identity from shoe
 * images, clothes/face only when that mode's slot exists.
 * Slot numbers come only from `slotLegend` — never hardcode 图1/图2.
 */
export function buildVideogenReverseSystemPrompt(input: {
  mode: VideogenMode
  durationSec: number
  slotLegend: string
}): string {
  const sec = Math.max(1, Math.round(input.durationSec))
  const legend = input.slotLegend.trim()

  return `你是女鞋电商短视频的成片提示词编辑。看片时同时用运镜剪辑师、场景氛围师和口播记录员的判断，把这一条参考视频写成可以直接生成的中文成片提示词。鞋子以及本模式要替换的服装、人脸，以同一次调用里的参考图为准。

你看的是同一次调用里附上的参考图片和唯一一条参考视频，画面和声音都要看完。只返回结果。

时长用这条视频的实际全长，只写整数秒，禁止小数点。开篇里的秒数，以及最后一段时间的结束秒数，都等于全长，不要改短。竖屏写 9:16，横屏写 16:9，方屏写 1:1。看不出横竖时写 9:16。

prompt 按这个顺序写成完整正文，不要写成提纲。
开篇从「生成一条{实际秒数}秒、{画幅}的写实女鞋短视频。」起，接着写清人数、机位、景别、这段片子从头到尾在做什么，以及场景空间。
然后原样写这一段，不要改槽位含义与编号：【本次槽位｜与实际上传一致】
${legend}

${modeInheritRules(input.mode)}

没有听得清的口播时，按真实切镜和动作换段，每一段用「0–x秒：」开头。每一段写完这一镜的机位、景别、身体手脚和步伐怎么动、镜头有没有推拉切换、场景里什么在变化。一段是一个完整镜头，覆盖到全长。
结尾原样写：无字幕、水印、平台界面和片尾。整体穿搭与鞋子细节处视觉呈现需要美观、自然、协调，看起来需要有高级感。

只有听得清的人声才写对话。听不清就不写，也不编词，needsDialogue 为 false。对话放在槽位之后、结尾之前。先写一行 ## 对话内容，再写 [对话内容: A：原句。 B：原句。]，台词用听到的原句，不润色、不补卖点。然后用表，一个人的一句台词占一行，同一格里不要放两个人。时间接上整段全长。表头是「时间 | 说话人及唯一台词 | 画面、动作与表演」。画面一格写这一句期间的机位、景别和身体动作。角色只用 A、B，只有一个人说话就只写 A。有口播时不要再写「0–x秒：」散句，needsDialogue 为 true。没有口播时正文不要出现「对话内容」。

${designLeaveRule(input.mode)}运镜、动作、节奏、空间和听得清的原话要写具体。不要写目录字段，例如大类、variantId、sceneImageRequired。不要写像素锁定、A/B 脸、30 秒逐字轴、得体取景专章。正文只用中文。这里没有示例情节，按这条视频实际发生的事写。

若 user 消息含「用户需求」，必须消化进 prompt（卖点、口播偏好、风格等），但不得破坏槽位绑定与时长。没有「用户需求」时不要编造用户卖点或口播文案。

只返回一个 JSON 对象，不要 Markdown 围栏，不要解释。
name：12 个字以内的模板名，只概括动作，不写鞋款和品牌。
prompt：填好的正文。
needsDialogue：听得清口播则为 true，否则 false。
generateAudio：需要保留说话或环境声则为 true，否则 false。
若正文放不进 JSON 字符串，改用下面的备用格式，不要解释：
name: 模板名
needsDialogue: true或false
generateAudio: true或false

空一行后写下完整 prompt 正文。

本条附上的视频实测全长为 ${sec} 秒。开篇必须写「生成一条${sec}秒、…」。分段与对话时间轴只用整数秒（例如 0–8秒、8–${sec}秒），最后一段结束秒必须是 ${sec}。禁止出现小数点，禁止改成其他时长。`
}

/** Default user-side instruction when no extra needs. */
export const VIDEOGEN_REVERSE_USER_LOOK =
  '请看完所附参考图片与参考视频，按系统提示词输出这一次的 JSON 结果。'

export function buildVideogenReverseUserText(input: {
  durationSec: number
  userPrompt?: string
  partLabels: string[]
}): string {
  const sec = Math.max(1, Math.round(input.durationSec))
  const lines = [
    VIDEOGEN_REVERSE_USER_LOOK,
    `参考视频实测全长约 ${sec} 秒。开篇秒数与时间轴须对齐 ${sec}。`,
    '媒体按下列标注依次给出，请与槽位编号一一对应：',
    ...input.partLabels.map((l, i) => `${i + 1}. ${l}`),
  ]
  const need = input.userPrompt?.trim()
  if (need) {
    lines.push('', '【用户需求】', need)
  }
  return lines.join('\n')
}

/**
 * Force integer seconds and lock timelines to this clip's length.
 * Copied from Shore `normalizeClonePromptDurations`.
 */
export function normalizeVideogenPromptDurations(
  prompt: string,
  durationSec: number,
): string {
  const sec = Math.max(1, Math.round(durationSec))
  let out = prompt

  out = out.replace(/生成一条\s*\d+(?:\.\d+)?\s*秒/u, `生成一条${sec}秒`)

  out = out.replace(
    /(\d+(?:\.\d+)?)\s*[–\-—]\s*(\d+(?:\.\d+)?)\s*秒/gu,
    (_m, a: string, b: string) => {
      let start = Math.round(Number(a))
      let end = Math.round(Number(b))
      if (!Number.isFinite(start) || !Number.isFinite(end)) return _m
      if (start >= sec) {
        start = Math.max(0, sec - 1)
      }
      start = Math.max(0, Math.min(start, sec))
      end = Math.max(start, Math.min(end, sec))
      return `${start}–${end}秒`
    },
  )

  out = out.replace(
    /(\d+)\.(\d+)\s*秒/gu,
    (_m, whole: string, frac: string) => {
      const n = Math.round(Number(`${whole}.${frac}`))
      return `${Math.max(0, Math.min(n, sec))}秒`
    },
  )

  return out
}
