/**
 * Which detail images become a reusable template.
 * Generated output wins over the source file. Same object key is stored once.
 */

export const DETAIL_TEMPLATE_IMAGE_CAP = 60
export const DETAIL_TEMPLATE_PAGE_MAX = 100

export type ReplicaOrigin = 'packet' | 'template'

export type DetailTemplateCandidate = {
  role: string
  kind: string
  sortIndex: number
  relativePath: string
  objectKey: string | null
  jobId: string | null
}

export type DetailTemplateOutput = {
  jobId: string
  objectKey: string | null
}

export type DetailTemplateSource = {
  fileName: string
  objectKey: string
  sortIndex: number
  from: 'generated' | 'original'
}

const IMAGE_EXT = /\.(png|jpe?g|webp|gif|bmp|avif|heic|heif)$/i

export function replicaOriginOf(value: string | null | undefined): ReplicaOrigin {
  return value === 'template' ? 'template' : 'packet'
}

export function normalizeDetailTemplateName(raw: string): string | null {
  const name = raw.trim().replace(/\s+/g, ' ')
  if (!name || name.length > 256) return null
  return name
}

export function normalizeDetailTemplateCategoryName(raw: string): string | null {
  const name = raw.trim().replace(/\s+/g, ' ')
  if (!name || name.length > 32) return null
  return name
}

export function detailTemplateFileName(relativePath: string, index: number): string {
  const base = (relativePath.split('/').pop() || '').trim()
  const cleaned = base.replace(/[\\/:*?"<>|]/g, '_').replace(/\s+/g, ' ').slice(0, 80)
  if (cleaned && IMAGE_EXT.test(cleaned)) return cleaned
  const stem = cleaned.replace(/\.[^.]+$/, '').trim() || `详情图-${index + 1}`
  return `${stem.slice(0, 70)}.jpg`
}

function uniqueFileNames(items: DetailTemplateSource[]): DetailTemplateSource[] {
  const seen = new Map<string, number>()
  return items.map((item) => {
    const count = seen.get(item.fileName) ?? 0
    seen.set(item.fileName, count + 1)
    if (count === 0) return item
    const dot = item.fileName.lastIndexOf('.')
    const fileName =
      dot > 0
        ? `${item.fileName.slice(0, dot)}-${count + 1}${item.fileName.slice(dot)}`
        : `${item.fileName}-${count + 1}`
    return { ...item, fileName }
  })
}

/**
 * First matching output for a job wins. Callers pass newest outputs first.
 * Returns every eligible image, and how many exceed the library cap.
 */
export function selectDetailTemplateSources(
  files: DetailTemplateCandidate[],
  outputs: DetailTemplateOutput[],
): { items: DetailTemplateSource[]; omitted: number } {
  const outputKey = new Map<string, string>()
  for (const output of outputs) {
    const key = output.objectKey?.trim() ?? ''
    if (!output.jobId || !key || outputKey.has(output.jobId)) continue
    outputKey.set(output.jobId, key)
  }

  const ranked = files
    .map((file, index) => ({ file, index }))
    .filter(({ file }) => file.kind === 'image' && file.role === 'detail')
    .sort(
      (a, b) => a.file.sortIndex - b.file.sortIndex || a.index - b.index,
    )

  const chosen: DetailTemplateSource[] = []
  const seenKeys = new Set<string>()
  for (const { file } of ranked) {
    const generated = file.jobId ? outputKey.get(file.jobId) : undefined
    const objectKey = (generated || file.objectKey || '').trim()
    if (!objectKey || seenKeys.has(objectKey)) continue
    seenKeys.add(objectKey)
    chosen.push({
      fileName: detailTemplateFileName(file.relativePath, chosen.length),
      objectKey,
      sortIndex: chosen.length,
      from: generated ? 'generated' : 'original',
    })
  }

  const kept = uniqueFileNames(chosen.slice(0, DETAIL_TEMPLATE_IMAGE_CAP)).map(
    (item, sortIndex) => ({ ...item, sortIndex }),
  )
  return {
    items: kept,
    omitted: Math.max(0, chosen.length - DETAIL_TEMPLATE_IMAGE_CAP),
  }
}

export function detailTemplatePrefix(
  orgId: string,
  projectId: string,
  templateId: string,
): string {
  return `${orgId}/${projectId}/detail-templates/${templateId}/`
}

export type DetailTemplateCategory = {
  id: string
  name: string
  templateCount: number
}

export type DetailTemplateCatalog = {
  categories: DetailTemplateCategory[]
  uncategorizedCount: number
}

export type DetailTemplateSummary = {
  id: string
  name: string
  imageCount: number
  categoryId: string | null
  categoryName: string | null
  coverUrl: string | null
  sourcePacketId: string | null
  createdAt: string
  updatedAt: string
}

export type DetailTemplateImageView = {
  id: string
  fileName: string
  sortIndex: number
  url: string | null
}

export type DetailTemplateDetail = DetailTemplateSummary & {
  images: DetailTemplateImageView[]
}

export type DetailTemplateList = DetailTemplateCatalog & {
  items: DetailTemplateSummary[]
  total: number
  limit: number
  offset: number
}

/** Browser upload → POST /replicate/detail-templates (images[], no packet). */
export type CreateDetailTemplateUploadImage = {
  objectKey: string
  fileName?: string
}

export type CreateDetailTemplateFromUploadsRequest = {
  name: string
  categoryId?: string | null
  categoryName?: string
  images: CreateDetailTemplateUploadImage[]
}
