/** Project-private generation refs: models (person sets) + garments + scenes. */

export const LibraryCategoryKind = {
  Model: 'model',
  Garment: 'garment',
  Scene: 'scene',
} as const

export type LibraryCategoryKind =
  (typeof LibraryCategoryKind)[keyof typeof LibraryCategoryKind]

export const LIBRARY_CATEGORY_KINDS: readonly LibraryCategoryKind[] =
  Object.values(LibraryCategoryKind)

export function isLibraryCategoryKind(
  value: string,
): value is LibraryCategoryKind {
  return (LIBRARY_CATEGORY_KINDS as readonly string[]).includes(value)
}

export type LibraryCategory = {
  id: string
  kind: LibraryCategoryKind
  name: string
  sortOrder: number
  /** Assets currently linked (for delete confirm copy). */
  assetCount: number
  createdAt: string
  updatedAt: string
}

export type LibraryCategoryListResponse = {
  items: LibraryCategory[]
}

export type CreateLibraryCategoryRequest = {
  kind: LibraryCategoryKind
  name: string
  sortOrder?: number
}

export type UpdateLibraryCategoryRequest = {
  name?: string
  sortOrder?: number
}

export const LibraryModelSlotRole = {
  Identity: 'identity',
  Fullbody: 'fullbody',
  Extra: 'extra',
} as const

export type LibraryModelSlotRole =
  (typeof LibraryModelSlotRole)[keyof typeof LibraryModelSlotRole]

export const LIBRARY_MODEL_SLOT_ROLES: readonly LibraryModelSlotRole[] =
  Object.values(LibraryModelSlotRole)

export function isLibraryModelSlotRole(
  value: string,
): value is LibraryModelSlotRole {
  return (LIBRARY_MODEL_SLOT_ROLES as readonly string[]).includes(value)
}

export const LibraryGarmentMediaRole = {
  Primary: 'primary',
  Detail: 'detail',
  Back: 'back',
  Other: 'other',
} as const

export type LibraryGarmentMediaRole =
  (typeof LibraryGarmentMediaRole)[keyof typeof LibraryGarmentMediaRole]

export const LIBRARY_GARMENT_MEDIA_ROLES: readonly LibraryGarmentMediaRole[] =
  Object.values(LibraryGarmentMediaRole)

export function isLibraryGarmentMediaRole(
  value: string,
): value is LibraryGarmentMediaRole {
  return (LIBRARY_GARMENT_MEDIA_ROLES as readonly string[]).includes(value)
}

export type LibraryModelSlot = {
  id: string
  role: LibraryModelSlotRole
  objectKey: string
  /** Stable thumb object key when distinct from objectKey. */
  thumbObjectKey?: string | null
  thumbUrl?: string
  imageUrl?: string | null
  sortOrder: number
  /** APIMart Seedance private-avatar id (read-only). */
  seedanceAssetId?: string | null
  /** `asset://…` when Active (read-only). */
  seedanceAssetUrl?: string | null
  /** Active | Failed | processing | … (read-only). */
  seedanceAssetStatus?: string | null
  seedanceSyncedAt?: string | null
}

export type LibraryModelSummary = {
  id: string
  code: string | null
  name: string
  notes?: string | null
  hair?: string | null
  vibe?: string | null
  suitable?: string | null
  categoryId: string | null
  categoryName: string | null
  /** Signed grid cover (thumb preferred). */
  coverUrl: string | null
  /** Signed original cover for lightbox. */
  coverFullUrl?: string | null
  /** Original cover object key. */
  coverObjectKey?: string | null
  /** Web-preview cover object key when distinct. */
  coverThumbObjectKey?: string | null
  /** True when at least one model portrait slot is present. */
  ready: boolean
  /** system = builtin virtual model; user = created by a member. */
  origin: 'system' | 'user'
  /** True only when this viewer created the model and it is not builtin. */
  deletable: boolean
  createdAt: string
  updatedAt: string
}

export type LibraryModelDetail = LibraryModelSummary & {
  slots: LibraryModelSlot[]
}

export type LibraryModelListResponse = {
  items: LibraryModelSummary[]
}

export type CreateLibraryModelRequest = {
  name: string
  code?: string | null
  notes?: string | null
  hair?: string | null
  vibe?: string | null
  suitable?: string | null
  categoryId?: string | null
}

export type UpdateLibraryModelRequest = {
  name?: string
  code?: string | null
  notes?: string | null
  hair?: string | null
  vibe?: string | null
  suitable?: string | null
  categoryId?: string | null
}

export type RegisterLibraryModelSlotRequest = {
  id?: string
  role: LibraryModelSlotRole
  objectKey: string
  thumbObjectKey?: string | null
  sortOrder?: number
}

export type RegisterLibraryModelSlotsRequest = {
  slots: RegisterLibraryModelSlotRequest[]
}

export type LibraryGarmentMedia = {
  id: string
  role: LibraryGarmentMediaRole
  objectKey: string
  /** Stable thumb object key when distinct from objectKey. */
  thumbObjectKey?: string | null
  thumbUrl?: string
  imageUrl?: string | null
  sortOrder: number
}

export type LibraryGarmentSummary = {
  id: string
  name: string
  notes?: string | null
  color?: string | null
  style?: string | null
  hemNote?: string | null
  categoryId: string | null
  categoryName: string | null
  /** Signed grid cover (thumb preferred). */
  coverUrl: string | null
  /** Signed original cover for lightbox. */
  coverFullUrl?: string | null
  /** Original cover object key. */
  coverObjectKey?: string | null
  /** Web-preview cover object key when distinct. */
  coverThumbObjectKey?: string | null
  /** True when at least one primary media exists. */
  ready: boolean
  createdAt: string
  updatedAt: string
}

export type LibraryGarmentDetail = LibraryGarmentSummary & {
  media: LibraryGarmentMedia[]
}

export type LibraryGarmentListResponse = {
  items: LibraryGarmentSummary[]
}

export type CreateLibraryGarmentRequest = {
  name: string
  notes?: string | null
  color?: string | null
  style?: string | null
  hemNote?: string | null
  categoryId?: string | null
}

export type UpdateLibraryGarmentRequest = {
  name?: string
  notes?: string | null
  color?: string | null
  style?: string | null
  hemNote?: string | null
  categoryId?: string | null
}

export type RegisterLibraryGarmentMediaRequest = {
  id?: string
  role: LibraryGarmentMediaRole
  objectKey: string
  thumbObjectKey?: string | null
  sortOrder?: number
}

export type RegisterLibraryGarmentMediaListRequest = {
  media: RegisterLibraryGarmentMediaRequest[]
}

export const LibrarySceneMediaRole = {
  Primary: 'primary',
  Other: 'other',
} as const

export type LibrarySceneMediaRole =
  (typeof LibrarySceneMediaRole)[keyof typeof LibrarySceneMediaRole]

export const LIBRARY_SCENE_MEDIA_ROLES: readonly LibrarySceneMediaRole[] =
  Object.values(LibrarySceneMediaRole)

export function isLibrarySceneMediaRole(
  value: string,
): value is LibrarySceneMediaRole {
  return (LIBRARY_SCENE_MEDIA_ROLES as readonly string[]).includes(value)
}

export type LibrarySceneMedia = {
  id: string
  role: LibrarySceneMediaRole
  objectKey: string
  /** Stable thumb object key when distinct from objectKey. */
  thumbObjectKey?: string | null
  thumbUrl?: string
  imageUrl?: string | null
  sortOrder: number
}

export type LibrarySceneSummary = {
  id: string
  name: string
  notes?: string | null
  categoryId: string | null
  categoryName: string | null
  /** Signed grid cover (thumb preferred). */
  coverUrl: string | null
  /** Signed original cover for lightbox. */
  coverFullUrl?: string | null
  /** Original cover object key. */
  coverObjectKey?: string | null
  /** Web-preview cover object key when distinct. */
  coverThumbObjectKey?: string | null
  /** True when at least one primary media exists. */
  ready: boolean
  createdAt: string
  updatedAt: string
}

export type LibrarySceneDetail = LibrarySceneSummary & {
  media: LibrarySceneMedia[]
}

export type LibrarySceneListResponse = {
  items: LibrarySceneSummary[]
}

export type CreateLibrarySceneRequest = {
  name: string
  notes?: string | null
  categoryId?: string | null
}

export type UpdateLibrarySceneRequest = {
  name?: string
  notes?: string | null
  categoryId?: string | null
}

export type RegisterLibrarySceneMediaRequest = {
  id?: string
  role: LibrarySceneMediaRole
  objectKey: string
  thumbObjectKey?: string | null
  sortOrder?: number
}

export type RegisterLibrarySceneMediaListRequest = {
  media: RegisterLibrarySceneMediaRequest[]
}

export type LibraryListQuery = {
  q?: string
  ready?: boolean
  /** Filter by category id. */
  categoryId?: string
  /** When true, only assets with no category. */
  uncategorized?: boolean
  page?: number
  pageSize?: number
}
