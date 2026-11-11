/**
 * Multimodal reference order for effectgen image providers.
 * reference_swap: effect, product, model, garment, background, then logo.
 * boots (when enabled): effect → size → logo → product.
 */

export type ReferenceUrlGroups = {
  effectImageUrls: string[]
  productImageUrls: string[]
  modelImageUrls?: string[]
  garmentImageUrls?: string[]
  backgroundImageUrls?: string[]
  logoImageUrls?: string[]
  sizeImageUrls?: string[]
}

export function orderReferenceImageUrls(
  feature: string | undefined,
  groups: ReferenceUrlGroups,
): string[] {
  const product = groups.productImageUrls.filter(Boolean)
  const effect = groups.effectImageUrls.filter(Boolean)
  const model = (groups.modelImageUrls ?? []).filter(Boolean)
  const garment = (groups.garmentImageUrls ?? []).filter(Boolean)
  const background = (groups.backgroundImageUrls ?? []).filter(Boolean)
  const logo = (groups.logoImageUrls ?? []).filter(Boolean)
  const size = (groups.sizeImageUrls ?? []).filter(Boolean)

  if (feature === 'boots' && size.length > 0) {
    return [...effect, ...size.slice(0, 1), ...logo.slice(0, 1), ...product]
  }
  return [...effect, ...product, ...model, ...garment, ...background, ...logo]
}

/** 图2 起的商品编号整体后移。从大到小替换，避免图12 被图1、图2 先改掉。图1 不动。 */
export function shiftProductImageRefs(text: string, offset: number): string {
  if (offset <= 0) return text
  const found = new Set<number>()
  for (const match of text.matchAll(/图\s*(\d+)/g)) {
    const n = Number(match[1])
    if (n >= 2) found.add(n)
  }
  let out = text
  for (const n of [...found].sort((a, b) => b - a)) {
    out = out.replace(new RegExp(`图\\s*${n}(?!\\d)`, 'g'), `图${n + offset}`)
  }
  return out
}

const SIZE_SLOT_ROLE =
  '图2是筒高尺码参考，只标定目标靴穿在图1模特腿上时靴筒上沿相对脚踝/小腿/膝盖/大腿的高度；除此之外不得影响图1。禁止用图2改写图1的场景、镜头、裁切、光线、人物、姿势、衣物、体型或足部尺度；禁止照搬图2的模特、靴款外观、颜色、材质或构图；鞋款外观仍以商品图为准。'

const LOGO_SLOT_ROLE = '图3是 logo，只提供标识，不是鞋，也不是尺码。'

export function sizeSlotRolePreface(hasLogo: boolean): string {
  const productStart = hasLogo ? 4 : 3
  const lines = ['图1是待编辑效果图。', SIZE_SLOT_ROLE]
  if (hasLogo) lines.push(LOGO_SLOT_ROLE)
  lines.push(`图${productStart}至最后一张是目标商品图，只提供鞋款外观。`)
  return lines.join('\n')
}

/**
 * Recognition text uses 图1 effect + 图2… products.
 * Before generate with size slot: shift product refs and prepend role preface.
 */
export function applySizeSlotPrompt(text: string, hasLogo: boolean): string {
  const shifted = shiftProductImageRefs(text.trim(), hasLogo ? 2 : 1)
  return `${sizeSlotRolePreface(hasLogo)}\n\n${shifted}`
}
