import Fastify from 'fastify'
import cors from '@fastify/cors'
import multipart from '@fastify/multipart'
import { Queue } from 'bullmq'
import type { AppConfig } from './config/env.js'
import type { AppContext } from './app-context.js'
import { createPg, closePg } from './infra/pg.js'
import { createRedis, closeRedis } from './infra/redis.js'
import { IdempotencyStore } from './infra/idempotency.js'
import { RedisEntitySearch } from './infra/search-index.js'
import { ReadCache } from './infra/read-cache.js'
import { createObjectStoreReady } from './infra/object-store.js'
import { requestId } from './infra/ids.js'
import { AuthService } from './modules/identity/auth-service.js'
import { WalletService } from './modules/billing/wallet-service.js'
import { RechargeService } from './modules/billing/recharge-service.js'
import { payMaterialFromConfig } from './modules/billing/pay/gateways.js'
import { PaySettingsService } from './modules/billing/pay/pay-settings-service.js'
import {
  JobService,
  JOB_QUEUE_NAME,
  type JobQueuePayload,
} from './modules/jobs/job-service.js'
import {
  INFLIGHT_SCAN_MS,
  reconcileTick,
} from './modules/jobs/lifecycle/index.js'
import { rollupBatchAfterUnit } from './modules/jobs/batch-rollup.js'
import { ProductService } from './modules/catalog/product-service.js'
import { AssetService } from './modules/catalog/asset-service.js'
import {
  UploadService,
  UPLOAD_MAX_BYTES,
} from './modules/catalog/upload-service.js'
import { ReplicateService } from './modules/replicate/replicate-service.js'
import {
  normalizeCatalogPublicBase,
  resolveCatalogPublicBase,
} from './modules/catalog/catalog-media-url.js'
import { ProductSetCatalogService } from './modules/catalog/product-set-catalog-service.js'
import { ImageSetService } from './modules/catalog/image-set-service.js'
import { seedBuiltinLibraryModels } from './modules/library/builtin-models.js'
import { LibraryService } from './modules/library/library-service.js'
import { TemplateService } from './modules/catalog/template-service.js'
import { NotificationService } from './modules/notify/notification-service.js'
import { WorkbenchService } from './modules/workbench/workbench-service.js'
import { SseHub } from './modules/realtime/sse-hub.js'
import {
  buildChannelAdapters,
  createProviderRegistry,
} from './modules/providers/registry.js'
import {
  ChannelService,
  PricingService,
  ProxyService,
  seedChannels,
} from './modules/channels/index.js'
import { closeSharedProxyAgents } from './modules/channels/egress/proxy-fetch.js'
import { ProductPricingService } from './modules/products/index.js'
import { selectMailDeliver } from './modules/mail/mail-deliver.js'
import { EmailCodeService } from './modules/mail/email-code-service.js'
import { MailSettingsService } from './modules/mail/mail-settings-service.js'
import { createSmsGateways } from './modules/sms/create-sender.js'
import { createSmsSettingsService } from './modules/sms/sms-settings-store.js'
import { OtpStore } from './modules/sms/otp-store.js'
import { SmsCodeService } from './modules/sms/sms-code-service.js'
import { seedDemoTenant } from './modules/tenancy/seed.js'
import { registerRoutes } from './http/routes.js'
import { startEventLoopMonitor } from './modules/system/process-sample.js'
import { recordRequest } from './modules/system/request-window.js'
import { startStatusHistory } from './modules/system/status-history.js'
import { AppError } from './http/errors.js'
import { sendAppError } from './http/envelope.js'

export type BuiltApp = {
  app: ReturnType<typeof Fastify>
  ctx: AppContext
  close: () => Promise<void>
}

export async function buildApp(config: AppConfig): Promise<BuiltApp> {
  const pg = createPg(config.DATABASE_URL, { applicationName: 'vertexidea-api' })
  const redis = createRedis(config.REDIS_URL)
  const objects = await createObjectStoreReady(config)

  const idempotency = new IdempotencyStore(redis)
  const search = new RedisEntitySearch(redis)
  const auth = new AuthService(pg.db, redis, config.SESSION_SECRET)
  const wallet = new WalletService(pg.db, redis)
  const paySettings = new PaySettingsService(
    pg.db,
    config.SESSION_SECRET,
    payMaterialFromConfig(config),
  )
  const recharge = new RechargeService(pg.db, redis, () => paySettings.gateways())
  const pricing = new PricingService(pg.db)
  const productPricing = new ProductPricingService(pg.db)
  const mail = new MailSettingsService(
    pg.db,
    config.SESSION_SECRET,
    selectMailDeliver(config),
  )
  const smsSettings = createSmsSettingsService(pg.db, redis)
  const smsCodes = new SmsCodeService(
    new OtpStore(redis, config.SESSION_SECRET),
    () => smsSettings.getMode(),
    createSmsGateways(config),
  )
  const emailCodes = new EmailCodeService(
    redis,
    config.SESSION_SECRET,
    (to, code) => mail.sendVerification(to, code),
  )

  const proxies = new ProxyService(pg.db)
  const channelHolder: { svc: ChannelService | null } = { svc: null }
  const adapters = buildChannelAdapters(
    (id) => async () => channelHolder.svc?.resolveRuntime(id) ?? null,
    {
      objects,
      resolveModel: async (opts) => {
        const svc = channelHolder.svc
        if (!svc) throw new Error('ChannelService not ready')
        return svc.resolveExecuteModel(opts)
      },
    },
  )
  const channels = new ChannelService(
    pg.db,
    config.SESSION_SECRET,
    adapters,
    proxies,
  )
  channelHolder.svc = channels

  const jobQueue = new Queue<JobQueuePayload>(JOB_QUEUE_NAME, {
    connection: { url: config.REDIS_URL, maxRetriesPerRequest: null },
  })
  const hot = new ReadCache(redis)
  const jobs = new JobService(
    pg.db,
    redis,
    jobQueue,
    wallet,
    hot,
    config.SIGNED_URL_TTL_SEC,
    async (objectKey, fallback) => {
      if (objectKey) {
        try {
          return await objects.getSignedUrl(
            objectKey,
            config.SIGNED_URL_TTL_SEC,
          )
        } catch {
          return fallback ?? undefined
        }
      }
      return fallback ?? undefined
    },
    {
      quoteChannel: (input) => pricing.quoteChannel(input),
      quoteProduct: (code, resolution) => productPricing.quote(code, resolution),
    },
    channels,
  )
  const products = new ProductService(
    pg.db,
    search,
    objects,
    config.SIGNED_URL_TTL_SEC,
    hot,
  )
  const assets = new AssetService(
    pg.db,
    search,
    objects,
    config.SIGNED_URL_TTL_SEC,
    hot,
  )
  const uploads = new UploadService(objects)
  const replicate = new ReplicateService({
    db: pg.db,
    objects,
    uploads,
    jobs,
    products,
    signedUrlTtlSec: config.SIGNED_URL_TTL_SEC,
  })
  const productSets = new ProductSetCatalogService(
    objects,
    resolveCatalogPublicBase({
      templateMediaPublicBase: config.TEMPLATE_MEDIA_PUBLIC_BASE,
      catalogMediaPublic: config.CATALOG_MEDIA_PUBLIC,
    }),
  )
  const imageSets = new ImageSetService(
    pg.db,
    objects,
    config.SIGNED_URL_TTL_SEC,
    hot,
  )
  const library = new LibraryService(
    pg.db,
    objects,
    config.SIGNED_URL_TTL_SEC,
    hot,
  )
  const templates = new TemplateService(
    pg.db,
    search,
    hot,
    objects,
    normalizeCatalogPublicBase(config.TEMPLATE_MEDIA_PUBLIC_BASE),
  )
  const notifications = new NotificationService(pg.db, hot)
  const workbench = new WorkbenchService(
    pg.db,
    auth,
    jobs,
    hot,
    config.SIGNED_URL_TTL_SEC,
  )
  const sse = new SseHub(redis, () => createRedis(config.REDIS_URL))
  const providers = createProviderRegistry({ objects, channels, adapters })

  const ctx: AppContext = {
    config,
    pg,
    db: pg.db,
    redis,
    objects,
    idempotency,
    search,
    auth,
    wallet,
    recharge,
    paySettings,
    jobs,
    products,
    assets,
    uploads,
    productSets,
    imageSets,
    library,
    templates,
    notifications,
    workbench,
    sse,
    providers,
    channels,
    proxies,
    pricing,
    productPricing,
    mail,
    smsSettings,
    smsCodes,
    emailCodes,
    jobQueue,
    replicate,
  }

  if (config.SEED_ON_BOOT) {
    await seedDemoTenant(pg.db, redis)
    await seedChannels(pg.db)
  }
  // Product prices seed must not block API boot / login if migration lagging.
  try {
    await productPricing.seedDefaults()
  } catch (err) {
    console.warn(
      '[boot] product_prices seed skipped:',
      err instanceof Error ? err.message : err,
    )
  }
  try {
    const builtin = await seedBuiltinLibraryModels({
      db: pg.db,
      objects,
      hot,
    })
    if (builtin.created > 0) {
      console.info(`[library] builtin models created: ${builtin.created}`)
    }
  } catch (err) {
    console.warn(
      '[boot] builtin library models skipped:',
      err instanceof Error ? err.message : err,
    )
  }

  await sse.start()

  const app = Fastify({
    logger: {
      level: config.LOG_LEVEL,
      redact: ['req.headers.authorization', 'req.headers.Authorization'],
    },
    genReqId: () => requestId(),
    requestIdHeader: 'x-request-id',
    bodyLimit: UPLOAD_MAX_BYTES,
  })

  await app.register(cors, { origin: true })
  await app.register(multipart, {
    limits: { fileSize: UPLOAD_MAX_BYTES },
  })

  // Browser upload proxy + raw image/video bodies for PUT /uploads/put.
  const asBuffer = (
    _req: unknown,
    body: Buffer,
    done: (err: Error | null, body?: Buffer) => void,
  ) => {
    done(null, body)
  }
  app.addContentTypeParser(
    ['application/octet-stream', 'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/webm', 'video/quicktime'],
    { parseAs: 'buffer' },
    asBuffer,
  )

  startEventLoopMonitor()

  app.addHook('onRequest', async (req) => {
    req.requestId = String(req.id)
  })

  app.addHook('onResponse', async (req, reply) => {
    recordRequest({
      url: req.url,
      status: reply.statusCode,
      ms: reply.elapsedTime,
    })
  })

  app.setErrorHandler((err, req, reply) => {
    const rid = req.requestId ?? String(req.id)
    if (err instanceof AppError) {
      return sendAppError(reply, err, rid)
    }
    const code =
      err && typeof err === 'object' && 'code' in err
        ? String((err as { code?: unknown }).code ?? '')
        : ''
    const statusCode =
      err && typeof err === 'object' && 'statusCode' in err
        ? Number((err as { statusCode?: unknown }).statusCode)
        : NaN
    if (code === 'FST_ERR_CTP_BODY_TOO_LARGE' || statusCode === 413) {
      return sendAppError(reply, AppError.validation('文件过大'), rid)
    }
    if (
      code === 'FST_ERR_CTP_EMPTY_JSON_BODY' ||
      code === 'FST_ERR_CTP_INVALID_JSON_BODY'
    ) {
      return sendAppError(reply, AppError.validation('JSON 请求体无效'), rid)
    }
    req.log.error({ err }, 'unhandled error')
    return sendAppError(reply, AppError.internal(), rid)
  })

  await registerRoutes(app, ctx)
  const stopStatusHistory = startStatusHistory({
    db: pg.db,
    redis,
    objects,
    jobQueue,
  })

  // API-side reconcile: when the worker is down, demote ghost live / settle
  // waiting jobs past grace so product status matches admin health.
  const runLifecycleReconcile = () =>
    reconcileTick({
      db: pg.db,
      redis,
      queue: jobQueue,
      wallet,
      sse,
      hot,
      afterSettle: async (jobId) => {
        await rollupBatchAfterUnit({
          db: pg.db,
          unitJobId: jobId,
          sse,
          hot,
          redis,
        })
      },
    })
  void runLifecycleReconcile().catch((err) =>
    console.error('[lifecycle] boot reconcile', err),
  )
  const lifecycleTimer = setInterval(() => {
    void runLifecycleReconcile().catch((err) =>
      console.error('[lifecycle] reconcile', err),
    )
  }, INFLIGHT_SCAN_MS)
  lifecycleTimer.unref()

  const payTimer = setInterval(() => {
    void recharge.sweep().catch((err) => console.error('[pay] sweep', err))
  }, 10_000)
  payTimer.unref()

  const close = async () => {
    clearInterval(lifecycleTimer)
    clearInterval(payTimer)
    stopStatusHistory()
    await sse.stop()
    await jobQueue.close()
    await app.close()
    await closeSharedProxyAgents()
    await closeRedis(redis)
    await closePg(pg)
  }

  return { app, ctx, close }
}
