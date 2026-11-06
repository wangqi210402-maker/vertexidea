import { setupServer } from 'msw/node'
import { handlers } from './handlers/index.js'
import { resetMockDb } from './store/db.js'
import { resetRequestIdCounter } from './http/response.js'

const server = setupServer(...handlers)

/** Node MSW server for Vitest / Node consumers. */
export function getMockServer() {
  return server
}

export function startMockServer() {
  server.listen({ onUnhandledRequest: 'error' })
  return server
}

export function resetMockAuthority(): void {
  resetMockDb()
  resetRequestIdCounter()
  server.resetHandlers()
}

export function stopMockServer(): void {
  server.close()
}
