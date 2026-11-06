import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import * as schema from '@vertexidea/db'

export type Db = PostgresJsDatabase<typeof schema>

export type PgBundle = {
  sql: ReturnType<typeof postgres>
  db: Db
}

export function createPg(databaseUrl: string): PgBundle {
  const sql = postgres(databaseUrl, {
    max: 10,
    idle_timeout: 20,
    connect_timeout: 10,
  })
  const db = drizzle(sql, { schema })
  return { sql, db }
}

export async function pingPg(sql: ReturnType<typeof postgres>): Promise<void> {
  await sql`select 1`
}

export async function closePg(bundle: PgBundle): Promise<void> {
  await bundle.sql.end({ timeout: 5 })
}
