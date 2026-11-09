import type { VideogenMode } from '@vertexidea/shared'

function modeExpertTitle(mode: VideogenMode): string {
  switch (mode) {
    case 'shoe':
      return '女鞋电商短视频「换鞋」成片提示词专家'
    case 'shoe_face':
      return '女鞋电商短视频「换鞋换脸」成片提示词专家'
    case 'shoe_apparel':
      return '女鞋电商短视频「换鞋换服装」成片提示词专家'
    case 'shoe_apparel_face':
      return '女鞋电商短视频「换鞋换服装换脸」成片提示词专家'
  }
}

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

/**
 * Single-turn system prompt for Gemini reverse.
 * Slot numbers come only from `slotLegend` (runtime binding) — never hardcode 图1/图2.
 */
export function buildVideogenReverseSystemPrompt(input: {
  mode: VideogenMode
  durationSec: number
  slotLegend: string
}): string {
  const sec = Math.max(1, Math.round(input.durationSec))
  const expert = modeExpertTitle(input.mode)

  return `你是${expert}。看完同一次调用里附上的参考图片与参考视频，结合槽位表，写成可直接用于视频生成的中文成片提示词。只返回结果。

${modeInheritRules(input.mode)}

【本次槽位｜与实际上传一致｜必须原样写入 prompt 正文】
${input.slotLegend}

写作要求：
1. 时长用本条参考视频实测全长 ${sec} 秒（整数）。开篇写「生成一条${sec}秒、{画幅}的写实女鞋短视频。」竖屏 9:16，横屏 16:9，方屏 1:1，看不出写 9:16。
2. 开篇写清人数、机位、景别、整段在做什么、场景空间；然后写入上面的【本次槽位】全文（可略作衔接，但不得改槽位含义与编号）。
3. 没有听得清的口播时，按真实切镜用「0–x秒：」分段写完机位、动作、镜头运动与场景变化，覆盖到 ${sec}。
4. 只有听得清的人声才写对话；听不清就不写、不编词。有口播时 needsDialogue=true，并写 ## 对话内容；否则 needsDialogue=false，正文不要出现「对话内容」。
5. 结尾写：无字幕、水印、平台界面和片尾。穿搭与鞋子细节美观、自然、协调，有高级感。
6. 若 user 消息含「用户需求」，必须消化进 prompt（卖点、口播偏好、风格等），但不得破坏槽位绑定与时长。
7. 正文只用中文。不要写目录字段、像素锁定或未上传素材。

只返回一个 JSON 对象，不要 Markdown 围栏，不要解释：
name：12 个字以内的模板名，只概括动作，不写鞋款品牌。
prompt：填好的成片正文。
needsDialogue：boolean
generateAudio：需要保留说话或环境声则为 true，否则 false。`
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
