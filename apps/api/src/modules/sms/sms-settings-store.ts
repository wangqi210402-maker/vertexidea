import { eq } from 'drizzle-orm'
import { smsSettings } from '@vertexidea/db'
import type { SmsDeliverMode } from '@vertexidea/shared'
import type { Redis } from 'ioredis'
import type { Db } from '../../infra/pg.js'
import { SmsSettingsService, type SmsModeCache } from './sms-settings-service.js'

const ROW_ID = 'default'

export function createSmsSettingsService(
  db: Db,
  redis: Redis,
): SmsSettingsService {
  return new SmsSettingsService(
    async () => {
      const [row] = await db
        .select({ mode: smsSettings.mode })
        .from(smsSettings)
        .where(eq(smsSettings.id, ROW_ID))
        .limit(1)
      return row?.mode ?? null
    },
    async (mode: SmsDeliverMode) => {
      const updatedAt = new Date()
      await db
        .insert(smsSettings)
        .values({ id: ROW_ID, mode, updatedAt })
        .onConflictDoUpdate({
          target: smsSettings.id,
          set: { mode, updatedAt },
        })
    },
    redis as unknown as SmsModeCache,
  )
}
