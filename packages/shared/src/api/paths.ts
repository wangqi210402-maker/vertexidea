/** API base path for development generation v0 (breaking changes allowed). */
export const API_BASE = '/api/v0' as const

/**
 * Fastify placeholders (`:code`) must stay literal. Encoding `:` registers
 * a static path the client never requests. Real segments are encoded.
 */
function pathSegment(value: string): string {
  if (value.startsWith(':')) return value
  return encodeURIComponent(value)
}

export const ApiPath = {
  authLogin: `${API_BASE}/auth/login`,
  authSmsCode: `${API_BASE}/auth/sms-code`,
  authEmailCode: `${API_BASE}/auth/email-code`,
  authRecoveryCode: `${API_BASE}/auth/recovery-code`,
  authRegister: `${API_BASE}/auth/register`,
  authPasswordReset: `${API_BASE}/auth/password/reset`,
  authLogout: `${API_BASE}/auth/logout`,
  me: `${API_BASE}/me`,
  /** Authenticated account snapshot for the replica app. Same session as /me. */
  replicaSession: `${API_BASE}/replica/session`,
  replicatePackets: `${API_BASE}/replicate/packets`,
  replicatePacket: (id: string) =>
    `${API_BASE}/replicate/packets/${pathSegment(id)}`,
  replicatePacketPresign: (id: string) =>
    `${API_BASE}/replicate/packets/${pathSegment(id)}/presign`,
  replicatePacketCommit: (id: string) =>
    `${API_BASE}/replicate/packets/${pathSegment(id)}/commit`,
  replicatePacketTree: (id: string) =>
    `${API_BASE}/replicate/packets/${pathSegment(id)}/tree`,
  replicatePacketRole: (id: string) =>
    `${API_BASE}/replicate/packets/${pathSegment(id)}/role`,
  replicatePacketSelection: (id: string) =>
    `${API_BASE}/replicate/packets/${pathSegment(id)}/selection`,
  replicatePacketProduct: (id: string) =>
    `${API_BASE}/replicate/packets/${pathSegment(id)}/product`,
  replicatePacketTemplate: (id: string) =>
    `${API_BASE}/replicate/packets/${pathSegment(id)}/template`,
  replicatePacketCopies: (id: string) =>
    `${API_BASE}/replicate/packets/${pathSegment(id)}/copies`,
  replicatePacketImageText: (id: string) =>
    `${API_BASE}/replicate/packets/${pathSegment(id)}/image-text`,
  replicatePacketImageTextUndo: (id: string) =>
    `${API_BASE}/replicate/packets/${pathSegment(id)}/image-text/undo`,
  replicatePacketGenerate: (id: string) =>
    `${API_BASE}/replicate/packets/${pathSegment(id)}/generate`,
  replicatePacketGallery: (id: string) =>
    `${API_BASE}/replicate/packets/${pathSegment(id)}/gallery`,
  replicatePacketExport: (id: string) =>
    `${API_BASE}/replicate/packets/${pathSegment(id)}/export`,
  replicatePacketDetail: (id: string) =>
    `${API_BASE}/replicate/packets/${pathSegment(id)}/details`,
  replicatePacketDetailUndo: (id: string) =>
    `${API_BASE}/replicate/packets/${pathSegment(id)}/details/undo`,
  replicatePacketDetailFile: (id: string, fileId: string) =>
    `${API_BASE}/replicate/packets/${pathSegment(id)}/details/${pathSegment(fileId)}`,
  replicateProducts: `${API_BASE}/replicate/products`,
  replicateProductPhotos: (id: string) =>
    `${API_BASE}/replicate/products/${pathSegment(id)}/photos`,
  replicateBrands: `${API_BASE}/replicate/brands`,
  replicateDetailTemplateCategories: `${API_BASE}/replicate/detail-template-categories`,
  replicateDetailTemplateCategory: (id: string) =>
    `${API_BASE}/replicate/detail-template-categories/${pathSegment(id)}`,
  replicateDetailTemplates: `${API_BASE}/replicate/detail-templates`,
  replicateDetailTemplate: (id: string) =>
    `${API_BASE}/replicate/detail-templates/${pathSegment(id)}`,
  replicateDetailTemplatePackets: (id: string) =>
    `${API_BASE}/replicate/detail-templates/${pathSegment(id)}/packets`,
  replicatePacketDetailTemplate: (id: string) =>
    `${API_BASE}/replicate/packets/${pathSegment(id)}/detail-template`,
  mePassword: `${API_BASE}/me/password`,
  mePhoneChallenge: `${API_BASE}/me/phone/challenge`,
  mePhoneChallengeVerify: `${API_BASE}/me/phone/challenge/verify`,
  mePhoneCode: `${API_BASE}/me/phone/code`,
  mePhone: `${API_BASE}/me/phone`,
  meEmailChallenge: `${API_BASE}/me/email/challenge`,
  meEmailChallengeVerify: `${API_BASE}/me/email/challenge/verify`,
  meEmailCode: `${API_BASE}/me/email/code`,
  meEmail: `${API_BASE}/me/email`,
  mePointsLedger: `${API_BASE}/me/points-ledger`,
  meReferral: `${API_BASE}/me/referral`,
  wallet: `${API_BASE}/wallet`,
  walletRecharges: `${API_BASE}/wallet/recharges`,
  walletRecharge: (id: string) => `${API_BASE}/wallet/recharges/${id}`,
  walletRechargeCancel: (id: string) =>
    `${API_BASE}/wallet/recharges/${id}/cancel`,
  /** Provider callback. Signature-verified, not a browser session. */
  payAlipayNotify: `${API_BASE}/pay/alipay/notify`,
  payWechatNotify: `${API_BASE}/pay/wechat/notify`,
  notifications: `${API_BASE}/notifications`,
  notificationRead: (id: string) => `${API_BASE}/notifications/${id}/read`,
  notificationsReadAll: `${API_BASE}/notifications/read-all`,
  workbenchSummary: `${API_BASE}/workbench/summary`,
  products: `${API_BASE}/products`,
  product: (id: string) => `${API_BASE}/products/${id}`,
  productAssets: (id: string) => `${API_BASE}/products/${id}/assets`,
  productAsset: (id: string, assetId: string) =>
    `${API_BASE}/products/${id}/assets/${assetId}`,
  productCategories: `${API_BASE}/product-categories`,
  productCategory: (id: string) => `${API_BASE}/product-categories/${id}`,
  /** Stream object bytes for authenticated download / client zip. */
  exportsDownload: `${API_BASE}/exports/download`,
  /**
   * Re-sign object keys for display (thumb `.thumb.webp` preferred).
   * Tenant keys, shared `templates/`, catalog `aicgy/`, and `system/library/`.
   */
  mediaSignGets: `${API_BASE}/media/sign-gets`,
  /** Cut a stored reference video to the selected model's duration window. */
  mediaTrim: `${API_BASE}/media/trim`,
  templates: `${API_BASE}/templates`,
  template: (id: string) => `${API_BASE}/templates/${id}`,
  assets: `${API_BASE}/assets`,
  asset: (id: string) => `${API_BASE}/assets/${id}`,
  /** Paged image/video history for the current project. Reads job outputs. */
  generatedMedia: `${API_BASE}/generated-media`,
  /** Project-private library categories (per kind). */
  libraryCategories: `${API_BASE}/library/categories`,
  libraryCategory: (id: string) => `${API_BASE}/library/categories/${id}`,
  /** Project-private library models (模特成套). */
  libraryModels: `${API_BASE}/library/models`,
  libraryModel: (id: string) => `${API_BASE}/library/models/${id}`,
  libraryModelSlots: (id: string) => `${API_BASE}/library/models/${id}/slots`,
  /** Project-private library garments (服装参考). */
  libraryGarments: `${API_BASE}/library/garments`,
  libraryGarment: (id: string) => `${API_BASE}/library/garments/${id}`,
  libraryGarmentMedia: (id: string) =>
    `${API_BASE}/library/garments/${id}/media`,
  /** Project-private library scenes (场景参考). */
  libraryScenes: `${API_BASE}/library/scenes`,
  libraryScene: (id: string) => `${API_BASE}/library/scenes/${id}`,
  librarySceneMedia: (id: string) =>
    `${API_BASE}/library/scenes/${id}/media`,
  /** Mint browser→TOS presigned PUT (auth). */
  uploadsPresign: `${API_BASE}/uploads/presign`,
  /** Fallback server PUT when browser→TOS CORS fails (auth + key ACL). */
  uploadsPut: `${API_BASE}/uploads/put`,
  jobs: `${API_BASE}/jobs`,
  /** Atomic batch create (parent + N unit children). */
  jobsBatches: `${API_BASE}/jobs/batches`,
  job: (id: string) => `${API_BASE}/jobs/${id}`,
  jobCancel: (id: string) => `${API_BASE}/jobs/${id}/cancel`,
  /** Routable models for workbench / job pickers (channel gate). */
  catalogModels: `${API_BASE}/catalog/models`,
  /** Vertex product per-call quotes for workbench (enabled rows only). */
  catalogProducts: `${API_BASE}/catalog/products`,
  /** Aicgy product-set packs (signed TOS covers). */
  catalogProductSets: `${API_BASE}/catalog/product-sets`,
  catalogProductSet: (group: string, id: string) =>
    `${API_BASE}/catalog/product-sets/${group}/${id}`,
  /** Shared system video templates for the videogen wall (guest-readable). */
  catalogVideoTemplates: `${API_BASE}/catalog/video-templates`,
  /** Project-private image-set groups (分类). */
  imageSetGroups: `${API_BASE}/image-set-groups`,
  imageSetGroup: (id: string) => `${API_BASE}/image-set-groups/${id}`,
  /** Project-private image sets (套图). */
  imageSets: `${API_BASE}/image-sets`,
  imageSet: (id: string) => `${API_BASE}/image-sets/${id}`,
  imageSetScenes: (id: string) => `${API_BASE}/image-sets/${id}/scenes`,
  imageSetScene: (id: string, sceneId: string) =>
    `${API_BASE}/image-sets/${id}/scenes/${sceneId}`,
  /** SSE stream of user-facing realtime events (product envelope only). */
  events: `${API_BASE}/events`,
  /** Public publish stamp. The shell compares it with the bundle and asks before reload. */
  systemRelease: `${API_BASE}/system/release`,
  adminOverview: `${API_BASE}/admin/overview`,
  adminSystemStatus: `${API_BASE}/admin/system/status`,
  adminPay: `${API_BASE}/admin/pay`,
  adminMail: `${API_BASE}/admin/mail`,
  adminSms: `${API_BASE}/admin/sms`,
  adminMailTest: `${API_BASE}/admin/mail/test`,
  adminUsers: `${API_BASE}/admin/users`,
  adminUserStatus: (id: string) => `${API_BASE}/admin/users/${id}/status`,
  adminUserPassword: (id: string) => `${API_BASE}/admin/users/${id}/password`,
  adminUserPhone: (id: string) => `${API_BASE}/admin/users/${id}/phone`,
  adminUserPoints: (id: string) => `${API_BASE}/admin/users/${id}/points`,
  adminReferralSettings: `${API_BASE}/admin/referral-settings`,
  adminUserReferralRate: (id: string) =>
    `${API_BASE}/admin/users/${id}/referral-rate`,
  adminUserInviteLedger: (id: string) =>
    `${API_BASE}/admin/users/${id}/invite-ledger`,
  adminJobs: `${API_BASE}/admin/jobs`,
  adminJobDetail: (id: string) => `${API_BASE}/admin/jobs/${id}`,
  adminLedger: `${API_BASE}/admin/points-ledger`,
  adminTemplates: `${API_BASE}/admin/templates`,
  adminTemplateModerate: (id: string) =>
    `${API_BASE}/admin/templates/${id}/moderate`,
  adminChannels: `${API_BASE}/admin/channels`,
  adminChannel: (id: string) => `${API_BASE}/admin/channels/${id}`,
  adminChannelModels: (id: string) =>
    `${API_BASE}/admin/channels/${id}/models`,
  adminChannelModel: (channelId: string, modelId: string) =>
    `${API_BASE}/admin/channels/${channelId}/models/${modelId}`,
  adminChannelModelPrice: (channelId: string, modelId: string) =>
    `${API_BASE}/admin/channels/${channelId}/models/${modelId}/price`,
  adminChannelModelCost: (channelId: string, modelId: string) =>
    `${API_BASE}/admin/channels/${channelId}/models/${modelId}/cost`,
  adminChannelHealth: (id: string) =>
    `${API_BASE}/admin/channels/${id}/health`,
  adminModelDebug: (modelId: string) =>
    `${API_BASE}/admin/models/${modelId}/debug`,
  adminProxies: `${API_BASE}/admin/proxies`,
  adminProxy: (id: string) => `${API_BASE}/admin/proxies/${id}`,
  /** Ad-hoc probe (body.proxyUrl) before save. */
  adminProxiesProbe: `${API_BASE}/admin/proxies/probe`,
  adminProxyProbe: (id: string) => `${API_BASE}/admin/proxies/${id}/probe`,
  /** Vertex Imagine product per-call prices (not channel model_prices). */
  adminProductPrices: `${API_BASE}/admin/product-prices`,
  adminProductPrice: (code: string) =>
    `${API_BASE}/admin/product-prices/${pathSegment(code)}`,
} as const

export type ApiPathKey = keyof typeof ApiPath
