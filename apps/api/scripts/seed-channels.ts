import { createPg, closePg } from '../src/infra/pg.js'
import { seedChannels } from '../src/modules/channels/catalog/seed.js'

async function main() {
  const url =
    process.env.DATABASE_URL ??
    'postgresql://vertexidea:vertexidea@127.0.0.1:5433/vertexidea'
  const pg = createPg(url)
  try {
    await seedChannels(pg.db)
    const channels = await pg.sql`
      select id, title, enabled, base_url from provider_channels order by id
    `
    const models = await pg.sql`
      select channel_id, count(*)::int as n
      from provider_models
      group by channel_id
      order by channel_id
    `
    console.log('channels', channels)
    console.log('models', models)
  } finally {
    await closePg(pg)
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
