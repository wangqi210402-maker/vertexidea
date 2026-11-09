/** Authoring budget, not a model context/token limit. */
export const EFFECT_EDIT_PROMPT_MAX_CHARS = 500

/** Shared by on-foot and still-life edits; image-specific details from recognition. */
export const EFFECT_REPLACEMENT_PROMPT = `仅编辑图1，将所有实体鞋逐一完整换成商品图的同一目标鞋款，远处或被遮挡鞋的可见部分也要替换。图2至最后一张图只提供目标鞋款外观，不将商品图中的整鞋连同摆放直接搬入图1。
新鞋鞋头、后跟对应图1同一原鞋的两端，不互换；保持逐鞋所在区域、足部尺度、鞋头指向、镜头视角及前后关系，允许换款轮廓变化。按目标鞋自身结构换款，原鞋的鞋底、鞋跟及附着装饰一并替换。斜靠、侧放类别不变；仅微移或微调倾角以恢复接触，不改成直立或平放，稳定鞋不动，不悬空、穿透、扭曲鞋体或新增支架。不采用商品照片的摆放和视角，不为展示商品细节转鞋，隐藏面继续隐藏。
商品配色与材质以商品图实色为准，估计HEX仅辅助中间调。各鞋同材质保持商品原有色相与饱和度，局部受光只改变明暗、反光和接触阴影；不把背景色或场景色温叠到鞋面，不因场景加红、染黄或增艳，也不去色、冷灰化或平涂。除新旧鞋轮廓及必要接触区域外，保留背景、道具、人物、腿姿、衣物、裁切、白平衡和整体色调，不移动人体迁就鞋型。只输出一张编辑后的图片。

{{EDIT_PROMPT}}`

/** GPT rear-view swaps inherit common rules except ambiguous source-shoe geometry lock. */
export const EFFECT_REAR_REPLACEMENT_PROMPT = EFFECT_REPLACEMENT_PROMPT.replace(
  '图2至最后一张图只提供目标鞋款外观',
  '图2至最后一张图决定目标鞋款的完整形体、结构、比例与外观',
).replace(
  '新鞋鞋头、后跟对应图1同一原鞋的两端，不互换；保持逐鞋所在区域、足部尺度、鞋头指向、镜头视角及前后关系，允许换款轮廓变化。按目标鞋自身结构换款，原鞋的鞋底、鞋跟及附着装饰一并替换。',
  '图1只提供逐鞋位置、朝向、视角、遮挡与承托关系，不提供旧鞋的体积。新鞋鞋头与后跟对应同一原鞋的方向，不互换，也不锁死原鞋两端的位置。按商品图还原鞋头长短、鞋身宽厚、筒形及鞋跟高度比例，整体缩放适配原场景；不为贴合旧鞋轮廓压低鞋跟、加宽鞋身或改变部件比例。原鞋的鞋底、鞋跟及附着装饰一并替换。',
)

/** Banana 2K/4K upscale after GPT 1K rear swap — no re-swap. */
export function rearUpscalePrompt(tier: '2K' | '4K'): string {
  return `仅将输入图片高清放大至${tier}，保持原图内容不变。不重新换鞋、不重新构图；鞋款、颜色、材质、装饰、数量、位置、朝向、遮挡、光影、背景和画面比例均保持不变，不添加或移除任何内容。`
}

/** @deprecated Prefer `rearUpscalePrompt(tier)` — kept for 2K callers. */
export const EFFECT_REAR_UPSCALE_PROMPT = rearUpscalePrompt('2K')
