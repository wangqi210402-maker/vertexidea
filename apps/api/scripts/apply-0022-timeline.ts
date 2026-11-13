import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import postgres from 'postgres'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
const sqlPath = path.join(root, 'packages/db/migrations/0022_job_timeline.sql')
const url =
  process.env.DATABASE_URL ??
  'postgresql://vertexidea:vertexidea@127.0.0.1:5433/vertexidea'

const sql = postgres(url, { max: 1 })
try {
  const ddl = await readFile(sqlPath, 'utf8')
  await sql.unsafe(ddl)
  const rows = await sql<{ column_name: string }[]>`
    select column_name
    from information_schema.columns
    where table_name = 'job_timeline_events'
    order by ordinal_position
  `
  console.log(
    'job_timeline_events columns:',
    rows.map((r) => r.column_name).join(', '),
  )
} finally {
  await sql.end()
}
