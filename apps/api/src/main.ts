import { loadConfig } from './config/env.js'
import { buildApp } from './app.js'
import { resolveListenTarget } from './infra/listen.js'
import { finishClose, SHUTDOWN_DEADLINE_MS } from './infra/shutdown.js'

async function main(): Promise<void> {
  const config = loadConfig()
  const { app, close } = await buildApp(config)

  const shutdown = (signal: string) => {
    app.log.info({ signal }, 'shutting down')
    const deadline = setTimeout(() => {
      app.log.warn('shutdown deadline reached')
      process.exit(0)
    }, SHUTDOWN_DEADLINE_MS)
    deadline.unref()
    void finishClose(app.server, close())
      .catch((err: unknown) => {
        app.log.error({ err }, 'shutdown error')
      })
      .finally(() => {
        clearTimeout(deadline)
        process.exit(0)
      })
  }
  process.once('SIGINT', () => shutdown('SIGINT'))
  process.once('SIGTERM', () => shutdown('SIGTERM'))

  const target = resolveListenTarget(process.env, process.pid, {
    host: config.HOST,
    port: config.PORT,
  })
  await app.listen(target)
  app.log.info(
    'fd' in target
      ? { fd: target.fd, host: target.host }
      : { host: target.host, port: target.port },
    'Vertexidea API listening',
  )
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
