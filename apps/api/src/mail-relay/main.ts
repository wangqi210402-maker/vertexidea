import { loadRelayConfig } from './env.js'
import { createRelayServer } from './server.js'
import { sendViaNodemailer } from '../modules/mail/smtp-transport.js'

async function main(): Promise<void> {
  const config = loadRelayConfig()
  const server = createRelayServer({
    token: config.MAIL_RELAY_TOKEN,
    deliver: sendViaNodemailer,
  })

  const shutdown = (signal: string) => {
    console.info(`[mail-relay] shutting down (${signal})`)
    server.close(() => process.exit(0))
  }
  process.on('SIGINT', () => shutdown('SIGINT'))
  process.on('SIGTERM', () => shutdown('SIGTERM'))

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(config.PORT, config.HOST, () => resolve())
  })
  console.info(
    `[mail-relay] listening on ${config.HOST}:${config.PORT}`,
  )
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
