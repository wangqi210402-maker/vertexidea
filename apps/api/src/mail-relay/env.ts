import { z } from 'zod'

const relayEnvSchema = z.object({
  HOST: z.string().default('127.0.0.1'),
  PORT: z.coerce.number().int().positive().default(8787),
  MAIL_RELAY_TOKEN: z.string().min(16),
})

export type RelayConfig = z.infer<typeof relayEnvSchema>

export function loadRelayConfig(
  env: NodeJS.ProcessEnv = process.env,
): RelayConfig {
  const parsed = relayEnvSchema.safeParse(env)
  if (!parsed.success) {
    const msg = parsed.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ')
    throw new Error(`Invalid mail relay config: ${msg}`)
  }
  return parsed.data
}
