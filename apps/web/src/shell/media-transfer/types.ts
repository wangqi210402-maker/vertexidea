import type {
  ExportClientItem,
  ExportDownloadProgress,
} from '../../modules/products/transfer/export-download'

/** Count-based progress only — UI shows done/total integers. */
export type MediaDownloadItem = ExportClientItem

export type MediaDownloadProgress = ExportDownloadProgress

export type MediaDownloadInput = {
  token: string
  items: MediaDownloadItem[]
  zipFilename?: string
  forceZip?: boolean
  label?: string
}

export type MediaDownloadContextValue = {
  busy: boolean
  /** Primary API — count-based floating progress. */
  download: (input: MediaDownloadInput) => Promise<void>
  /** Alias used by product library. */
  runZipDownload: (input: MediaDownloadInput) => Promise<void>
}
