export type MediaPickerSlot =
  | 'shoe'
  | 'apparel'
  | 'face'
  | 'video'
  | 'effect'
  | 'product'
  | 'ref'
  | 'model'
  | 'garment'
  | 'effectModel'
  | 'effectGarment'
  | 'effectBackground'

export const MEDIA_PICKER_TITLE: Record<MediaPickerSlot, string> = {
  shoe: '选择鞋子图',
  apparel: '选择衣服图',
  face: '选择模特人脸',
  video: '选择参考视频',
  effect: '选择效果图',
  product: '选择商品图（可多张）',
  ref: '选择参考图（可多张）',
  model: '选择模特图',
  garment: '选择服装图',
  effectModel: '选择模特图',
  effectGarment: '选择服装图',
  effectBackground: '选择场景图（可多张）',
}

export function isImagePickerSlot(slot: MediaPickerSlot): boolean {
  return slot !== 'video'
}

export type PickPage = 'model' | 'garment' | 'scene'

const LOOK_PAGES = ['model', 'garment', 'scene'] as const satisfies readonly PickPage[]
const FIGURE_PAGES = ['model', 'garment'] as const satisfies readonly PickPage[]

/** Which chrome a slot opens. Callers do not choose this. */
export type PickerSurface =
  | { kind: 'subject'; pages: readonly PickPage[]; land: PickPage }
  | { kind: 'face' }
  | { kind: 'catalog'; library: 'products' | 'templates' | 'assets' }

export function pickerSurface(slot: MediaPickerSlot): PickerSurface {
  switch (slot) {
    case 'effectModel':
      return { kind: 'subject', pages: LOOK_PAGES, land: 'model' }
    case 'effectGarment':
      return { kind: 'subject', pages: LOOK_PAGES, land: 'garment' }
    case 'effectBackground':
      return { kind: 'subject', pages: LOOK_PAGES, land: 'scene' }
    case 'model':
      return { kind: 'subject', pages: FIGURE_PAGES, land: 'model' }
    case 'garment':
      return { kind: 'subject', pages: FIGURE_PAGES, land: 'garment' }
    case 'face':
      return { kind: 'face' }
    case 'effect':
      return { kind: 'catalog', library: 'templates' }
    case 'video':
      return { kind: 'catalog', library: 'assets' }
    default:
      return { kind: 'catalog', library: 'products' }
  }
}

/** Tab the dialog opens on. Catalog slots start at local upload. */
export function pickerLanding(slot: MediaPickerSlot): PickPage | 'upload' {
  const surface = pickerSurface(slot)
  if (surface.kind === 'face') return 'model'
  if (surface.kind === 'subject') return surface.land
  return 'upload'
}
