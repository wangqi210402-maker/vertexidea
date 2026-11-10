import {
  defaultTitleForAngle,
  type CreateProductRequest,
  type ProductAssetAngle,
  type ProductDetail,
} from '@vertexidea/shared'
import { createProduct } from '../../../api/resources'
import { uploadImageWithPreview } from '../../../lib/upload-with-preview'

const ANGLE_CYCLE: ProductAssetAngle[] = [
  'hero',
  'side',
  'heel',
  'toe',
  'detail',
  'sole',
  'pair',
  'other',
]

export type FolderUploadProduct = {
  sku: string
  files: File[]
}

export type ProductUploadJob = {
  id: string
  brand: string
  total: number
  completed: number
  running: boolean
  failures: string[]
}

export function friendlyClientError(raw: unknown): string {
  const msg =
    typeof raw === 'string'
      ? raw
      : raw instanceof Error
        ? raw.message
        : '创建失败，请稍后重试'
  if (
    msg.includes('Unique constraint') ||
    (msg.includes('sku') && msg.includes('exist')) ||
    msg.length > 120
  ) {
    return msg.includes('exist') || msg.includes('已存在')
      ? '该货号已存在，请更换货号后重试'
      : '创建失败，请稍后重试'
  }
  return msg
}

let jobs: ProductUploadJob[] = []
const listeners = new Set<() => void>()

function emit(next: ProductUploadJob[]) {
  jobs = next
  for (const listener of listeners) listener()
}

export function subscribeProductUploadJobs(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function getProductUploadJobs(): ProductUploadJob[] {
  return jobs
}

export function dismissProductUploadJob(id: string) {
  emit(jobs.filter((job) => job.id !== id || job.running))
}

function patchJob(
  id: string,
  patch: (job: ProductUploadJob) => ProductUploadJob,
) {
  emit(jobs.map((job) => (job.id === id ? patch(job) : job)))
}

async function createOneProduct(
  token: string,
  brand: string,
  product: FolderUploadProduct,
  onFileProgress?: (filesCompletedInProduct: number) => void,
): Promise<ProductDetail> {
  const uploaded: NonNullable<CreateProductRequest['assets']> = []
  for (let i = 0; i < product.files.length; i++) {
    const file = product.files[i]!
    const angle = ANGLE_CYCLE[i % ANGLE_CYCLE.length]!
    const { objectKey, thumbObjectKey } = await uploadImageWithPreview(
      token,
      file,
      'image',
      {
        onProgress: (p) => {
          onFileProgress?.(i + p.percent / 100)
        },
      },
    )
    onFileProgress?.(i + 1)
    uploaded.push({
      objectKey,
      thumbObjectKey,
      label: defaultTitleForAngle(angle, i),
      angle,
      isPrimary: i === 0,
      sortOrder: i,
    })
  }

  return createProduct(
    token,
    {
      name: product.sku,
      sku: product.sku,
      category: brand,
      assets: uploaded,
      tags: [],
    },
    crypto.randomUUID(),
  )
}

async function runJob(
  id: string,
  token: string,
  brand: string,
  products: FolderUploadProduct[],
  onCreated?: (product: ProductDetail) => void,
) {
  let filesDone = 0
  for (const product of products) {
    const fileCount = product.files.length
    try {
      const created = await createOneProduct(
        token,
        brand,
        product,
        (inProduct) => {
          patchJob(id, (job) => ({
            ...job,
            completed: Math.min(job.total, filesDone + inProduct),
          }))
        },
      )
      filesDone += fileCount
      onCreated?.(created)
      patchJob(id, (job) => ({
        ...job,
        completed: Math.min(job.total, filesDone),
      }))
    } catch (err) {
      filesDone += fileCount
      const message = friendlyClientError(err)
      patchJob(id, (job) => ({
        ...job,
        completed: Math.min(job.total, filesDone),
        failures: [...job.failures, `${product.sku}：${message}`],
      }))
    }
  }
  patchJob(id, (job) => ({ ...job, running: false }))
}

/** Starts immediately and keeps running after the upload dialog closes. */
export function enqueueProductFolderUpload(input: {
  token: string
  brand: string
  products: FolderUploadProduct[]
  onCreated?: (product: ProductDetail) => void
}) {
  if (input.products.length === 0) return
  const totalFiles = input.products.reduce(
    (sum, product) => sum + product.files.length,
    0,
  )
  if (totalFiles === 0) return
  const id = crypto.randomUUID()
  emit([
    ...jobs,
    {
      id,
      brand: input.brand,
      total: totalFiles,
      completed: 0,
      running: true,
      failures: [],
    },
  ])
  void runJob(id, input.token, input.brand, input.products, input.onCreated)
}
