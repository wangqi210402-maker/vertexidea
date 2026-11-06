import { loadConfig } from './config/env.js'
import { buildApp } from './app.js'

async function main(): Promise<void> {
  const config = loadConfig()
  const { app, close } = await buildApp(config)

  const shutdown = async (signal: string) => {
    app.log.info({ signal }, 'shutting down')
    await close()
    process.exit(0)
  }
  process.on('SIGINT', () => void shutdown('SIGINT'))
  process.on('SIGTERM', () => void shutdown('SIGTERM'))

  await app.listen({ host: config.HOST, port: config.PORT })
  app.log.info(
    { host: config.HOST, port: config.PORT },
    'Vertexidea API listening',
  )
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
