import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import * as schema from '@vertexidea/db'

export type Db = PostgresJsDatabase<typeof schema>

export type PgBundle = {
  sql: ReturnType<typeof postgres>
  db: Db
}

export type CreatePgOptions = {
  /** Connection pool size (default 10). Worker should use WORKER_CONCURRENCY + 4. */
  max?: number
  /** Shown in pg_stat_activity so admin can tell API and worker pools apart. */
  applicationName?: string
}

export function createPg(
  databaseUrl: string,
  options: CreatePgOptions = {},
): PgBundle {
  const max = Math.max(1, Math.floor(options.max ?? 10))
  const sql = postgres(databaseUrl, {
    max,
    idle_timeout: 20,
    connect_timeout: 10,
    connection: {
      application_name: options.applicationName ?? 'vertexidea',
    },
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
