import { defineConfig } from 'drizzle-kit'

export default defineConfig({
  schema: './src/schema/index.ts',
  out: './migrations',
  dialect: 'postgresql',
  dbCredentials: {
    url:
      process.env.DATABASE_URL ??
      'postgresql://vertexidea:vertexidea@127.0.0.1:5432/vertexidea',
  },
  strict: true,
  verbose: true,
})
