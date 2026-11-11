import type { Redis } from 'ioredis'
import { AppError } from '../../http/errors.js'
import {
  memberships,
  organizations,
  projects,
  users,
  wallets,
} from '@vertexidea/db'
import type { Db } from '../../infra/pg.js'
import { newId } from '../../infra/ids.js'
import { syncQuotaBalance } from '../../infra/quota.js'

export async function provisionPersonalTenant(
  db: Db,
  redis: Redis,
  input: {
    passwordHash: string
    displayName: string
    phoneE164?: string | null
    phoneMasked?: string | null
    email?: string | null
  },
): Promise<string> {
  if (!input.phoneE164 && !input.email) {
    throw AppError.validation('账号至少需要手机号或邮箱')
  }
  const userId = newId('user')
  const orgId = newId('org')
  const projectId = newId('proj')
  const now = new Date()
  const planExpiresAt = new Date(now.getTime() + 365 * 86400000)

  await db.transaction(async (tx) => {
    await tx.insert(organizations).values({
      id: orgId,
      name: input.displayName,
      planExpiresAt,
      createdAt: now,
      updatedAt: now,
    })
    await tx.insert(projects).values({
      id: projectId,
      orgId,
      name: 'Default Project',
      slug: 'default',
      status: 'active',
      createdAt: now,
      updatedAt: now,
    })
    await tx.insert(users).values({
      id: userId,
      email: input.email ?? null,
      passwordHash: input.passwordHash,
      displayName: input.displayName,
      roleGlobal: 'user',
      phoneE164: input.phoneE164 ?? null,
      phoneMasked: input.phoneMasked ?? null,
      phoneBound: Boolean(input.phoneE164),
      accountStatus: 'active',
      createdAt: now,
      updatedAt: now,
    })
    await tx.insert(memberships).values({
      id: newId('mem'),
      orgId,
      projectId,
      userId,
      role: 'owner',
      status: 'active',
      createdAt: now,
      updatedAt: now,
    })
    await tx.insert(wallets).values({
      orgId,
      pointsBalance: 0,
      version: 0,
      updatedAt: now,
    })
  })

  await syncQuotaBalance(redis, orgId, 0).catch((err: unknown) => {
    console.warn(
      '[register] quota sync skipped',
      err instanceof Error ? err.message : err,
    )
  })
  return userId
}
