import type { AssetKind } from '@vertexidea/shared'
import { type UploadProgress } from '../../../api/upload'
import { uploadImageWithPreview } from '../../../lib/upload-with-preview'

export type TransferUploadJob = {
  id: string
  label: string
  total: number
  completed: number
  running: boolean
  failures: string[]
}

export type TransferUploadItemResult = {
  file: File
  objectKey: string
  thumbObjectKey: string | null
  index: number
}

export type RunUploadJobInput = {
  token: string
  label: string
  files: File[]
  /** Default image. Video templates pass `video`. */
  kind?: AssetKind
  /** Per-file kind override (e.g. video then cover image). */
  fileKinds?: AssetKind[]
  withPreview?: boolean
  imageSetId?: string
  /** Single-file scene id; ignored when `sceneIds` is set. */
  sceneId?: string
  /** Per-file scene ids for multi-scene image-set uploads. */
  sceneIds?: string[]
  libraryModelId?: string
  librarySlotId?: string
  librarySlotIds?: string[]
  libraryGarmentId?: string
  libraryMediaId?: string
  libraryMediaIds?: string[]
  librarySceneId?: string
  onUploaded?: (result: TransferUploadItemResult) => void | Promise<void>
}

export type RunUploadJobResult = {
  keys: (string | null)[]
  failures: string[]
}

let jobs: TransferUploadJob[] = []
const listeners = new Set<() => void>()

function emit(next: TransferUploadJob[]) {
  jobs = next
  for (const listener of listeners) listener()
}

export function subscribeTransferUploadJobs(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function getTransferUploadJobs(): TransferUploadJob[] {
  return jobs
}

export function dismissTransferUploadJob(id: string) {
  emit(jobs.filter((job) => job.id !== id || job.running))
}

function patchJob(
  id: string,
  patch: (job: TransferUploadJob) => TransferUploadJob,
) {
  emit(jobs.map((job) => (job.id === id ? patch(job) : job)))
}

export function friendlyTransferUploadError(raw: unknown): string {
  const msg =
    typeof raw === 'string'
      ? raw
      : raw instanceof Error
        ? raw.message
        : '上传失败，请稍后重试'
  if (msg.includes('\n') || msg.length > 120) return '上传失败，请稍后重试'
  return msg
}

function setFileProgress(id: string, fileIndex: number, ratio: number) {
  const clamped = Math.min(1, Math.max(0, ratio))
  patchJob(id, (job) => ({
    ...job,
    completed: Math.min(job.total, fileIndex + clamped),
  }))
}

async function runJob(
  id: string,
  input: RunUploadJobInput,
): Promise<RunUploadJobResult> {
  const { files, token, onUploaded } = input
  const kind: AssetKind = input.kind ?? 'image'
  const keys: (string | null)[] = Array.from({ length: files.length }, () => null)
  const failures: string[] = []

  for (let i = 0; i < files.length; i++) {
    const file = files[i]!
    const fileKind = input.fileKinds?.[i] ?? kind
    const fileWithPreview =
      input.withPreview ?? (fileKind === 'image' || fileKind === 'other')
    const sceneId =
      input.sceneIds?.[i] ??
      (files.length === 1 ? input.sceneId : undefined)
    const librarySlotId =
      input.librarySlotIds?.[i] ??
      (files.length === 1 ? input.librarySlotId : undefined)
    const libraryMediaId =
      input.libraryMediaIds?.[i] ??
      (files.length === 1 ? input.libraryMediaId : undefined)
    try {
      setFileProgress(id, i, 0)
      const { objectKey, thumbObjectKey } = await uploadImageWithPreview(
        token,
        file,
        fileKind,
        {
          withPreview: fileWithPreview,
          imageSetId: input.imageSetId,
          sceneId,
          libraryModelId: input.libraryModelId,
          librarySlotId,
          libraryGarmentId: input.libraryGarmentId,
          libraryMediaId,
          librarySceneId: input.librarySceneId,
          onProgress: (p: UploadProgress) => {
            setFileProgress(id, i, p.percent / 100)
          },
        },
      )
      if (onUploaded) {
        await onUploaded({
          file,
          objectKey,
          thumbObjectKey,
          index: i,
        })
      }
      keys[i] = objectKey
      setFileProgress(id, i, 1)
    } catch (err) {
      const message = friendlyTransferUploadError(err)
      const line = `${file.name || `文件 ${i + 1}`}：${message}`
      failures.push(line)
      patchJob(id, (job) => ({
        ...job,
        completed: Math.min(job.total, i + 1),
        failures: [...job.failures, line],
      }))
    }
  }

  patchJob(id, (job) => ({
    ...job,
    completed: job.total,
    running: false,
  }))

  return { keys, failures }
}

export function runUploadJob(
  input: RunUploadJobInput,
): Promise<RunUploadJobResult> {
  if (input.files.length === 0) {
    return Promise.resolve({ keys: [], failures: [] })
  }
  const id = crypto.randomUUID()
  emit([
    ...jobs,
    {
      id,
      label: input.label,
      total: input.files.length,
      completed: 0,
      running: true,
      failures: [],
    },
  ])
  return runJob(id, input)
}
