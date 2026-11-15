/** Project-private image-set library (tenant object storage + Postgres). */

export type ImageSetGroup = {
  id: string
  name: string
  sortOrder: number
  createdAt: string
  updatedAt: string
}

/** Wall card shape — aligned with ProductSetSummary for reuse. */
export type ImageSetSummary = {
  id: string
  groupId: string
  /** Display group name. */
  group: string
  name: string
  count: number
  coverUrl: string | null
  /** Key used to sign coverUrl (prefer scene thumbObjectKey). */
  coverObjectKey?: string | null
}

export type ImageSetScene = {
  id: string
  name: string
  sortOrder: number
  objectKey: string
  /** Object-store key for thumbUrl when distinct from objectKey. */
  thumbObjectKey?: string | null
  thumbUrl: string
  imageUrl?: string | null
}

export type ImageSetDetail = ImageSetSummary & {
  scenes: ImageSetScene[]
}

export type ImageSetListResponse = {
  groups: ImageSetGroup[]
  sets: ImageSetSummary[]
}

export type CreateImageSetGroupRequest = {
  name: string
}

export type UpdateImageSetGroupRequest = {
  name?: string
  sortOrder?: number
}

export type CreateImageSetRequest = {
  name: string
  groupId: string
}

export type UpdateImageSetRequest = {
  name?: string
  groupId?: string
}

export type RegisterImageSetSceneRequest = {
  /** Optional client-allocated id (must match object key scene segment). */
  id?: string
  objectKey: string
  thumbObjectKey?: string | null
  name: string
  sortOrder?: number
}

export type RegisterImageSetScenesRequest = {
  scenes: RegisterImageSetSceneRequest[]
}

export type UpdateImageSetSceneRequest = {
  name?: string
  sortOrder?: number
}
