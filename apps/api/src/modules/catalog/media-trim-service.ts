import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  parseVideoCapabilities,
  referenceVideoTrimBounds,
  resolveTrimRange,
  type TrimMediaRequest,
  type TrimMediaResult,
} from '@vertexidea/shared'
import type { ObjectStorePort } from '../../infra/object-store.js'
import { newId } from '../../infra/ids.js'
import { encodeTrimWithinLimit } from '../../infra/video-trim.js'
import { probeFfprobeDurationSec } from '../generation/videogen-duration.js'
import { AppError } from '../../http/errors.js'
import type { ChannelService } from '../channels/catalog/channel-service.js'
import type { AuthContext } from '../identity/auth-service.js'
import type { AssetService } from './asset-service.js'
import type { TemplateService } from './template-service.js'

const MAX_SOURCE_BYTES = 200 * 1024 * 1024

export class MediaTrimService {
  constructor(
    private readonly objects: ObjectStorePort,
    private readonly assets: AssetService,
    private readonly templates: TemplateService,
    private readonly channels: ChannelService,
  ) {}

  async trim(auth: AuthContext, body: TrimMediaRequest): Promise<TrimMediaResult> {
    const modelId = body.modelId?.trim()
    if (!modelId) throw AppError.validation('缺少模型')
    const assetId = body.assetId?.trim() || ''
    const templateId = body.templateId?.trim() || ''
    if ((assetId && templateId) || (!assetId && !templateId)) {
      throw AppError.validation('请指定要裁剪的素材或模板')
    }

    const models = await this.channels.listAvailableModels('video')
    const model = models.find((item) => item.id === modelId)
    if (!model) throw AppError.validation('模型不可用')
    const caps = parseVideoCapabilities(model.capabilities)
    const bounds = referenceVideoTrimBounds({
      modelKey: model.modelKey,
      maxReferenceVideoDurationSec: caps.maxReferenceVideoDurationSec,
    })
    if (!bounds) throw AppError.validation('该模型不支持参考视频裁剪')

    const source = assetId
      ? await this.assetSource(auth, assetId)
      : await this.templateSource(templateId)

    let dir = ''
    try {
      const got = await this.objects.getObject(source.key)
      if (got.body.byteLength <= 0) throw AppError.validation('参考视频是空的')
      if (got.body.byteLength > MAX_SOURCE_BYTES) {
        throw AppError.validation('参考视频过大，无法裁剪')
      }
      dir = await mkdtemp(join(tmpdir(), 'vi-trim-'))
      const inputPath = join(dir, 'in.mp4')
      const outputPath = join(dir, 'out.mp4')
      await writeFile(inputPath, got.body)
      const sourceSec = await probeFfprobeDurationSec(inputPath)
      if (sourceSec == null) throw AppError.validation('无法读取参考视频时长')
      const range = resolveTrimRange({
        durationSec: sourceSec,
        startSec: body.startSec,
        endSec: body.endSec,
        minSec: bounds.minSec,
        maxSec: bounds.maxSec,
      })
      if (!range.ok) throw AppError.validation(range.message)

      let probed: number
      try {
        probed = await encodeTrimWithinLimit({
          inputPath,
          outputPath,
          startSec: range.startSec,
          durationSec: range.endSec - range.startSec,
          minSec: bounds.minSec,
          maxSec: bounds.maxSec,
        })
      } catch (err) {
        const message = err instanceof Error ? err.message : '视频裁剪失败'
        throw AppError.validation(message || '视频裁剪失败')
      }

      const out = await readFile(outputPath)
      if (out.byteLength <= 0) throw AppError.validation('视频裁剪失败')
      const key = `${auth.orgId}/${auth.projectId}/assets/${newId('ast')}.mp4`
      try {
        await this.objects.put({
          key,
          body: out,
          contentType: 'video/mp4',
        })
      } catch {
        throw AppError.validation('对象存储不可用，暂时无法裁剪')
      }

      try {
        const asset = await this.assets.create(auth, {
          name: source.name,
          kind: 'video',
          mimeType: 'video/mp4',
          sizeBytes: out.byteLength,
          objectKey: key,
          durationMs: Math.round(probed * 1000),
          tags: ['trim'],
        })
        return { asset }
      } catch (err) {
        await this.objects.delete?.(key)?.catch(() => undefined)
        throw err
      }
    } catch (err) {
      if (err instanceof AppError) throw err
      throw AppError.validation('对象存储不可用，暂时无法裁剪')
    } finally {
      if (dir) await rm(dir, { recursive: true, force: true }).catch(() => {})
    }
  }

  private async assetSource(
    auth: AuthContext,
    assetId: string,
  ): Promise<{ key: string; name: string }> {
    const asset = await this.assets.get(auth, assetId)
    if (asset.kind !== 'video') throw AppError.validation('只能裁剪视频')
    const key = asset.objectKey?.trim() || ''
    const prefix = `${auth.orgId}/${auth.projectId}/`
    if (!key.startsWith(prefix) || key.includes('..')) {
      throw AppError.validation('参考视频没有可裁剪的存储对象')
    }
    const base = asset.name.trim() || '参考视频'
    return { key, name: trimName(base) }
  }

  private async templateSource(
    templateId: string,
  ): Promise<{ key: string; name: string }> {
    const key = await this.templates.systemVideoObjectKey(templateId)
    return { key, name: '裁剪参考视频' }
  }
}

function trimName(name: string): string {
  const next = name.startsWith('裁剪 ') ? name : `裁剪 ${name}`
  return next.slice(0, 80)
}
