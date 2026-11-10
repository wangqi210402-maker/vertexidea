import type { Asset, AssetKind, Template } from '@vertexidea/shared'
import { createAsset, createTemplate } from '../../api/resources'
import { uploadFileWithProgress } from '../../api/upload'
import {
  VIDEO_POSTER_ERROR,
  captureVideoPoster,
} from '../../lib/video-poster'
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

async function uploadAsAsset(
  token: string,
  file: File,
  kind: Extract<AssetKind, 'video' | 'image'>,
  label: string,
  onProgress?: (message: string) => void,
): Promise<Asset> {
  const uploaded = await uploadFileWithProgress(token, file, kind, {
    onProgress: (p) => {
      onProgress?.(`${label} · ${p.percent}%`)
    },
  })
  return createAsset(
    token,
    {
      name: file.name,
      kind,
      mimeType: uploaded.contentType,
      sizeBytes: uploaded.sizeBytes,
      objectKey: uploaded.key,
      tags: ['template', kind],
    },
    crypto.randomUUID(),
  )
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

  onProgress?.('上传预览视频…')
  const videoAsset = await uploadAsAsset(
    input.token,
    input.videoFile,
    'video',
    '上传预览视频',
    onProgress,
  )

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

  onProgress?.('上传封面…')
  const coverAsset = await uploadAsAsset(
    input.token,
    coverFile,
    'image',
    '上传封面',
    onProgress,
  )
  if (!coverAsset.url?.trim()) {
    throw new Error(VIDEO_POSTER_ERROR)
  }

  onProgress?.('创建模板…')
  return createTemplate(
    input.token,
    {
      title,
      kind: 'video',
      moduleId: 'videogen',
      featureId: 'showcase',
      tags: [category],
      previewVideoUrl: videoAsset.url,
      thumbUrl: coverAsset.url,
    },
    crypto.randomUUID(),
  )
}
