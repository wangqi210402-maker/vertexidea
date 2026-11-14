export { MAX_ANGLE_IMAGES, MAX_MODEL_ANGLE_IMAGES } from './types'
export type {
  AngleImageDraft,
  AngleImageExisting,
  ResolvedAngleKey,
} from './types'
export { useAngleImages } from './useAngleImages'
export { MultiAngleImageField } from './MultiAngleImageField'
export {
  createAnglePasteHandler,
  filesFromClipboard,
} from './clipboardImages'
export {
  mapModelSlots,
  mapGarmentMedia,
  mapSceneMedia,
} from './mapRoles'
export {
  draftsFromModelSlots,
  draftsFromGarmentMedia,
  draftsFromSceneMedia,
} from './draftsFromDetail'
export {
  resolveAngleKeys,
  type PersistAnglesScope,
  type RunAngleUpload,
} from './persistAngles'
