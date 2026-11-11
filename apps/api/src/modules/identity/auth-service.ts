import * as argon2 from 'argon2'
import { eq, and, isNull, gt } from 'drizzle-orm'
import {
  users,
  sessions,
  memberships,
  organizations,
  projects,
  wallets,
} from '@vertexidea/db'
import {
  PASSWORD_HAN_MESSAGE,
  assertPasswordCharset,
  type AdminUserRow,
  type Me,
  type LoginResponse,
} from '@vertexidea/shared'
import type { Db } from '../../infra/pg.js'
import { hashToken, newAccessToken, newId } from '../../infra/ids.js'
import { AppError } from '../../http/errors.js'
import { syncQuotaBalance } from '../../infra/quota.js'
import type { Redis } from 'ioredis'

export type AuthContext = {
  userId: string
  orgId: string
  projectId: string
  role: Me['role']
  sessionId: string
  tokenHash: string
}

const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7

export function assertAccountPassword(password: string): void {
  try {
    assertPasswordCharset(password)
  } catch (err) {
    throw AppError.validation(
      err instanceof Error ? err.message : PASSWORD_HAN_MESSAGE,
    )
  }
}

export class AuthService {
  constructor(
    private readonly db: Db,
    private readonly redis: Redis,
    private readonly sessionSecret: string,
  ) {}

  async login(email: string, password: string): Promise<LoginResponse> {
    assertAccountPassword(password)
    const [user] = await this.db
      .select()
      .from(users)
      .where(eq(users.email, email.trim().toLowerCase()))
      .limit(1)
    if (!user) throw AppError.unauthorized('邮箱或密码错误')
    if (user.accountStatus === 'suspended') {
      throw AppError.forbidden('Account suspended')
    }

    const ok = await argon2.verify(user.passwordHash, password)
    if (!ok) throw AppError.unauthorized('邮箱或密码错误')

    return this.issueSession(user.id)
  }

  async issueSession(userId: string): Promise<LoginResponse> {
    const token = newAccessToken()
    const tokenHash = hashToken(token, this.sessionSecret)
    const sessionId = newId('sess')
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS)

    await this.db.insert(sessions).values({
      id: sessionId,
      userId,
      tokenHash,
      expiresAt,
    })

    await this.redis.set(
      `sess:${tokenHash}`,
      JSON.stringify({ userId, sessionId }),
      'PX',
      SESSION_TTL_MS,
    )

    const me = await this.toMe(userId)
    return { token, user: me }
  }

  async logout(tokenHash: string): Promise<void> {
    await this.db
      .update(sessions)
      .set({ revokedAt: new Date() })
      .where(eq(sessions.tokenHash, tokenHash))
    await this.redis.del(`sess:${tokenHash}`)
  }

  async resolveBearer(token: string | null): Promise<AuthContext> {
    if (!token) throw AppError.unauthorized()
    const tokenHash = hashToken(token, this.sessionSecret)

    const cached = await this.redis.get(`sess:${tokenHash}`)
    let userId: string
    let sessionId: string
    if (cached) {
      const parsed = JSON.parse(cached) as {
        userId: string
        sessionId: string
      }
      userId = parsed.userId
      sessionId = parsed.sessionId
    } else {
      const [row] = await this.db
        .select()
        .from(sessions)
        .where(
          and(
            eq(sessions.tokenHash, tokenHash),
            isNull(sessions.revokedAt),
            gt(sessions.expiresAt, new Date()),
          ),
        )
        .limit(1)
      if (!row) throw AppError.unauthorized()
      userId = row.userId
      sessionId = row.id
      await this.redis.set(
        `sess:${tokenHash}`,
        JSON.stringify({ userId, sessionId }),
        'PX',
        SESSION_TTL_MS,
      )
    }

    const scope = await this.resolveDefaultScope(userId)
    const [user] = await this.db
      .select()
      .from(users)
      .where(eq(users.id, userId))
      .limit(1)
    if (!user) throw AppError.unauthorized()

    return {
      userId,
      orgId: scope.orgId,
      projectId: scope.projectId,
      role: (user.roleGlobal as Me['role']) ?? 'user',
      sessionId,
      tokenHash,
    }
  }

  async updateMe(
    userId: string,
    patch: { displayName?: string; avatarUrl?: string | null },
  ): Promise<Me> {
    const [user] = await this.db
      .select()
      .from(users)
      .where(eq(users.id, userId))
      .limit(1)
    if (!user) throw AppError.notFound('User not found')
    await this.db
      .update(users)
      .set({
        displayName:
          patch.displayName !== undefined
            ? patch.displayName.trim()
            : user.displayName,
        avatarUrl:
          patch.avatarUrl !== undefined ? patch.avatarUrl : user.avatarUrl,
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId))
    return this.toMe(userId)
  }

  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
  ): Promise<void> {
    assertAccountPassword(currentPassword ?? '')
    assertAccountPassword(newPassword ?? '')
    if (!newPassword || newPassword.length < 8) {
      throw AppError.validation('new password must be at least 8 characters')
    }
    const [user] = await this.db
      .select()
      .from(users)
      .where(eq(users.id, userId))
      .limit(1)
    if (!user) throw AppError.notFound('User not found')
    const ok = await argon2.verify(user.passwordHash, currentPassword)
    if (!ok) throw AppError.forbidden('Current password incorrect')
    const passwordHash = await hashPassword(newPassword)
    await this.db
      .update(users)
      .set({ passwordHash, updatedAt: new Date() })
      .where(eq(users.id, userId))
  }

  /** Admin reset — no current-password check. */
  async adminResetPassword(userId: string, newPassword: string): Promise<void> {
    assertAccountPassword(newPassword ?? '')
    if (!newPassword || newPassword.length < 8) {
      throw AppError.validation('new password must be at least 8 characters')
    }
    const [user] = await this.db
      .select()
      .from(users)
      .where(eq(users.id, userId))
      .limit(1)
    if (!user) throw AppError.notFound('User not found')
    const passwordHash = await hashPassword(newPassword)
    await this.db
      .update(users)
      .set({ passwordHash, updatedAt: new Date() })
      .where(eq(users.id, userId))
  }

  async setAccountStatus(
    actorUserId: string,
    targetUserId: string,
    status: 'active' | 'suspended',
  ): Promise<AdminUserRow> {
    if (status !== 'active' && status !== 'suspended') {
      throw AppError.validation('status invalid')
    }
    if (status === 'suspended' && actorUserId === targetUserId) {
      throw AppError.validation('Cannot suspend the signed-in account')
    }
    const [user] = await this.db
      .select()
      .from(users)
      .where(eq(users.id, targetUserId))
      .limit(1)
    if (!user) throw AppError.notFound('User not found')
    await this.db
      .update(users)
      .set({ accountStatus: status, updatedAt: new Date() })
      .where(eq(users.id, targetUserId))
    return this.toAdminUser(targetUserId)
  }

  async toAdminUser(userId: string): Promise<AdminUserRow> {
    const [user] = await this.db
      .select()
      .from(users)
      .where(eq(users.id, userId))
      .limit(1)
    if (!user) throw AppError.notFound('User not found')
    const status =
      user.accountStatus === 'suspended' ? 'suspended' : 'active'
    try {
      const me = await this.toMe(userId)
      return { ...me, status }
    } catch {
      // Orphan (no org membership) still surfaces account_status as-is.
      return {
        id: user.id,
        displayName: user.displayName,
        email: user.email,
        avatarUrl: user.avatarUrl,
        phoneMasked: user.phoneMasked,
        phoneBound: user.phoneBound,
        role: (user.roleGlobal as Me['role']) ?? 'user',
        pointsBalance: 0,
        planName: '—',
        planExpiresAt: new Date(0).toISOString(),
        concurrencyImage: 0,
        concurrencyVideo: 0,
        createdAt: user.createdAt.toISOString(),
        status,
      }
    }
  }

  async bindPhone(
    userId: string,
    phone: string,
    code: string,
  ): Promise<Me> {
    if (code !== '123456') throw AppError.validation('Invalid verification code')
    const digits = phone.replace(/\D/g, '')
    if (digits.length < 8) throw AppError.validation('Invalid phone')
    const masked = `${digits.slice(0, 3)}****${digits.slice(-4)}`
    await this.db
      .update(users)
      .set({
        phoneMasked: masked,
        phoneBound: true,
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId))
    return this.toMe(userId)
  }

  async toMe(userId: string): Promise<Me> {
    const [user] = await this.db
      .select()
      .from(users)
      .where(eq(users.id, userId))
      .limit(1)
    if (!user) throw AppError.notFound('User not found')

    const scope = await this.resolveDefaultScope(userId)
    const [org] = await this.db
      .select()
      .from(organizations)
      .where(eq(organizations.id, scope.orgId))
      .limit(1)
    const [wallet] = await this.db
      .select()
      .from(wallets)
      .where(eq(wallets.orgId, scope.orgId))
      .limit(1)

    return {
      id: user.id,
      displayName: user.displayName,
      email: user.email,
      avatarUrl: user.avatarUrl,
      phoneMasked: user.phoneMasked,
      phoneBound: user.phoneBound,
      role: (user.roleGlobal as Me['role']) ?? 'user',
      pointsBalance: wallet?.pointsBalance ?? 0,
      planName: org?.planName ?? 'Trial',
      planExpiresAt:
        org?.planExpiresAt?.toISOString() ??
        new Date(Date.now() + 365 * 86400000).toISOString(),
      concurrencyImage: org?.concurrencyImage ?? 4,
      concurrencyVideo: org?.concurrencyVideo ?? 2,
      createdAt: user.createdAt.toISOString(),
    }
  }

  async resolveDefaultScope(
    userId: string,
  ): Promise<{ orgId: string; projectId: string }> {
    const [m] = await this.db
      .select()
      .from(memberships)
      .where(
        and(eq(memberships.userId, userId), eq(memberships.status, 'active')),
      )
      .limit(1)
    if (!m) throw AppError.forbidden('No organization membership')

    if (m.projectId) {
      return { orgId: m.orgId, projectId: m.projectId }
    }

    const [proj] = await this.db
      .select()
      .from(projects)
      .where(eq(projects.orgId, m.orgId))
      .limit(1)
    if (!proj) throw AppError.forbidden('No default project')
    return { orgId: m.orgId, projectId: proj.id }
  }
}

export async function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, { type: argon2.argon2id })
}
