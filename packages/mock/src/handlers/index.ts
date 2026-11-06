import type { RequestHandler } from 'msw'
import { adminHandlers } from './admin.js'
import { assetHandlers } from './assets.js'
import { authHandlers } from './auth.js'
import { jobHandlers } from './jobs.js'
import { meHandlers } from './me.js'
import { notificationHandlers } from './notifications.js'
import { productHandlers } from './products.js'
import { templateHandlers } from './templates.js'
import { workbenchHandlers } from './workbench.js'

/** All `/api/v0` MSW handlers (mock authority). */
export const handlers: RequestHandler[] = [
  ...authHandlers,
  ...meHandlers,
  ...notificationHandlers,
  ...workbenchHandlers,
  ...productHandlers,
  ...templateHandlers,
  ...assetHandlers,
  ...jobHandlers,
  ...adminHandlers,
]

export {
  adminHandlers,
  assetHandlers,
  authHandlers,
  jobHandlers,
  meHandlers,
  notificationHandlers,
  productHandlers,
  templateHandlers,
  workbenchHandlers,
}
