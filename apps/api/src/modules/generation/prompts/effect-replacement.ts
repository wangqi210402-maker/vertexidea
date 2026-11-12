import type { EffectgenSwapMode } from '@vertexidea/shared'
import {
  effectSlotRoleLines,
  effectSlotsActive,
  type EffectSlotCounts,
} from './effect-slots.js'

/** Authoring budget, not a model context/token limit. */
export const EFFECT_EDIT_PROMPT_MAX_CHARS = 500

/** 换鞋：仅编辑鞋，保留衣物与背景。 */
export const EFFECT_REPLACEMENT_PROMPT_SHOES = `仅编辑图1，将所有实体鞋逐一完整换成商品图的同一目标鞋款，远处或被遮挡鞋的可见部分也要替换。图2至最后一张图只提供目标鞋款外观，不将商品图中的整鞋连同摆放直接搬入图1。
新鞋鞋头、后跟对应图1同一原鞋的两端，不互换；保持逐鞋所在区域、足部尺度、鞋头指向、镜头视角及前后关系，允许换款轮廓变化。按目标鞋自身结构换款，原鞋的鞋底、鞋跟及附着装饰一并替换。斜靠、侧放类别不变；仅微移或微调倾角以恢复接触，不改成直立或平放，稳定鞋不动，不悬空、穿透、扭曲鞋体或新增支架。不采用商品照片的摆放和视角，不为展示商品细节转鞋，隐藏面继续隐藏。
商品配色与材质以商品图实色为准，估计HEX仅辅助中间调。各鞋同材质保持商品原有色相与饱和度，局部受光只改变明暗、反光和接触阴影；不把背景色或场景色温叠到鞋面，不因场景加红、染黄或增艳，也不去色、冷灰化或平涂。除新旧鞋轮廓及必要接触区域外，保留背景、道具、人物、腿姿、衣物、裁切、白平衡和整体色调，不移动人体迁就鞋型。只输出一张编辑后的图片。

{{EDIT_PROMPT}}`

/** 智能替换：鞋按鞋的规则换；衣服/背景只做普通替换。 */
export const EFFECT_REPLACEMENT_PROMPT_SMART = `仅编辑图1。按 EDIT_PROMPT：将实体鞋换成鞋类商品图目标款；若指令含衣服替换则更新可见衣物；若指令含背景替换则更新背景。图2至最后一张图只提供对应素材外观，不把商品图整幅构图硬贴进图1。
鞋的规则：新鞋鞋头、后跟对应图1同一原鞋的两端，不互换；保持区域、足部尺度、鞋头指向、镜头视角及前后关系；姿态类别不变，仅微移或微调倾角恢复接触。衣服、人物和背景只按参考图普通替换，不套用鞋子的方向、接触和色码要求。未提及衣服或背景时保留图1原衣物与原背景。
鞋的配色与材质以鞋类商品图实色为准，估计HEX只辅助鞋的中间调。只输出一张编辑后的图片。

{{EDIT_PROMPT}}`

/** 组合商品替换：按 EDIT_PROMPT 逐鞋绑定多商品图。 */
export const EFFECT_REPLACEMENT_PROMPT_COMBO = `仅编辑图1。按 EDIT_PROMPT 将图1中每只待换实体鞋分别换成其绑定的目标商品鞋款，远处或被遮挡鞋的可见部分也要替换。图2至最后一张图为多款鞋外观参考，严格按位置/绑定关系选用，不把未绑定的商品图套到错误位置，不将商品图整鞋摆放直接搬入图1。
每只新鞋鞋头、后跟对应同一原鞋的两端，不互换；保持逐鞋所在区域、足部尺度、鞋头指向、镜头视角及前后关系。姿态类别不变；仅微移或微调倾角恢复接触。除新旧鞋轮廓及必要接触区域外，保留背景、道具、人物、腿姿、衣物、裁切与整体色调。
商品配色与材质以各绑定商品图实色为准，估计HEX仅辅助中间调。只输出一张编辑后的图片。

{{EDIT_PROMPT}}`

/** @deprecated Prefer mode-aware helper; default shoes template. */
export const EFFECT_REPLACEMENT_PROMPT = EFFECT_REPLACEMENT_PROMPT_SHOES

function effectSlotReplacementPrompt(
  slots: EffectSlotCounts,
  swapMode: EffectgenSwapMode,
): string {
  const lines = [
    '仅编辑图1。按下面的槽位替换，未上传的类别保持图1原样。参考图只提供对应槽位的外观，不要把整张参考图的构图贴进图1。',
    ...effectSlotRoleLines(slots),
  ]
  if (slots.productCount > 0) {
    lines.push(
      swapMode === 'combo'
        ? '商品图：每只鞋按位置绑定到对应商品图，不把未绑定的鞋款套到错误位置。新鞋鞋头与后跟对应同一原鞋的方向，不互换。姿态类别不变，只做必要的接触微调。'
        : '商品图：把图1中的实体鞋换成商品图的鞋款。新鞋鞋头与后跟对应同一原鞋的方向，不互换。保持区域、尺度、指向和前后关系。姿态类别不变，只做必要的接触微调。',
    )
  }
  if (slots.modelCount > 0) {
    lines.push(
      '模特图：把图1中的人物换成模特图，保留原构图和动作。不要带入模特图里的鞋、衣服和背景。这是附带替换，不套用鞋子的方向、接触和色码要求。',
    )
  }
  if (slots.garmentCount > 0) {
    lines.push(
      '服装图：把图1的可见衣物换成服装图。这是附带替换，不套用鞋子的方向、接触和色码要求。不要改鞋，除非另有商品图。',
    )
  }
  if (slots.backgroundCount > 0) {
    lines.push(
      '场景图：把图1背景换成场景图。人物和鞋的位置保持不变。这是附带替换，不套用鞋子的方向、接触和色码要求。',
    )
  }
  lines.push(
    '鞋的配色与材质以商品图实色为准，估计 HEX 只辅助鞋的中间调。服装、模特和背景直接沿用对应参考图，不依赖色码。只输出一张编辑后的图片。',
    '',
    '{{EDIT_PROMPT}}',
  )
  return lines.join('\n')
}

function applyRearGeometryOverride(base: string): string {
  return base
    .replace(
      '图2至最后一张图只提供目标鞋款外观',
      '图2至最后一张图决定目标鞋款的完整形体、结构、比例与外观',
    )
    .replace(
      '图2至最后一张图只提供对应素材外观',
      '图2至最后一张图决定对应素材的完整外观；鞋类图决定目标鞋款的完整形体、结构、比例与外观',
    )
    .replace(
      '图2至最后一张图为多款鞋外观参考，严格按位置/绑定关系选用，不把未绑定的商品图套到错误位置，不将商品图整鞋摆放直接搬入图1。',
      '图2至最后一张图为多款鞋的完整形体与外观参考，严格按位置/绑定关系选用；图1只提供逐鞋位置、朝向、视角、遮挡与承托关系，不提供旧鞋体积。',
    )
    .replace(
      '新鞋鞋头、后跟对应图1同一原鞋的两端，不互换；保持逐鞋所在区域、足部尺度、鞋头指向、镜头视角及前后关系，允许换款轮廓变化。按目标鞋自身结构换款，原鞋的鞋底、鞋跟及附着装饰一并替换。',
      '图1只提供逐鞋位置、朝向、视角、遮挡与承托关系，不提供旧鞋的体积。新鞋鞋头与后跟对应同一原鞋的方向，不互换，也不锁死原鞋两端的位置。按商品图还原鞋头长短、鞋身宽厚、筒形及鞋跟高度比例，整体缩放适配原场景；不为贴合旧鞋轮廓压低鞋跟、加宽鞋身或改变部件比例。原鞋的鞋底、鞋跟及附着装饰一并替换。',
    )
    .replace(
      '鞋的规则：新鞋鞋头、后跟对应图1同一原鞋的两端，不互换；保持区域、足部尺度、鞋头指向、镜头视角及前后关系；姿态类别不变，仅微移或微调倾角恢复接触。',
      '鞋的规则：图1只提供位置与朝向，不锁死旧鞋体积；按鞋类商品图还原形体比例并适配场景；姿态类别不变，仅微移或微调倾角恢复接触。',
    )
    .replace(
      '每只新鞋鞋头、后跟对应同一原鞋的两端，不互换；保持逐鞋所在区域、足部尺度、鞋头指向、镜头视角及前后关系。姿态类别不变；仅微移或微调倾角恢复接触。',
      '每只新鞋按绑定商品图还原形体比例；图1只提供位置与朝向，不锁死旧鞋体积。姿态类别不变；仅微移或微调倾角恢复接触。',
    )
}

/** GPT rear-view swaps inherit common rules except ambiguous source-shoe geometry lock. */
export const EFFECT_REAR_REPLACEMENT_PROMPT = applyRearGeometryOverride(
  EFFECT_REPLACEMENT_PROMPT_SHOES,
)

export function effectReplacementPromptFor(
  swapMode: EffectgenSwapMode = 'shoes',
  view?: 'rear' | 'other' | 'uncertain',
  slots?: EffectSlotCounts,
): string {
  const slotted = slots != null && effectSlotsActive(slots)
  const base = slotted
    ? effectSlotReplacementPrompt(slots, swapMode)
    : swapMode === 'smart'
      ? EFFECT_REPLACEMENT_PROMPT_SMART
      : swapMode === 'combo'
        ? EFFECT_REPLACEMENT_PROMPT_COMBO
        : EFFECT_REPLACEMENT_PROMPT_SHOES
  if (view === 'rear' && !slotted) return applyRearGeometryOverride(base)
  if (view === 'rear' && slotted && slots.productCount > 0) {
    return base.replace(
      '{{EDIT_PROMPT}}',
      '图1只提供鞋的位置与朝向，不锁死旧鞋体积；按商品图还原形体比例并适配场景。\n\n{{EDIT_PROMPT}}',
    )
  }
  return base
}

/** Banana 2K/4K upscale after GPT 1K rear swap — no re-swap. */
export function rearUpscalePrompt(tier: '2K' | '4K'): string {
  return `仅将输入图片高清放大至${tier}，保持原图内容不变。不重新换鞋、不重新构图；鞋款、颜色、材质、装饰、数量、位置、朝向、遮挡、光影、背景和画面比例均保持不变，不添加或移除任何内容。`
}

/** @deprecated Prefer `rearUpscalePrompt(tier)` — kept for 2K callers. */
export const EFFECT_REAR_UPSCALE_PROMPT = rearUpscalePrompt('2K')
