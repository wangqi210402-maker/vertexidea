/**
 * Per-model image capability table — lives on `capabilities` JSON of catalog rows.
 * UI (admin debug + product imagegen) must drive size/aspect/resolution from these
 * fields; never invent OpenAI-style WxH lists when the model does not support them.
 */

/** How UI params map onto AdminModelDebugImageFields / upstream wire. */
export type ImageSizeWireMode =
  /** APIMart-style: upstream `size` = aspect ratio; `resolution` = tier. */
  | 'aspect_and_resolution'
  /**
   * Ark / Seedream-style: upstream `size` = resolution tier, or exact WxH when
   * `pixelSizes[resolution][aspect]` is present.
   */
  | 'resolution_as_size'
  /** OpenAI-style: upstream `size` is an exact pixel enum from `sizes[]`. */
  | 'pixels'

export type ImageModelCapabilities = {
  /** Aspect ratios shown in UI (e.g. `1:1`, `16:9`). Omit/empty → no aspect control. */
  aspectRatios?: string[]
  defaultAspectRatio?: string
  /** Resolution tiers (e.g. `1K`, `2K`). Omit/empty → no resolution control. */
  resolutions?: string[]
  defaultResolution?: string
  /**
   * Exact `size` enums when wire mode is `pixels`, or rare models that only
   * expose a flat size list. Omit/empty → no size dropdown.
   */
  sizes?: string[]
  defaultSize?: string
  /**
   * Optional WxH lookup for `resolution_as_size` when aspect is also chosen:
   * `pixelSizes[resolution][aspectRatio] → "2816x1584"`.
   */
  pixelSizes?: Record<string, Record<string, string>>
  /** Whether upstream accepts a numeric seed. */
  seed?: boolean
  /** Wire mapping; default `aspect_and_resolution`. */
  sizeWire?: ImageSizeWireMode
  /**
   * Max images in one generate/edit request (effect + refs + logos).
   * Omit when unknown — callers must not invent a fake unlimited cap.
   */
  maxInputImages?: number
  /**
   * Max stills one request may ask for (`n`). Omit → the creative ceiling.
   * Seedream 5.5 only accepts `1`.
   */
  maxOutputImages?: number
}

export type ImageWireParams = {
  /** Value for AdminModelDebugImageFields.size / upstream size. */
  size?: string
  /** Value for aspectRatio / aspect (legacy alias). */
  aspectRatio?: string
  /** Value for AdminModelDebugImageFields.resolution. */
  resolution?: string
}

function asStringList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  const out: string[] = []
  for (const item of raw) {
    if (typeof item !== 'string') continue
    const t = item.trim()
    if (t) out.push(t)
  }
  return out
}

function asStringMapMap(
  raw: unknown,
): Record<string, Record<string, string>> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined
  const out: Record<string, Record<string, string>> = {}
  for (const [res, inner] of Object.entries(raw as Record<string, unknown>)) {
    if (!inner || typeof inner !== 'object' || Array.isArray(inner)) continue
    const row: Record<string, string> = {}
    for (const [ar, px] of Object.entries(inner as Record<string, unknown>)) {
      if (typeof px === 'string' && px.trim()) row[ar] = px.trim()
    }
    if (Object.keys(row).length > 0) out[res] = row
  }
  return Object.keys(out).length > 0 ? out : undefined
}

/** Parse catalog `capabilities` bag → typed image capability table. */
export function parseImageCapabilities(
  raw: Record<string, unknown> | null | undefined,
): ImageModelCapabilities {
  if (!raw) return {}
  const sizeWireRaw = raw.sizeWire
  const sizeWire: ImageSizeWireMode | undefined =
    sizeWireRaw === 'aspect_and_resolution' ||
    sizeWireRaw === 'resolution_as_size' ||
    sizeWireRaw === 'pixels'
      ? sizeWireRaw
      : undefined

  const aspectRatios = asStringList(raw.aspectRatios)
  const resolutions = asStringList(raw.resolutions)
  const sizes = asStringList(raw.sizes)

  return {
    aspectRatios: aspectRatios.length > 0 ? aspectRatios : undefined,
    defaultAspectRatio:
      typeof raw.defaultAspectRatio === 'string' && raw.defaultAspectRatio.trim()
        ? raw.defaultAspectRatio.trim()
        : undefined,
    resolutions: resolutions.length > 0 ? resolutions : undefined,
    defaultResolution:
      typeof raw.defaultResolution === 'string' && raw.defaultResolution.trim()
        ? raw.defaultResolution.trim()
        : undefined,
    sizes: sizes.length > 0 ? sizes : undefined,
    defaultSize:
      typeof raw.defaultSize === 'string' && raw.defaultSize.trim()
        ? raw.defaultSize.trim()
        : undefined,
    pixelSizes: asStringMapMap(raw.pixelSizes),
    seed: raw.seed === true ? true : undefined,
    sizeWire,
    maxInputImages: asPositiveInt(raw.maxInputImages),
    maxOutputImages: asPositiveInt(raw.maxOutputImages),
  }
}

function asPositiveInt(raw: unknown): number | undefined {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return undefined
  const n = Math.trunc(raw)
  if (n < 1) return undefined
  return n
}

/** Max images for one effectgen request; undefined when model has no documented cap. */
export function maxEffectgenInputImages(
  caps: ImageModelCapabilities,
): number | undefined {
  return caps.maxInputImages
}

function pickDefault(
  list: string[] | undefined,
  preferred: string | undefined,
): string {
  if (!list || list.length === 0) return ''
  if (preferred && list.includes(preferred)) return preferred
  return list[0]!
}

/** Default aspect for UI when model (or selection) changes. */
export function defaultImageAspectRatio(caps: ImageModelCapabilities): string {
  return pickDefault(caps.aspectRatios, caps.defaultAspectRatio)
}

/** Default resolution for UI when model (or selection) changes. */
export function defaultImageResolution(caps: ImageModelCapabilities): string {
  return pickDefault(caps.resolutions, caps.defaultResolution)
}

/** Default size for UI when model (or selection) changes. */
export function defaultImageSize(caps: ImageModelCapabilities): string {
  return pickDefault(caps.sizes, caps.defaultSize)
}

/**
 * Map UI selections → debug/job wire fields according to `sizeWire`.
 * Omits keys the model does not advertise.
 */
export function resolveImageWireParams(
  caps: ImageModelCapabilities,
  ui: {
    aspectRatio?: string
    resolution?: string
    size?: string
  },
): ImageWireParams {
  const wire = caps.sizeWire ?? 'aspect_and_resolution'
  const aspect =
    ui.aspectRatio && caps.aspectRatios?.includes(ui.aspectRatio)
      ? ui.aspectRatio
      : defaultImageAspectRatio(caps)
  const resolution =
    ui.resolution && caps.resolutions?.includes(ui.resolution)
      ? ui.resolution
      : defaultImageResolution(caps)
  const size =
    ui.size && caps.sizes?.includes(ui.size)
      ? ui.size
      : defaultImageSize(caps)

  if (wire === 'pixels') {
    const out: ImageWireParams = {}
    if (size) out.size = size
    if (aspect) out.aspectRatio = aspect
    if (resolution) out.resolution = resolution
    return out
  }

  if (wire === 'resolution_as_size') {
    const out: ImageWireParams = {}
    if (aspect) out.aspectRatio = aspect
    if (resolution) out.resolution = resolution
    const mapped =
      resolution && aspect
        ? caps.pixelSizes?.[resolution]?.[aspect]
        : undefined
    if (mapped) out.size = mapped
    else if (resolution) out.size = resolution
    else if (size) out.size = size
    return out
  }

  // aspect_and_resolution (APIMart family): size carries aspect ratio.
  const out: ImageWireParams = {}
  if (aspect) {
    out.size = aspect
    out.aspectRatio = aspect
  }
  if (resolution) out.resolution = resolution
  return out
}

/** True when the model exposes any size/aspect/resolution control. */
export function hasImageGeometryControls(caps: ImageModelCapabilities): boolean {
  return Boolean(
    (caps.aspectRatios && caps.aspectRatios.length > 0) ||
      (caps.resolutions && caps.resolutions.length > 0) ||
      (caps.sizes && caps.sizes.length > 0),
  )
}
