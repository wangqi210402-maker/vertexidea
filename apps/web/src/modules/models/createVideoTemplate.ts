import {
  displayCompactThumbUrl,
  type Asset,
  type AssetKind,
  type Template,
} from '@vertexidea/shared'
import { createAsset, createTemplate } from '../../api/resources'
import {
  VIDEO_POSTER_ERROR,
  captureVideoPoster,
  measureVideoDurationSec,
} from '../../lib/video-poster'
import { runUploadJob } from '../products/transfer/transfer-upload-queue'
import { VIDEO_CATEGORY_OPTIONS } from './videoCategories'

export type CreateVideoTemplateInput = {
  token: string
  title: string
  /** Must be a known VIDEO_CATEGORY_OPTIONS id. */
  category: string
  videoFile: File
  /** User-provided cover; when absent, first-frame poster is generated. */
  coverFile?: File | null
  onProgress?: (message: string) => void
}

function assertCategory(category: string): string {
  const hit = VIDEO_CATEGORY_OPTIONS.find((c) => c.id === category)
  if (!hit) throw new Error('请选择分类')
  return hit.id
}

/**
 * Create a user video template: upload preview video, resolve cover
 * (user file or auto first-frame), upload cover, POST /templates.
 * Always produces a non-empty thumbUrl on success.
 * Upload progress is count-based via the shell media-transfer float.
 */
export async function createVideoTemplate(
  input: CreateVideoTemplateInput,
): Promise<Template> {
  const title = input.title.trim()
  if (!title) throw new Error('请填写标题')
  if (!input.token) throw new Error('未登录')
  if (!input.videoFile) throw new Error('请上传预览视频')
  const category = assertCategory(input.category)

  const onProgress = input.onProgress

  onProgress?.('读取片长…')
  const durationSec = await measureVideoDurationSec(input.videoFile)

  let coverFile = input.coverFile ?? null
  if (!coverFile) {
    onProgress?.('生成封面…')
    try {
      coverFile = await captureVideoPoster(input.videoFile)
    } catch (err) {
      const message =
        err instanceof Error && err.message.trim()
          ? err.message
          : VIDEO_POSTER_ERROR
      throw new Error(message)
    }
  }

  onProgress?.('上传中…')
  const files = [input.videoFile, coverFile]
  const fileKinds: AssetKind[] = ['video', 'image']
  const assets: (Asset | undefined)[] = Array.from({ length: files.length })

  const { failures } = await runUploadJob({
    token: input.token,
    label: title,
    files,
    fileKinds,
    withPreview: false,
    onUploaded: async (result) => {
      const kind = fileKinds[result.index]!
      const file = files[result.index]!
      onProgress?.(
        kind === 'video'
          ? `上传预览视频… ${result.index + 1}/${files.length}`
          : `上传封面… ${result.index + 1}/${files.length}`,
      )
      assets[result.index] = await createAsset(
        input.token,
        {
          name: file.name,
          kind,
          mimeType: file.type || 'application/octet-stream',
          sizeBytes: file.size,
          objectKey: result.objectKey,
          tags: ['template', kind],
          ...(kind === 'video' && durationSec != null
            ? { durationMs: durationSec * 1000 }
            : {}),
        },
        crypto.randomUUID(),
      )
    },
  })

  const videoAsset = assets[0]
  const coverAsset = assets[1]
  if (!videoAsset || !coverAsset) {
    throw new Error(failures[0] || '上传失败')
  }
  if (!coverAsset.url?.trim()) {
    throw new Error(VIDEO_POSTER_ERROR)
  }

  const tags = [category]
  if (durationSec != null && durationSec >= 1) {
    tags.push(`dur:${durationSec}`)
  }

  onProgress?.('创建模板…')
  return createTemplate(
    input.token,
    {
      title,
      kind: 'video',
      moduleId: 'videogen',
      featureId: 'showcase',
      tags,
      previewVideoUrl: videoAsset.url,
      thumbUrl:
        displayCompactThumbUrl({ thumbUrl: coverAsset.thumbUrl }),
    },
    crypto.randomUUID(),
  )
}
