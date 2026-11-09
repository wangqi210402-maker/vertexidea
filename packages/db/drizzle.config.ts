import { defineConfig } from 'drizzle-kit'

export default defineConfig({
  schema: './src/schema/index.ts',
  out: './migrations',
  dialect: 'postgresql',
  dbCredentials: {
    url:
      process.env.DATABASE_URL ??
      // Local compose maps host 5433 → container 5432 (see deploy/.env).
      'postgresql://vertexidea:vertexidea@127.0.0.1:5433/vertexidea',
  },
  strict: true,
  verbose: true,
})
