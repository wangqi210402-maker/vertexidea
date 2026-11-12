import type { AssetKind } from '@vertexidea/shared'
import {
  runUploadJob,
  type RunUploadJobInput,
  type RunUploadJobResult,
  type TransferUploadItemResult,
} from '../../modules/products/transfer/transfer-upload-queue'

export type MediaUploadInput = {
  token: string
  label: string
  files: File[]
  kind?: AssetKind
  fileKinds?: AssetKind[]
  withPreview?: boolean
  imageSetId?: string
  sceneId?: string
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

export type { TransferUploadItemResult, RunUploadJobResult }

/**
 * Kick a count-based upload job shown in the shell float stack.
 * Progress UI reads from transfer-upload-queue (done/total integers).
 */
export function useMediaUpload() {
  return {
    runUpload(input: MediaUploadInput): Promise<RunUploadJobResult> {
      const jobInput: RunUploadJobInput = {
        token: input.token,
        label: input.label,
        files: input.files,
        kind: input.kind,
        fileKinds: input.fileKinds,
        withPreview: input.withPreview,
        imageSetId: input.imageSetId,
        sceneId: input.sceneId,
        sceneIds: input.sceneIds,
        libraryModelId: input.libraryModelId,
        librarySlotId: input.librarySlotId,
        librarySlotIds: input.librarySlotIds,
        libraryGarmentId: input.libraryGarmentId,
        libraryMediaId: input.libraryMediaId,
        libraryMediaIds: input.libraryMediaIds,
        librarySceneId: input.librarySceneId,
        onUploaded: input.onUploaded,
      }
      return runUploadJob(jobInput)
    },
  }
}
