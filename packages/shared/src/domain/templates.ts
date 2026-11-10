export type TemplateKind = 'image' | 'video' | 'replicate' | 'other'

/** Catalog provenance — seed/system pack vs user-created. Not forgeable via Create. */
export type TemplateOrigin = 'system' | 'user'

export type Template = {
  id: string
  title: string
  kind: TemplateKind
  moduleId: string
  featureId?: string | null
  thumbUrl?: string | null
  /** Stable progressive-preview MP4 URL (hover stream); prefer cacheable public path. */
  previewVideoUrl?: string | null
  /** system = seeded catalog; user = created via POST /templates. */
  origin: TemplateOrigin
  tags: string[]
  createdAt: string
  updatedAt: string
}

export type CreateTemplateRequest = {
  title: string
  kind: TemplateKind
  moduleId: string
  featureId?: string | null
  tags?: string[]
  thumbUrl?: string | null
  previewVideoUrl?: string | null
}
