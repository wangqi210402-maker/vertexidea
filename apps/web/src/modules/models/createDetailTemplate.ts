import {
  DETAIL_TEMPLATE_IMAGE_CAP,
  type DetailTemplateDetail,
} from '@vertexidea/shared'
import { createDetailTemplateFromUploads } from '../../api/resources'
import { runUploadJob } from '../products/transfer/transfer-upload-queue'

export type CreateDetailTemplateInput = {
  token: string
  name: string
  categoryId?: string | null
  files: File[]
}

/**
 * Upload detail images to tenant object storage, then create a detail template
 * (server copies bytes under detail-templates/).
 */
export async function createDetailTemplateFromFiles(
  input: CreateDetailTemplateInput,
): Promise<DetailTemplateDetail> {
  const title = input.name.trim()
  if (!title) throw new Error('请填写模板名称')
  if (!input.token) throw new Error('未登录')
  if (!input.files.length) throw new Error('请至少上传一张详情图')
  if (input.files.length > DETAIL_TEMPLATE_IMAGE_CAP) {
    throw new Error(`详情图最多上传 ${DETAIL_TEMPLATE_IMAGE_CAP} 张`)
  }

  const uploaded: Array<{ objectKey: string; fileName: string } | undefined> =
    Array.from({ length: input.files.length })

  const { failures } = await runUploadJob({
    token: input.token,
    label: title,
    files: input.files,
    kind: 'image',
    withPreview: false,
    onUploaded: (result) => {
      const file = input.files[result.index]!
      uploaded[result.index] = {
        objectKey: result.objectKey,
        fileName: file.name,
      }
    },
  })

  const images = uploaded.filter(
    (item): item is { objectKey: string; fileName: string } => Boolean(item),
  )
  if (!images.length) {
    throw new Error(failures[0] || '上传失败')
  }
  if (failures.length > 0 && images.length < input.files.length) {
    throw new Error(failures[0] || '部分图片上传失败')
  }

  return createDetailTemplateFromUploads(
    input.token,
    {
      name: title,
      categoryId: input.categoryId ?? null,
      images,
    },
    crypto.randomUUID(),
  )
}
