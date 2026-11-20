import type { Queue } from 'bullmq'
import type { Redis } from 'ioredis'
import type { AppConfig } from './config/env.js'
import type { Db, PgBundle } from './infra/pg.js'
import type { IdempotencyStore } from './infra/idempotency.js'
import type { RedisEntitySearch } from './infra/search-index.js'
import type { ObjectStorePort } from './infra/object-store.js'
import type { AuthService } from './modules/identity/auth-service.js'
import type { WalletService } from './modules/billing/wallet-service.js'
import type { RechargeService } from './modules/billing/recharge-service.js'
import type { PaySettingsService } from './modules/billing/pay/pay-settings-service.js'
import type { JobService, JobQueuePayload } from './modules/jobs/job-service.js'
import type { ProductService } from './modules/catalog/product-service.js'
import type { AssetService } from './modules/catalog/asset-service.js'
import type { UploadService } from './modules/catalog/upload-service.js'
import type { ProductSetCatalogService } from './modules/catalog/product-set-catalog-service.js'
import type { ImageSetService } from './modules/catalog/image-set-service.js'
import type { LibraryService } from './modules/library/library-service.js'
import type { TemplateService } from './modules/catalog/template-service.js'
import type { NotificationService } from './modules/notify/notification-service.js'
import type { WorkbenchService } from './modules/workbench/workbench-service.js'
import type { SseHub } from './modules/realtime/sse-hub.js'
import type { ProviderRegistry } from './modules/providers/port.js'
import type { ChannelService } from './modules/channels/catalog/channel-service.js'
import type { PricingService } from './modules/channels/pricing/pricing-service.js'
import type { ProxyService } from './modules/channels/egress/proxy-service.js'
import type { ProductPricingService } from './modules/products/product-pricing-service.js'
import type { MailSettingsService } from './modules/mail/mail-settings-service.js'
import type { EmailCodeService } from './modules/mail/email-code-service.js'
import type { ReplicateService } from './modules/replicate/replicate-service.js'
import type { SmsSettingsService } from './modules/sms/sms-settings-service.js'
import type { SmsCodeService } from './modules/sms/sms-code-service.js'

export type AppContext = {
  config: AppConfig
  pg: PgBundle
  db: Db
  redis: Redis
  objects: ObjectStorePort
  idempotency: IdempotencyStore
  search: RedisEntitySearch
  auth: AuthService
  wallet: WalletService
  recharge: RechargeService
  paySettings: PaySettingsService
  jobs: JobService
  products: ProductService
  assets: AssetService
  uploads: UploadService
  productSets: ProductSetCatalogService
  imageSets: ImageSetService
  library: LibraryService
  templates: TemplateService
  notifications: NotificationService
  workbench: WorkbenchService
  sse: SseHub
  providers: ProviderRegistry
  channels: ChannelService
  proxies: ProxyService
  pricing: PricingService
  productPricing: ProductPricingService
  mail: MailSettingsService
  smsSettings: SmsSettingsService
  smsCodes: SmsCodeService
  emailCodes: EmailCodeService
  jobQueue: Queue<JobQueuePayload>
  replicate: ReplicateService
}
