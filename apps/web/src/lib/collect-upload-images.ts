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
