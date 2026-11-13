export { MAX_ANGLE_IMAGES } from './types'
export type {
  AngleImageDraft,
  AngleImageExisting,
  ResolvedAngleKey,
} from './types'
export { useAngleImages } from './useAngleImages'
export { MultiAngleImageField } from './MultiAngleImageField'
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
