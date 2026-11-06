/** API base path for development generation v0 (breaking changes allowed). */
export const API_BASE = '/api/v0' as const

export const ApiPath = {
  authLogin: `${API_BASE}/auth/login`,
  authLogout: `${API_BASE}/auth/logout`,
  me: `${API_BASE}/me`,
  mePassword: `${API_BASE}/me/password`,
  mePhone: `${API_BASE}/me/phone`,
  mePointsLedger: `${API_BASE}/me/points-ledger`,
  notifications: `${API_BASE}/notifications`,
  notificationRead: (id: string) => `${API_BASE}/notifications/${id}/read`,
  notificationsReadAll: `${API_BASE}/notifications/read-all`,
  workbenchSummary: `${API_BASE}/workbench/summary`,
  products: `${API_BASE}/products`,
  product: (id: string) => `${API_BASE}/products/${id}`,
  templates: `${API_BASE}/templates`,
  template: (id: string) => `${API_BASE}/templates/${id}`,
  assets: `${API_BASE}/assets`,
  asset: (id: string) => `${API_BASE}/assets/${id}`,
  jobs: `${API_BASE}/jobs`,
  job: (id: string) => `${API_BASE}/jobs/${id}`,
  /** SSE stream of user-facing realtime events (product envelope only). */
  events: `${API_BASE}/events`,
  adminOverview: `${API_BASE}/admin/overview`,
  adminUsers: `${API_BASE}/admin/users`,
  adminJobs: `${API_BASE}/admin/jobs`,
  adminLedger: `${API_BASE}/admin/points-ledger`,
  adminTemplates: `${API_BASE}/admin/templates`,
  adminTemplateModerate: (id: string) =>
    `${API_BASE}/admin/templates/${id}/moderate`,
} as const

export type ApiPathKey = keyof typeof ApiPath
