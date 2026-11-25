/**
 * 商品复刻数据包契约。
 * 浏览器只提交对象键和文案。角色由服务端按路径重新分类。
 */

export const PACKET_IMAGE_ROLES = ['main', 'detail', 'raw', 'other'] as const
export type PacketImageRole = (typeof PACKET_IMAGE_ROLES)[number]

export type PacketFileKind =
  | { kind: 'image'; contentType: string }
  | { kind: 'text' }
  | { kind: 'url' }
  | { kind: 'skip' }

const SKIP_NAMES = new Set(['.ds_store', 'thumbs.db', 'desktop.ini'])

export function replicaPacketPrefix(
  orgId: string,
  projectId: string,
  packetId: string,
): string {
  return `${orgId}/${projectId}/replica/${packetId}/`
}

export function isReplicaPacketObjectKey(
  orgId: string,
  projectId: string,
  packetId: string,
  objectKey: string,
): boolean {
  const key = objectKey.trim()
  if (!key || key.includes('..') || key.includes('\\') || key.includes('//')) {
    return false
  }
  return key.startsWith(replicaPacketPrefix(orgId, projectId, packetId))
}

/** Reject traversal and empty segments. Returns a slash-separated relative path. */
export function normalizePacketRelativePath(raw: string): string | null {
  const norm = raw.replace(/\\/g, '/').replace(/^\/+/, '')
  if (!norm || norm.length > 512) return null
  const parts = norm.split('/')
  if (parts.some((part) => !part || part === '.' || part === '..')) return null
  return parts.join('/')
}

export function classifyPacketPath(relativePath: string): PacketFileKind {
  const norm = normalizePacketRelativePath(relativePath)
  if (!norm) return { kind: 'skip' }
  const parts = norm.split('/')
  const base = parts[parts.length - 1] ?? ''
  const lowerBase = base.toLowerCase()
  if (
    !base ||
    lowerBase.startsWith('.') ||
    SKIP_NAMES.has(lowerBase) ||
    parts.includes('__MACOSX')
  ) {
    return { kind: 'skip' }
  }
  if (lowerBase.endsWith('.txt')) return { kind: 'text' }
  if (lowerBase.endsWith('.url')) return { kind: 'url' }
  const contentType = imageContentType(lowerBase)
  if (!contentType) return { kind: 'skip' }
  return { kind: 'image', contentType }
}

/** Folder role is chosen on the server. Paths the seller pack uses for detail images start as detail. */
export function defaultPacketImageRole(relativePath: string): 'detail' | 'other' {
  const lower = relativePath.toLowerCase()
  if (lower.includes('/images/') || lower.includes('详情')) return 'detail'
  return 'other'
}

export function parseSellerText(raw: string): Record<string, string> {
  const fields: Record<string, string> = {}
  for (const line of raw.split(/\r?\n/)) {
    const match = line.trim().match(/^【([^】]+)】\s*[:：]\s*(.*)$/)
    if (!match) continue
    const label = match[1]?.replace(/\s+/g, '') ?? ''
    const value = match[2]?.trim() ?? ''
    if (!label) continue
    fields[label] = fields[label] ? `${fields[label]} ${value}` : value
  }
  return fields
}

export function parseShopUrl(raw: string): string | null {
  const match = raw.match(/^\s*URL=(.+)\s*$/im)
  return match?.[1]?.trim() || null
}

export type ReplicatePacketCounts = {
  main: number
  detail: number
  raw: number
  other: number
  text: number
}

export type ReplicateTemplateChoice = {
  outfit: string | null
  scene: string | null
  style: string | null
}

export type ReplicateCopyLine = { head: string; body: string }

export type ReplicateImageTextBox = {
  id: string
  fileId: string
  x: number
  y: number
  w: number
  h: number
  text: string
  imageKey?: string
  imageUrl?: string
}

export type ReplicatePacketImage = {
  objectKey: string
  url: string
  label: string
}

export type ReplicatePacketView = {
  id: string
  name: string
  note: string
  /** packet: uploaded archive. template: detail images copied from the library. */
  origin: 'packet' | 'template'
  detailTemplateId: string | null
  state: string
  counts: ReplicatePacketCounts
  profile: Record<string, string>
  spec: Record<string, string>
  imageObjectKeys: string[]
  images: ReplicatePacketImage[]
  paramImage: boolean
  copies: ReplicateCopyLine[]
  imageText: ReplicateImageTextBox[]
  imageBakeUndo: boolean
  detailUndo: boolean
  errorMessage: string | null
  productId: string | null
  template: ReplicateTemplateChoice | null
  coverUrl: string | null
  updatedAt: string
}

export type ReplicatePacketTreeImage = {
  id: string
  fileName: string
  relativePath: string
  previewUrl: string | null
  regenerate: boolean
  orderIndex: number
}

export type ReplicatePacketTree = {
  folders: Array<{
    path: string
    name: string
    role: 'detail' | 'other'
    images: ReplicatePacketTreeImage[]
  }>
}

export type ReplicateGalleryItem = {
  fileId: string
  slotId: string | null
  role: string
  regenerate: boolean
  relativePath: string
  fileName: string
  orderIndex: number
  status: string
  progress: number | null
  objectKey: string | null
  previewUrl: string | null
  resultUrl: string | null
  errorMessage: string | null
  versions: Array<{
    id: string
    status: string
    objectKey: string | null
    previewUrl: string | null
    current: boolean
  }>
}

export type ReplicateGallery = {
  packet: ReplicatePacketView
  items: ReplicateGalleryItem[]
}

export type ReplicateExportView = {
  id: string
  status: string
  downloadUrl: string | null
  diff: Record<string, unknown>
  progress: number | null
  errorMessage: string | null
  fileIds: string[]
  objectKey: string | null
  longImageUrl: string | null
}

export type ReplicatePresignFile = {
  relativePath: string
  contentType: string
  contentLength: number
}

export type ReplicatePresignRequest = {
  files: ReplicatePresignFile[]
}

export type ReplicatePresignUpload = {
  relativePath: string
  objectKey: string
  putUrl: string
  headers: Record<string, string>
  contentType: string
}

export type ReplicateCommitFile = {
  relativePath: string
  objectKey: string
}

export type ReplicateCommitText = {
  relativePath: string
  body: string
}

export type ReplicateCommitRequest = {
  files?: ReplicateCommitFile[]
  texts?: ReplicateCommitText[]
}

export type ReplicateGenerateRequest = {
  fileIds?: string[]
  folderPath?: string
  resolution?: '1K' | '2K' | '4K'
  mode?: 'swap' | 'annotate' | 'recognize'
  note?: string
}

function imageContentType(name: string): string | null {
  if (name.endsWith('.jpg') || name.endsWith('.jpeg')) return 'image/jpeg'
  if (name.endsWith('.png')) return 'image/png'
  if (name.endsWith('.webp')) return 'image/webp'
  return null
}
