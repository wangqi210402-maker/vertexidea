/**
 * `@vertexidea/mock` — MSW authority for Vertexidea v0.0.0.
 *
 * Browser Vite setup: `import { startMockWorker } from '@vertexidea/mock/browser'`
 * Node/Vitest: `startMockServer` / `handlers` from this entry.
 */

export { handlers } from './handlers/index.js'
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
} from './handlers/index.js'

export {
  MockCredentials,
  MockToken,
  resolveSession,
  type MockSession,
} from './auth/tokens.js'
export { mockDb, resetMockDb, MockDb } from './store/db.js'
export { createSeed, type SeedBundle } from './store/seed.js'

export {
  startMockServer,
  stopMockServer,
  getMockServer,
  resetMockAuthority,
} from './node.js'
