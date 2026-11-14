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
