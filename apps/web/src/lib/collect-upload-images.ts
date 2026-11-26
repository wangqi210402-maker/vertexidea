const IMAGE_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp'])

const IMAGE_MIME = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
])

type FsEntry = {
  name?: string
  isFile: boolean
  isDirectory: boolean
  file?: (
    success: (file: File) => void,
    error?: (err: DOMException) => void,
  ) => void
  createReader?: () => {
    readEntries: (
      success: (entries: FsEntry[]) => void,
      error?: (err: DOMException) => void,
    ) => void
  }
}

function extensionOf(name: string): string {
  const base = name.split(/[/\\]/).pop() ?? name
  const dot = base.lastIndexOf('.')
  if (dot < 0) return ''
  return base.slice(dot + 1).toLowerCase()
}

/** JPEG / PNG / WebP by MIME or extension. Directory picks often have empty type. */
export function isUploadImage(file: File): boolean {
  if (IMAGE_MIME.has(file.type.toLowerCase())) return true
  return IMAGE_EXTENSIONS.has(extensionOf(file.name))
}

export function filterUploadImages(files: Iterable<File>): File[] {
  return Array.from(files).filter(isUploadImage)
}

export function filesFromList(list: FileList | null | undefined): File[] {
  if (!list?.length) return []
  return filterUploadImages(list)
}

const relativePaths = new WeakMap<File, string>()

export function uploadRelativePath(file: File): string {
  const webkit = (file as File & { webkitRelativePath?: string })
    .webkitRelativePath
  if (webkit) return webkit
  return relativePaths.get(file) || file.name
}

function stampRelativePath(file: File, relativePath: string): File {
  relativePaths.set(file, relativePath)
  return file
}

export type ProductFolderGroup<T> = {
  sku: string
  items: T[]
}

/**
 * `Root/Product/nested/a.jpg` → product folder `Product`.
 * A file sitting in the selected root is not a product folder.
 */
export function productFolderSku(relativePath: string): string | null {
  const parts = relativePath.split(/[/\\]/).filter(Boolean)
  if (parts.length < 3) return null
  const sku = parts[1]?.trim() ?? ''
  return sku || null
}

/** Product subfolders in first-seen order. Null when every image sits in the root. */
export function groupByProductFolder<T>(
  items: T[],
  relativePathOf: (item: T) => string,
): ProductFolderGroup<T>[] | null {
  const groups = new Map<string, T[]>()
  for (const item of items) {
    const sku = productFolderSku(relativePathOf(item))
    if (!sku) continue
    const list = groups.get(sku)
    if (list) list.push(item)
    else groups.set(sku, [item])
  }
  if (groups.size === 0) return null
  return [...groups.entries()].map(([sku, groupItems]) => ({
    sku,
    items: groupItems,
  }))
}

/**
 * `Name/a.jpg` → folder `Name` (drag several folders, or pick one template folder).
 * Flat files with no path segment return null.
 */
export function topFolderName(relativePath: string): string | null {
  const parts = relativePath.split(/[/\\]/).filter(Boolean)
  if (parts.length < 2) return null
  const name = parts[0]?.trim() ?? ''
  return name || null
}

/** Top-level folders in first-seen order. Null when every image is flat. */
export function groupByTopFolder<T>(
  items: T[],
  relativePathOf: (item: T) => string,
): ProductFolderGroup<T>[] | null {
  const groups = new Map<string, T[]>()
  for (const item of items) {
    const name = topFolderName(relativePathOf(item))
    if (!name) continue
    const list = groups.get(name)
    if (list) list.push(item)
    else groups.set(name, [item])
  }
  if (groups.size === 0) return null
  return [...groups.entries()].map(([sku, groupItems]) => ({
    sku,
    items: groupItems,
  }))
}

/**
 * Detail-template batch: prefer `Root/Name/*.jpg` (picked parent), else `Name/*.jpg`
 * (dragged folders / single folder / zip).
 */
export function groupDetailTemplateFolders<T>(
  items: T[],
  relativePathOf: (item: T) => string,
): ProductFolderGroup<T>[] | null {
  return (
    groupByProductFolder(items, relativePathOf) ??
    groupByTopFolder(items, relativePathOf)
  )
}

function entryOf(item: DataTransferItem): FsEntry | null {
  const withEntry = item as DataTransferItem & {
    webkitGetAsEntry?: () => FsEntry | null
  }
  return withEntry.webkitGetAsEntry?.() ?? null
}

function readFile(entry: FsEntry): Promise<File | null> {
  return new Promise((resolve) => {
    if (!entry.file) {
      resolve(null)
      return
    }
    entry.file(
      (file) => resolve(file),
      () => resolve(null),
    )
  })
}

function readEntries(entry: FsEntry): Promise<FsEntry[]> {
  const reader = entry.createReader?.()
  if (!reader) return Promise.resolve([])
  return new Promise((resolve) => {
    const all: FsEntry[] = []
    const next = () => {
      reader.readEntries(
        (batch) => {
          if (batch.length === 0) {
            resolve(all)
            return
          }
          all.push(...batch)
          next()
        },
        () => resolve(all),
      )
    }
    next()
  })
}

async function walkEntry(
  entry: FsEntry,
  prefix: string,
  out: File[],
): Promise<void> {
  if (entry.isFile) {
    const file = await readFile(entry)
    if (!file || !isUploadImage(file)) return
    const rel = prefix ? `${prefix}/${entry.name ?? file.name}` : file.name
    out.push(stampRelativePath(file, rel))
    return
  }
  if (!entry.isDirectory) return
  const children = await readEntries(entry)
  const nextPrefix = prefix
    ? `${prefix}/${entry.name ?? ''}`
    : (entry.name ?? '')
  for (const child of children) {
    await walkEntry(child, nextPrefix, out)
  }
}

/** Drag-drop directory / file list → image files with relative paths stamped. */
export async function filesFromDataTransfer(
  dt: DataTransfer | null,
): Promise<File[]> {
  if (!dt) return []
  const items = Array.from(dt.items ?? [])
  const entries = items.map(entryOf).filter((e): e is FsEntry => Boolean(e))
  if (entries.length > 0) {
    const out: File[] = []
    for (const entry of entries) {
      await walkEntry(entry, '', out)
    }
    return out
  }
  return filesFromList(dt.files)
}

function mimeForImageName(name: string): string {
  const ext = extensionOf(name)
  if (ext === 'png') return 'image/png'
  if (ext === 'webp') return 'image/webp'
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg'
  return 'application/octet-stream'
}

/**
 * Expand a ZIP of template folders into image Files with relative paths stamped
 * (same shape as directory drag / webkitdirectory).
 */
export async function filesFromZipArchive(file: File): Promise<File[]> {
  const { default: JSZip } = await import('jszip')
  const zip = await JSZip.loadAsync(await file.arrayBuffer())
  const out: File[] = []
  const entries = Object.values(zip.files).sort((a, b) =>
    a.name.localeCompare(b.name, 'zh-CN'),
  )
  for (const entry of entries) {
    if (entry.dir) continue
    const rel = entry.name.replace(/\\/g, '/')
    if (!rel || rel.endsWith('/')) continue
    if (rel.includes('__MACOSX/') || /(^|\/)\.DS_Store$/i.test(rel)) continue
    const base = rel.split('/').pop() ?? ''
    if (!base || !IMAGE_EXTENSIONS.has(extensionOf(base))) continue
    const blob = await entry.async('blob')
    const image = new File([blob], base, {
      type: mimeForImageName(base),
      lastModified: file.lastModified,
    })
    out.push(stampRelativePath(image, rel))
  }
  return out
}

export function isZipArchiveFile(file: File): boolean {
  if (/\.zip$/i.test(file.name)) return true
  const type = file.type.toLowerCase()
  return (
    type === 'application/zip' ||
    type === 'application/x-zip-compressed' ||
    type === 'multipart/x-zip'
  )
}
