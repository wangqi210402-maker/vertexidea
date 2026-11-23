import { describe, expect, it } from 'vitest'
import type { Queue } from 'bullmq'
import type { Redis } from 'ioredis'
import type { Db } from '../../infra/pg.js'
import { AppError } from '../../http/errors.js'
import type { ReadCache } from '../../infra/read-cache.js'
import type { WalletService } from '../billing/wallet-service.js'
import { JobService, type JobPricingPort } from './job-service.js'

function service(pricing?: JobPricingPort) {
  return new JobService(
    {} as Db,
    {} as Redis,
    {} as Queue,
    {} as WalletService,
    {} as ReadCache,
    60,
    undefined,
    pricing,
  )
}

describe('resolveCostPoints', () => {
  it('keeps vertex product jobs on product prices', async () => {
    let channelQuotes = 0
    const jobs = service({
      quoteChannel: async () => {
        channelQuotes += 1
        return 999
      },
      quoteProduct: async (_code, resolution) => {
        expect(resolution).toBe('4K')
        return 12
      },
    })
    const points = await jobs.resolveCostPoints({
      module: 'effectgen',
      feature: 'effect',
      input: { count: 1, modelId: 'mdl_image', resolution: '4K' },
    })
    expect(points).toBe(12)
    expect(channelQuotes).toBe(0)
  })

  it('bills every product job at the resolution that job submitted', async () => {
    const cases = [
      {
        module: 'effectgen' as const,
        feature: 'white-bg',
        code: 'vertex.white-bg',
        resolution: '4K',
        input: {
          feature: 'white-bg',
          resolution: '4K',
          angles: ['front'],
          rounds: 1,
        },
        unit: 70,
        total: 70,
      },
      {
        module: 'effectgen' as const,
        feature: 'model-white',
        code: 'vertex.model-white',
        resolution: '1K',
        input: { feature: 'model-white', resolution: '1K', rounds: 1 },
        unit: 15,
        total: 30,
      },
      {
        module: 'effectgen' as const,
        feature: 'buyer-show',
        code: 'vertex.buyer-show',
        resolution: '4K',
        input: { feature: 'buyer-show', resolution: '4K', count: 3 },
        unit: 9,
        total: 27,
      },
      {
        module: 'imagegen' as const,
        feature: 'one-to-one-replace',
        code: 'vertex.replace',
        resolution: '1K',
        input: { resolution: '1K', count: 1 },
        unit: 11,
        total: 11,
      },
      {
        module: 'replicate' as const,
        feature: 'generate',
        code: 'vertex.replicate',
        resolution: '4K',
        input: { resolution: '4K', count: 1 },
        unit: 8,
        total: 8,
      },
    ]
    for (const row of cases) {
      const jobs = service({
        quoteChannel: async () => 999,
        quoteProduct: async (code, resolution) => {
          expect(code).toBe(row.code)
          expect(resolution).toBe(row.resolution)
          return row.unit
        },
      })
      await expect(
        jobs.resolveCostPoints({
          module: row.module,
          feature: row.feature,
          input: row.input,
        }),
      ).resolves.toBe(row.total)
    }
  })

  it('bills 商品复刻 at 2K when the submit omits resolution', async () => {
    const jobs = service({
      quoteChannel: async () => 999,
      quoteProduct: async (code, resolution) => {
        expect(code).toBe('vertex.replicate')
        expect(resolution).toBe('2K')
        return 40
      },
    })
    await expect(
      jobs.resolveCostPoints({
        module: 'replicate',
        feature: 'generate',
        input: { packName: '春季' },
      }),
    ).resolves.toBe(40)
  })

  it('bills each virtual-model still at the selected resolution', async () => {
    const jobs = service({
      quoteChannel: async () => 999,
      quoteProduct: async (code, resolution) => {
        expect(code).toBe('vertex.model-studio')
        expect(resolution).toBe('2K')
        return 40
      },
    })
    await expect(
      jobs.resolveCostPoints({
        module: 'effectgen',
        feature: 'model-studio',
        input: { feature: 'model-studio', count: 2, resolution: '2K' },
      }),
    ).resolves.toBe(80)
  })

  it('uses the flat fallback only when the job names no model', async () => {
    const jobs = service({
      quoteChannel: async () => {
        throw new Error('should not quote')
      },
    })
    await expect(
      jobs.resolveCostPoints({
        module: 'imagegen',
        feature: 'creative',
        input: { prompt: '鞋' },
      }),
    ).resolves.toBe(30)
    await expect(
      jobs.resolveCostPoints({
        module: 'videogen',
        feature: 'generate',
        input: {},
      }),
    ).resolves.toBe(80)
  })

  it('charges the channel quote when a model is named', async () => {
    const jobs = service({
      quoteChannel: async (input) => {
        expect(input.modelId).toBe('mdl_image')
        expect(input.resolution).toBe('2K')
        expect(input.count).toBe(1)
        return 3
      },
    })
    await expect(
      jobs.resolveCostPoints({
        module: 'imagegen',
        feature: 'creative',
        input: { modelId: 'mdl_image', resolution: '2K', count: 1 },
      }),
    ).resolves.toBe(3)
  })

  it('does not fall back when the named model has no tier price', async () => {
    const jobs = service({
      quoteChannel: async () => {
        throw AppError.validation('该分辨率尚未定价')
      },
    })
    await expect(
      jobs.resolveCostPoints({
        module: 'imagegen',
        feature: 'creative',
        input: { modelId: 'mdl_image', resolution: '4K' },
      }),
    ).rejects.toMatchObject({ message: '该分辨率尚未定价' })
  })

  it('passes measured video seconds into the channel quote', async () => {
    const jobs = service({
      quoteChannel: async (input) => {
        expect(input.durationSec).toBe(8)
        expect(input.resolution).toBe('720p')
        return 48
      },
    })
    await expect(
      jobs.resolveCostPoints({
        module: 'videogen',
        feature: 'generate',
        input: {
          modelId: 'mdl_video',
          resolution: '720p',
          referenceDurationMs: 7500,
        },
      }),
    ).resolves.toBe(48)
  })
})
