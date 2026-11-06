import type { FastifyBaseLogger } from 'fastify'

export type AppLogger = FastifyBaseLogger

export function childLogger(
  logger: AppLogger,
  bindings: Record<string, unknown>,
): AppLogger {
  return logger.child(bindings)
}
