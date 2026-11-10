export type MediaPickerSlot =
  | 'shoe'
  | 'apparel'
  | 'face'
  | 'video'
  | 'effect'
  | 'product'
  | 'ref'

export const MEDIA_PICKER_TITLE: Record<MediaPickerSlot, string> = {
  shoe: '选择鞋子图',
  apparel: '选择衣服图',
  face: '选择人脸图',
  video: '选择参考视频',
  effect: '选择图1（效果图）',
  product: '选择商品图（可多张）',
  ref: '选择参考图',
}

export function isImagePickerSlot(slot: MediaPickerSlot): boolean {
  return slot !== 'video'
}
