export type EffectSlotKind = 'product' | 'model' | 'garment' | 'background'

export type EffectSlotCounts = {
  productCount: number
  modelCount: number
  garmentCount: number
  backgroundCount: number
}

export type EffectSlotSpan = {
  kind: EffectSlotKind
  label: string
  from: number
  to: number
}

const SLOT_ORDER: { kind: EffectSlotKind; label: string; key: keyof EffectSlotCounts }[] =
  [
    { kind: 'product', label: '商品图', key: 'productCount' },
    { kind: 'model', label: '模特图', key: 'modelCount' },
    { kind: 'garment', label: '服装图', key: 'garmentCount' },
    { kind: 'background', label: '背景图', key: 'backgroundCount' },
  ]

export function effectSlotCounts(input: {
  productCount: number
  modelCount?: number
  garmentCount?: number
  backgroundCount?: number
}): EffectSlotCounts {
  return {
    productCount: input.productCount,
    modelCount: input.modelCount ?? 0,
    garmentCount: input.garmentCount ?? 0,
    backgroundCount: input.backgroundCount ?? 0,
  }
}

/** Model, garment, or background was uploaded, so roles are explicit. */
export function effectSlotsActive(counts: EffectSlotCounts): boolean {
  return (
    counts.modelCount > 0 ||
    counts.garmentCount > 0 ||
    counts.backgroundCount > 0
  )
}

/** 图1 is the effect. Later slots keep this order for recognition and generate. */
export function effectSlotSpans(counts: EffectSlotCounts): EffectSlotSpan[] {
  let cursor = 2
  const spans: EffectSlotSpan[] = []
  for (const slot of SLOT_ORDER) {
    const count = counts[slot.key]
    if (count < 1) continue
    spans.push({
      kind: slot.kind,
      label: slot.label,
      from: cursor,
      to: cursor + count - 1,
    })
    cursor += count
  }
  return spans
}

export function formatImageRange(from: number, to: number): string {
  return from === to ? `图${from}` : `图${from}至图${to}`
}

export function effectSlotRoleLines(counts: EffectSlotCounts): string[] {
  const spans = effectSlotSpans(counts)
  const lines = ['图1是待编辑效果图。']
  for (const span of spans) {
    lines.push(`${formatImageRange(span.from, span.to)}是${span.label}。`)
  }
  const labels = spans.map((span) => span.label).join('、')
  lines.push(
    `只替换已上传的${labels}。没有上传的类别保持图1原样，包括未提供的鞋、人物、衣物和背景。`,
  )
  return lines
}
