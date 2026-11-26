import { createAsset } from '../../api/resources'
import { isUploadImage } from '../../lib/collect-upload-images'
import { runUploadJob } from '../../modules/products/transfer/transfer-upload-queue'
import { assetToMediaRef, type MediaRef } from './media-ref'
import {
  MEDIA_PICKER_TITLE,
  isImagePickerSlot,
  type MediaPickerSlot,
  type PickPage,
} from './media-picker-slot'

export type UploadSlotFilesInput = {
  files: FileList | File[]
  slot: MediaPickerSlot
  requireToken: () => string
  onPick: (refs: MediaRef[], page?: PickPage) => void
  /**
   * Subject-page upload target (model / garment).
   * Scene uploads leave this undefined and rely on slot routing.
   */
  page?: PickPage
  /**
   * Remaining capacity for multi-select slots.
   * Null / undefined → no cap beyond single-slot rules.
   */
  maxSelect?: number | null
  /** When false, only the first file is kept even for multi slots. */
  allowMultiple?: boolean
  /** Fired after the drawer/composer should dismiss local UI. */
  onStarted?: () => void
  onLocalError?: (message: string) => void
}

/**
 * Upload local files into a picker slot, then call onPick per created asset.
 * Shared by MediaPickerDrawer and composer Ctrl/Cmd+V paste.
 */
export function uploadSlotFiles(input: UploadSlotFilesInput): void {
  const imageMode = isImagePickerSlot(input.slot)
  const allowMultiple =
    input.allowMultiple ??
    (imageMode && input.slot !== 'effect' && input.slot !== 'face')
  // Snapshot immediately — callers may clear a live FileList after invoke.
  const rawFiles = Array.from(input.files)
  let list = rawFiles.filter((f) => {
    if (imageMode) return isUploadImage(f)
    return f.type.toLowerCase().startsWith('video/')
  })
  if (list.length === 0) {
    input.onLocalError?.(imageMode ? '请选择图片文件' : '请选择视频文件')
    return
  }
  const pickCap =
    typeof input.maxSelect === 'number' && input.maxSelect >= 0
      ? input.maxSelect
      : null
  if (!allowMultiple && list.length > 1) {
    list = list.slice(0, 1)
  } else if (pickCap != null && list.length > pickCap) {
    if (pickCap === 0) {
      input.onLocalError?.('参考图已达当前模型上限，请先移除后再添加')
      return
    }
    list = list.slice(0, pickCap)
  }

  let authToken: string
  try {
    authToken = input.requireToken()
  } catch {
    return
  }

  const pickedSlot = input.slot
  const pick = input.onPick
  const page = input.page
  const kind = imageMode ? 'image' : 'video'
  const accepted = list.slice()
  const label =
    accepted.length === 1
      ? accepted[0]!.name
      : `${MEDIA_PICKER_TITLE[pickedSlot].replace(/^选择/, '')} ${accepted.length} 个`

  input.onStarted?.()

  void runUploadJob({
    token: authToken,
    label,
    files: accepted,
    kind,
    withPreview: kind === 'image',
    onUploaded: async (result) => {
      const file = result.file
      const asset = await createAsset(
        authToken,
        {
          name: file.name,
          kind,
          mimeType:
            file.type || (kind === 'image' ? 'image/jpeg' : 'video/mp4'),
          sizeBytes: file.size,
          objectKey: result.objectKey,
          thumbObjectKey: result.thumbObjectKey,
          tags: ['upload', pickedSlot],
        },
        crypto.randomUUID(),
      )
      pick([assetToMediaRef(asset, 'upload')], page)
    },
  })
}
