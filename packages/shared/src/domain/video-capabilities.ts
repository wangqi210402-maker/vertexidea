/**
 * Per-model video capability table — lives on `capabilities` JSON of catalog rows.
 * UI (admin debug + product videogen) must drive duration/aspect/resolution/audio
 * from these fields; never invent hardcoded duration or WxH lists when empty.
 */

/** How UI params map onto AdminModelDebugVideoFields / upstream wire. */
export type VideoSizeWireMode =
  /** APIMart Seedance/Wan: upstream `size` = aspect; `resolution` = tier. */
  | 'size_as_aspect'
  /** Qixing Seedance: upstream `ratio` = aspect (no size field). */
  | 'ratio'

export type VideoModelCapabilities = {
  /** Aspect ratios shown in UI (e.g. `16:9`, `adaptive`). Omit/empty → no aspect control. */
  aspectRatios?: string[]
  defaultAspectRatio?: string
  /** Resolution tiers (e.g. `480p`, `720p`, `1080p`). Omit/empty → no resolution control. */
  resolutions?: string[]
  defaultResolution?: string
  /**
   * Preferred duration presets (seconds). Slider step is derived from gaps
   * (GCD) when present; otherwise step defaults to 1s.
   */
  durations?: number[]
  defaultDuration?: number
  /** Inclusive bounds for the duration slider (preferred over list min/max). */
  minDuration?: number
  maxDuration?: number
  /** When true, UI may offer `duration = -1` (model-chosen length) as a separate control. */
  durationAuto?: boolean
  /** Whether the same model row can request audio (`generateAudio` / `audio`). */
  generateAudio?: boolean
  /** Default for the generate-audio toggle when capability is present. */
  defaultGenerateAudio?: boolean
  /** Whether upstream accepts a numeric seed. */
  seed?: boolean
  /** Wire mapping; default `size_as_aspect`. */
  sizeWire?: VideoSizeWireMode
  /** Max reference images for R2V / multimodal video. */
  maxReferenceImages?: number
  /** Max reference videos for multimodal video. */
  maxReferenceVideos?: number
  /** Max total reference files across modalities (images+videos+audio). */
  maxReferenceFiles?: number
  /**
   * Max total duration (seconds) of all reference videos combined.
   * Wan 3.0: 15. Omit when the channel does not document a sum cap.
   */
  maxReferenceVideoDurationSec?: number
}

export type VideoWireParams = {
  /** Value for AdminModelDebug size / upstream size (APIMart aspect). */
  size?: string
  /** Value for aspectRatio / aspect (legacy alias) / qixing ratio. */
  aspectRatio?: string
  /** Value for AdminModelDebug resolution / upstream resolution. */
  resolution?: string
  /** Duration in seconds, or `-1` when auto. */
  duration?: number
  generateAudio?: boolean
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

function asNumberList(raw: unknown): number[] {
  if (!Array.isArray(raw)) return []
  const out: number[] = []
  for (const item of raw) {
    if (typeof item !== 'number' || !Number.isFinite(item)) continue
    const n = Math.trunc(item)
    // Allow -1 (auto) and positive seconds only.
    if (n === -1 || n >= 1) out.push(n)
  }
  return out
}

function asPositiveInt(raw: unknown): number | undefined {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return undefined
  const n = Math.trunc(raw)
  if (n < 1) return undefined
  return n
}

function pickDefaultString(
  list: string[] | undefined,
  preferred: string | undefined,
): string {
  if (!list || list.length === 0) return ''
  if (preferred && list.includes(preferred)) return preferred
  return list[0]!
}

function pickDefaultDuration(
  list: number[] | undefined,
  preferred: number | undefined,
): number | undefined {
  if (!list || list.length === 0) return undefined
  if (preferred != null && list.includes(preferred)) return preferred
  return list[0]
}

/** Parse catalog `capabilities` bag → typed video capability table. */
export function parseVideoCapabilities(
  raw: Record<string, unknown> | null | undefined,
): VideoModelCapabilities {
  if (!raw) return {}
  const sizeWireRaw = raw.sizeWire
  const sizeWire: VideoSizeWireMode | undefined =
    sizeWireRaw === 'size_as_aspect' || sizeWireRaw === 'ratio'
      ? sizeWireRaw
      : undefined

  const aspectRatios = asStringList(raw.aspectRatios)
  const resolutions = asStringList(raw.resolutions)
  const durations = asNumberList(raw.durations).filter((d) => d !== -1)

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
    durations: durations.length > 0 ? durations : undefined,
    defaultDuration: asPositiveInt(raw.defaultDuration),
    minDuration: asPositiveInt(raw.minDuration),
    maxDuration: asPositiveInt(raw.maxDuration),
    durationAuto: raw.durationAuto === true ? true : undefined,
    generateAudio: raw.generateAudio === true ? true : undefined,
    defaultGenerateAudio:
      typeof raw.defaultGenerateAudio === 'boolean'
        ? raw.defaultGenerateAudio
        : undefined,
    seed: raw.seed === true ? true : undefined,
    sizeWire,
    maxReferenceImages: asPositiveInt(raw.maxReferenceImages),
    maxReferenceVideos: asPositiveInt(raw.maxReferenceVideos),
    maxReferenceFiles: asPositiveInt(raw.maxReferenceFiles),
    maxReferenceVideoDurationSec: asPositiveInt(
      raw.maxReferenceVideoDurationSec,
    ),
  }
}

/** Default aspect for UI when model (or selection) changes. */
export function defaultVideoAspectRatio(caps: VideoModelCapabilities): string {
  return pickDefaultString(caps.aspectRatios, caps.defaultAspectRatio)
}

/** Default resolution for UI when model (or selection) changes. */
export function defaultVideoResolution(caps: VideoModelCapabilities): string {
  return pickDefaultString(caps.resolutions, caps.defaultResolution)
}

function gcd(a: number, b: number): number {
  let x = Math.abs(Math.trunc(a))
  let y = Math.abs(Math.trunc(b))
  while (y !== 0) {
    const t = y
    y = x % y
    x = t
  }
  return x || 1
}

/** Step from consecutive duration gaps (GCD), else 1s. */
function durationStepFromList(durations: number[]): number {
  const sorted = [...durations].filter((d) => d >= 1).sort((a, b) => a - b)
  if (sorted.length < 2) return 1
  let g = 0
  for (let i = 1; i < sorted.length; i++) {
    const diff = sorted[i]! - sorted[i - 1]!
    if (diff <= 0) continue
    g = g === 0 ? diff : gcd(g, diff)
  }
  return g >= 1 ? g : 1
}

export type VideoDurationRange = {
  min: number
  max: number
  step: number
}

/**
 * Continuous duration range for a slider. Uses `minDuration`/`maxDuration`
 * when set; otherwise the min/max of `durations`. Returns null when no range.
 */
export function videoDurationRange(
  caps: VideoModelCapabilities,
): VideoDurationRange | null {
  const positives = (caps.durations ?? []).filter((d) => d >= 1)
  const min =
    caps.minDuration ??
    (positives.length > 0 ? Math.min(...positives) : undefined)
  const max =
    caps.maxDuration ??
    (positives.length > 0 ? Math.max(...positives) : undefined)
  if (min == null || max == null || min > max) return null
  return { min, max, step: durationStepFromList(positives) }
}

function snapDurationToRange(value: number, range: VideoDurationRange): number {
  const clamped = Math.min(range.max, Math.max(range.min, Math.trunc(value)))
  const steps = Math.round((clamped - range.min) / range.step)
  const snapped = range.min + steps * range.step
  return Math.min(range.max, Math.max(range.min, snapped))
}

/** Resolve a UI duration into a wire-safe value (clamp/snap or auto). */
export function resolveVideoDuration(
  caps: VideoModelCapabilities,
  uiDuration: number | undefined,
): number | undefined {
  if (uiDuration === -1 && caps.durationAuto) return -1
  const range = videoDurationRange(caps)
  if (range) {
    if (uiDuration != null && Number.isFinite(uiDuration) && uiDuration > 0) {
      return snapDurationToRange(uiDuration, range)
    }
    const preferred = caps.defaultDuration
    if (preferred != null) return snapDurationToRange(preferred, range)
    if (caps.durations?.length) {
      const d = pickDefaultDuration(caps.durations, preferred)
      if (d != null && d > 0) return snapDurationToRange(d, range)
    }
    return range.min
  }
  const opts = videoDurationOptions(caps)
  if (uiDuration != null && opts.includes(uiDuration)) return uiDuration
  return pickDefaultDuration(caps.durations, caps.defaultDuration)
}

/** Default duration for UI when model (or selection) changes. */
export function defaultVideoDuration(
  caps: VideoModelCapabilities,
): number | undefined {
  return resolveVideoDuration(caps, caps.defaultDuration)
}

/**
 * Discrete duration list for legacy Select UIs — includes `-1` when
 * `durationAuto`. Prefer `videoDurationRange` + Slider for new surfaces.
 */
export function videoDurationOptions(caps: VideoModelCapabilities): number[] {
  const base = caps.durations ?? []
  if (caps.durationAuto && !base.includes(-1)) return [...base, -1]
  return [...base]
}

/**
 * Map UI selections → debug/job wire fields according to `sizeWire`.
 * Omits keys the model does not advertise.
 */
export function resolveVideoWireParams(
  caps: VideoModelCapabilities,
  ui: {
    aspectRatio?: string
    resolution?: string
    duration?: number
    generateAudio?: boolean
  },
): VideoWireParams {
  const wire = caps.sizeWire ?? 'size_as_aspect'
  const aspect =
    ui.aspectRatio && caps.aspectRatios?.includes(ui.aspectRatio)
      ? ui.aspectRatio
      : defaultVideoAspectRatio(caps)
  const resolution =
    ui.resolution && caps.resolutions?.includes(ui.resolution)
      ? ui.resolution
      : defaultVideoResolution(caps)

  const duration = resolveVideoDuration(caps, ui.duration)

  const out: VideoWireParams = {}
  if (aspect) {
    out.aspectRatio = aspect
    if (wire === 'size_as_aspect') out.size = aspect
  }
  if (resolution) out.resolution = resolution
  if (duration != null) out.duration = duration
  if (caps.generateAudio === true && typeof ui.generateAudio === 'boolean') {
    out.generateAudio = ui.generateAudio
  }
  return out
}

/** True when the model exposes any duration/aspect/resolution control. */
export function hasVideoGeometryControls(caps: VideoModelCapabilities): boolean {
  return Boolean(
    (caps.aspectRatios && caps.aspectRatios.length > 0) ||
      (caps.resolutions && caps.resolutions.length > 0) ||
      (caps.durations && caps.durations.length > 0),
  )
}
