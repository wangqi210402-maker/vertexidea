import { eq } from 'drizzle-orm'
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
import { createInviteCode } from '../referral/invite-code.js'

export async function provisionPersonalTenant(
  db: Db,
  redis: Redis,
  input: {
    passwordHash: string
    displayName: string
    phoneE164?: string | null
    phoneMasked?: string | null
    email?: string | null
    invitedByUserId?: string | null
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
  const invitedByUserId = input.invitedByUserId ?? null

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const inviteCode = createInviteCode()
    try {
      await insertPersonalTenant(db, {
        userId,
        orgId,
        projectId,
        now,
        planExpiresAt,
        inviteCode,
        invitedByUserId,
        input,
      })
      break
    } catch (err) {
      if (constraintName(err) === 'users_invite_code_uidx' && attempt < 4) continue
      throw err
    }
  }

  await syncQuotaBalance(redis, orgId, 0).catch((err: unknown) => {
    console.warn(
      '[register] quota sync skipped',
      err instanceof Error ? err.message : err,
    )
  })
  return userId
}

async function insertPersonalTenant(
  db: Db,
  params: {
    userId: string
    orgId: string
    projectId: string
    now: Date
    planExpiresAt: Date
    inviteCode: string
    invitedByUserId: string | null
    input: {
      passwordHash: string
      displayName: string
      phoneE164?: string | null
      phoneMasked?: string | null
      email?: string | null
    }
  },
): Promise<void> {
  const { input } = params
  await db.transaction(async (tx) => {
    await tx.insert(organizations).values({
      id: params.orgId,
      name: input.displayName,
      planExpiresAt: params.planExpiresAt,
      createdAt: params.now,
      updatedAt: params.now,
    })
    await tx.insert(projects).values({
      id: params.projectId,
      orgId: params.orgId,
      name: 'Default Project',
      slug: 'default',
      status: 'active',
      createdAt: params.now,
      updatedAt: params.now,
    })
    if (params.invitedByUserId) {
      const [parent] = await tx
        .select({
          roleGlobal: users.roleGlobal,
          accountStatus: users.accountStatus,
        })
        .from(users)
        .where(eq(users.id, params.invitedByUserId))
        .for('update')
        .limit(1)
      if (!parent || parent.accountStatus !== 'active') {
        throw AppError.validation('邀请码不可用')
      }
      if (parent.roleGlobal === 'user') {
        await tx
          .update(users)
          .set({ roleGlobal: 'agent', updatedAt: params.now })
          .where(eq(users.id, params.invitedByUserId))
      }
    }
    await tx.insert(users).values({
      id: params.userId,
      email: input.email ?? null,
      passwordHash: input.passwordHash,
      displayName: input.displayName,
      roleGlobal: 'user',
      inviteCode: params.inviteCode,
      invitedByUserId: params.invitedByUserId,
      phoneE164: input.phoneE164 ?? null,
      phoneMasked: input.phoneMasked ?? null,
      phoneBound: Boolean(input.phoneE164),
      accountStatus: 'active',
      createdAt: params.now,
      updatedAt: params.now,
    })
    await tx.insert(memberships).values({
      id: newId('mem'),
      orgId: params.orgId,
      projectId: params.projectId,
      userId: params.userId,
      role: 'owner',
      status: 'active',
      createdAt: params.now,
      updatedAt: params.now,
    })
    await tx.insert(wallets).values({
      orgId: params.orgId,
      pointsBalance: 0,
      version: 0,
      updatedAt: params.now,
    })
  })
}

function constraintName(err: unknown): string | null {
  const seen = new Set<unknown>()
  let current: unknown = err
  while (current && typeof current === 'object' && !seen.has(current)) {
    seen.add(current)
    if (
      'constraint' in current &&
      typeof (current as { constraint?: unknown }).constraint === 'string'
    ) {
      return (current as { constraint: string }).constraint
    }
    current = 'cause' in current ? (current as { cause?: unknown }).cause : undefined
  }
  return null
}
