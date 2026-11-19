/**
 * Extract reference media from job.input for the Jobs detail compare dialog.
 * Pure — no DOM. Best-effort across modules; unknown shapes → [].
 */
import {
  JobRole,
  displayFullUrl,
  listEffectgenDetailSlots,
  parseBuyerShowJobInput,
  parseCreativeImagegenJobInput,
  parseEffectgenJobInput,
  parseModelWhiteJobInput,
  parseVideogenJobInput,
  parseWhiteBgJobInput,
  primaryUnitOutput,
  type Job,
  type JobOutput,
  type JobStatus,
} from '@vertexidea/shared'

export type DetailRefKind = 'image' | 'video'

export type DetailRefMedia = {
  /** Display / lightbox URL (prefer fresh signed thumb after hydrate). */
  url: string
  /** Compact preview URL when distinct from `url` (WebP thumb). */
  thumbUrl?: string | null
  /** Compact label e.g. 鞋 / 参考视频 */
  label: string
  kind: DetailRefKind
  /** Logical object-store key when parseable from a signed URL. */
  objectKey?: string | null
}

/**
 * Recover logical object key from a signed TOS/S3 URL path.
 * Strips optional env prefix until `org_…/` or `templates/`.
 */
export function objectKeyFromMediaUrl(url: string): string | null {
  try {
    const path = decodeURIComponent(new URL(url).pathname).replace(/^\/+/, '')
    if (!path) return null
    const orgIdx = path.search(/org_[A-Za-z0-9_-]+\//)
    if (orgIdx >= 0) return path.slice(orgIdx)
    const tpl = path.match(/(?:^|\/)(templates\/.+)$/)
    if (tpl?.[1]) return tpl[1]
    // Product-set catalog scenes live under aicgy/ (shared, not tenant-prefixed).
    const aicgy = path.match(/(?:^|\/)(aicgy\/.+)$/)
    if (aicgy?.[1]) return aicgy[1]
    const library = path.match(/(?:^|\/)(system\/library\/.+)$/)
    if (library?.[1]) return library[1]
    return null
  } catch {
    return null
  }
}

export type DetailResultMedia = {
  thumbUrl: string | null
  fullUrl: string | null
  kind: DetailRefKind
  output: JobOutput | null
  /** Store key when present on the output DTO. */
  objectKey?: string | null
}

export type JobDetailRow = {
  key: string
  /** 1-based display index */
  index: number
  status: JobStatus
  errorMessage: string | null
  refs: DetailRefMedia[]
  result: DetailResultMedia
  /** Unit job id when batch child; else parent job id */
  jobId: string
}

function asRecord(input: unknown): Record<string, unknown> | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null
  return input as Record<string, unknown>
}

function pushUrl(
  out: DetailRefMedia[],
  url: string | null | undefined,
  label: string,
  kind: DetailRefKind = 'image',
  objectKey?: string | null,
): void {
  const u = typeof url === 'string' ? url.trim() : ''
  if (!u) return
  if (out.some((r) => r.url === u)) return
  const key =
    (typeof objectKey === 'string' && objectKey.trim()) ||
    objectKeyFromMediaUrl(u)
  out.push({
    url: u,
    thumbUrl: null,
    label,
    kind,
    objectKey: key || null,
  })
}

/**
 * Apply atomic signed pairs (same generation for thumb + original).
 * `pairs` maps logical objectKey → { url, thumbUrl }.
 * When a key was not re-signed, keep a still-fresh create-time snapshot;
 * only blank expired snapshots (avoid broken `<img>`).
 */
export function hydrateDetailRefs(
  refs: DetailRefMedia[],
  pairs: Map<string, { url: string; thumbUrl: string | null }>,
  opts?: {
    clearUnhydratedThumbs?: boolean
    urlIsFresh?: (url: string) => boolean
  },
): DetailRefMedia[] {
  const clearUnhydrated = opts?.clearUnhydratedThumbs === true
  const urlIsFresh = opts?.urlIsFresh
  return refs.map((ref) => {
    const key = ref.objectKey?.trim()
    if (!key) return ref
    const hit = pairs.get(key)
    if (!hit) {
      if (!clearUnhydrated) return ref
      if (ref.url && urlIsFresh?.(ref.url) !== false) return ref
      return { ...ref, thumbUrl: null, url: '' }
    }
    const thumb = hit.thumbUrl?.trim() || null
    const full = hit.url.trim()
    return {
      ...ref,
      // Compact UI: thumb only (MEDIA_THUMBS). Full stays for lightbox authority.
      url: full || ref.url,
      thumbUrl: thumb,
    }
  })
}

export function collectRefObjectKeys(rows: JobDetailRow[]): string[] {
  const keys = new Set<string>()
  for (const row of rows) {
    for (const ref of row.refs) {
      const k = ref.objectKey?.trim()
      if (k) keys.add(k)
    }
    const rk = row.result.objectKey?.trim()
    if (rk) keys.add(rk)
  }
  return [...keys]
}

/** Apply signed pairs to result tiles — still compact = thumb only, never original. */
export function hydrateDetailResult(
  result: DetailResultMedia,
  pairs: Map<string, { url: string; thumbUrl: string | null }>,
): DetailResultMedia {
  const key = result.objectKey?.trim()
  if (!key) {
    if (result.kind === 'video') return result
    // Drop any accidental original-as-thumb from DTO fallbacks.
    return {
      ...result,
      thumbUrl: result.thumbUrl?.trim() || null,
    }
  }
  const hit = pairs.get(key)
  if (!hit) {
    if (result.kind === 'video') return result
    return { ...result, thumbUrl: result.thumbUrl?.trim() || null }
  }
  const thumb = hit.thumbUrl?.trim() || null
  const full = hit.url.trim()
  return {
    ...result,
    fullUrl: full || result.fullUrl,
    thumbUrl: result.kind === 'video' ? thumb : thumb,
  }
}

function pushUrlList(
  out: DetailRefMedia[],
  urls: string[] | undefined,
  label: string,
  kind: DetailRefKind = 'image',
  objectKeys?: (string | null)[] | undefined,
): void {
  const list = urls ?? []
  for (let i = 0; i < list.length; i++) {
    pushUrl(out, list[i], label, kind, objectKeys?.[i] ?? null)
  }
}

/** Harvest string / string[] fields whose names look like media URLs. */
function harvestGenericUrls(input: unknown): DetailRefMedia[] {
  const bag = asRecord(input)
  if (!bag) return []
  const out: DetailRefMedia[] = []
  for (const [key, value] of Object.entries(bag)) {
    if (!/url/i.test(key)) continue
    if (typeof value === 'string') {
      const kind: DetailRefKind = /video/i.test(key) ? 'video' : 'image'
      pushUrl(out, value, key, kind)
    } else if (Array.isArray(value)) {
      const kind: DetailRefKind = /video/i.test(key) ? 'video' : 'image'
      for (const item of value) {
        if (typeof item === 'string') pushUrl(out, item, key, kind)
      }
    }
  }
  return out
}

export function extractJobDetailRefs(
  module: string,
  feature: string | undefined,
  input: unknown,
): DetailRefMedia[] {
  if (module === 'videogen') {
    try {
      const v = parseVideogenJobInput(input)
      const out: DetailRefMedia[] = []
      pushUrlList(out, v.shoeImageUrls, '鞋', 'image', v.shoeImageObjectKeys)
      pushUrlList(
        out,
        v.apparelImageUrls,
        '服装',
        'image',
        v.apparelImageObjectKeys,
      )
      pushUrlList(out, v.faceImageUrls, '模特', 'image', v.faceImageObjectKeys)
      pushUrlList(
        out,
        v.backgroundImageUrls,
        '场景',
        'image',
        v.backgroundImageObjectKeys,
      )
      pushUrl(out, v.videoUrl, '参考视频', 'video', v.videoObjectKey)
      return out
    } catch {
      return harvestGenericUrls(input)
    }
  }

  if (module === 'imagegen') {
    try {
      const c = parseCreativeImagegenJobInput(input)
      const out: DetailRefMedia[] = []
      pushUrlList(out, c.refImageUrls, '参考')
      return out.length > 0 ? out : harvestGenericUrls(input)
    } catch {
      return harvestGenericUrls(input)
    }
  }

  if (module === 'effectgen' && feature === 'white-bg') {
    try {
      const w = parseWhiteBgJobInput(input)
      const out: DetailRefMedia[] = []
      pushUrlList(out, w.imageUrls, '商品')
      return out
    } catch {
      return harvestGenericUrls(input)
    }
  }

  if (module === 'effectgen' && feature === 'model-white') {
    try {
      const m = parseModelWhiteJobInput(input)
      const out: DetailRefMedia[] = []
      pushUrlList(out, m.productImageUrls, '商品')
      pushUrl(out, m.identityImageUrl, '身份')
      pushUrl(out, m.fullbodyImageUrl, '全身')
      pushUrl(out, m.garmentImageUrl, '服装')
      return out
    } catch {
      return harvestGenericUrls(input)
    }
  }

  if (module === 'effectgen' && feature === 'buyer-show') {
    try {
      const show = parseBuyerShowJobInput(input)
      const out: DetailRefMedia[] = []
      pushUrlList(out, show.productImageUrls, '商品')
      pushUrl(out, show.modelImageUrl, '模特')
      pushUrl(out, show.garmentImageUrl, '服装')
      pushUrl(out, show.backgroundImageUrl, '场景')
      return out
    } catch {
      return harvestGenericUrls(input)
    }
  }

  if (module === 'effectgen') {
    try {
      const e = parseEffectgenJobInput(input)
      const out: DetailRefMedia[] = []
      for (const slot of listEffectgenDetailSlots(e)) {
        slot.urls.forEach((url, i) => {
          pushUrl(out, url, slot.label, 'image', slot.objectKeys[i] ?? null)
        })
      }
      return out.length > 0 ? out : harvestGenericUrls(input)
    } catch {
      return harvestGenericUrls(input)
    }
  }

  return harvestGenericUrls(input)
}

function resultFromOutput(output: JobOutput | null): DetailResultMedia {
  if (!output) {
    return {
      thumbUrl: null,
      fullUrl: null,
      kind: 'image',
      output: null,
      objectKey: null,
    }
  }
  const isVideo = output.kind === 'video'
  const fullUrl = displayFullUrl({
    url: output.url,
    thumbUrl: output.thumbUrl,
  })
  // Compact tile: poster/thumb only — never fall back to original jpeg/png (MEDIA_THUMBS).
  const thumbUrl = output.thumbUrl?.trim() || null
  const objectKey =
    output.objectKey?.trim() ||
    (fullUrl ? objectKeyFromMediaUrl(fullUrl) : null)
  return {
    thumbUrl,
    fullUrl,
    kind: isVideo ? 'video' : 'image',
    output,
    objectKey,
  }
}

/**
 * Build compare rows from a freshly fetched parent job and optional unit jobs.
 * `unitJobsById` must contain each batch child when `job.role === batch`.
 */
export function buildJobDetailRows(
  job: Job,
  unitJobsById: Map<string, Job> = new Map(),
): JobDetailRow[] {
  if (job.role === JobRole.Batch && job.units && job.units.length > 0) {
    return [...job.units]
      .sort((a, b) => a.index - b.index)
      .map((unit, i) => {
        const child = unitJobsById.get(unit.id)
        const refs = extractJobDetailRefs(
          job.module,
          job.feature,
          child?.input ?? null,
        )
        const output =
          primaryUnitOutput(child?.outputs ?? unit.outputs) ?? null
        return {
          key: unit.id,
          index: i + 1,
          status: (child?.status ?? unit.status) as JobStatus,
          errorMessage:
            child?.errorMessage?.trim() ||
            unit.errorMessage?.trim() ||
            null,
          refs,
          result: resultFromOutput(output),
          jobId: unit.id,
        }
      })
  }

  const refs = extractJobDetailRefs(job.module, job.feature, job.input)
  const outputs = job.outputs ?? []
  if (outputs.length === 0) {
    return [
      {
        key: `${job.id}:empty`,
        index: 1,
        status: job.status,
        errorMessage: job.errorMessage?.trim() || null,
        refs,
        result: resultFromOutput(null),
        jobId: job.id,
      },
    ]
  }

  return outputs.map((output, i) => ({
    key: output.id || `${job.id}:${i}`,
    index: i + 1,
    status: job.status,
    errorMessage:
      i === 0 ? job.errorMessage?.trim() || null : null,
    refs,
    result: resultFromOutput(output),
    jobId: job.id,
  }))
}
