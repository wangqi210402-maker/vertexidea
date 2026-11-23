import * as argon2 from 'argon2'
import { eq, and, isNull, gt, sql } from 'drizzle-orm'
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
  imagegenShortcutsFromStored,
  imagegenShortcutsToStored,
  isExportImageFormat,
  cnMobileNational,
  maskCnMobile,
  normalizeCnMobile,
  parseImagegenShortcutIds,
  type AdminUserRow,
  type ExportImageFormat,
  type ImagegenShortcutFeatureId,
  type Me,
  type LoginResponse,
  type ReplicaSession,
} from '@vertexidea/shared'
import type { Db } from '../../infra/pg.js'
import { hashToken, newAccessToken, newId } from '../../infra/ids.js'
import { loadAdminReferralFacts } from '../referral/referral-service.js'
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

/** Same login box accepts a mainland phone or a bound email. */
function normalizeLoginEmail(value: string): string | null {
  const email = value.trim().toLowerCase()
  if (email.length > 320 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return null
  }
  return email
}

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

  async login(account: string, password: string): Promise<LoginResponse> {
    assertAccountPassword(password)
    const phoneE164 = normalizeCnMobile(account)
    if (phoneE164) {
      const [user] = await this.db
        .select()
        .from(users)
        .where(eq(users.phoneE164, phoneE164))
        .limit(1)
      if (!user) throw AppError.unauthorized('手机号或密码错误')
      if (user.accountStatus === 'suspended') {
        throw AppError.forbidden('账号已停用')
      }
      const ok = await argon2.verify(user.passwordHash, password)
      if (!ok) throw AppError.unauthorized('手机号或密码错误')
      return this.issueSession(user.id)
    }

    const email = normalizeLoginEmail(account)
    if (!email) throw AppError.unauthorized('手机号或密码错误')
    const [user] = await this.db
      .select()
      .from(users)
      .where(sql`lower(${users.email}) = ${email}`)
      .limit(1)
    if (!user) throw AppError.unauthorized('手机号或密码错误')
    if (user.accountStatus === 'suspended') {
      throw AppError.forbidden('账号已停用')
    }
    const ok = await argon2.verify(user.passwordHash, password)
    if (!ok) throw AppError.unauthorized('手机号或密码错误')
    return this.issueSession(user.id)
  }

  /** Drop live sessions. Pass the current token hash to keep that browser signed in. */
  async revokeUserSessions(
    userId: string,
    exceptTokenHash?: string,
  ): Promise<void> {
    const rows = await this.db
      .select({ id: sessions.id, tokenHash: sessions.tokenHash })
      .from(sessions)
      .where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt)))
    const now = new Date()
    for (const row of rows) {
      if (exceptTokenHash && row.tokenHash === exceptTokenHash) continue
      await this.db
        .update(sessions)
        .set({ revokedAt: now })
        .where(eq(sessions.id, row.id))
      await this.redis.del(`sess:${row.tokenHash}`)
    }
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
    patch: {
      displayName?: string
      avatarUrl?: string | null
      exportImageFormat?: ExportImageFormat
      imagegenShortcutIds?: ImagegenShortcutFeatureId[]
    },
  ): Promise<Me> {
    const [user] = await this.db
      .select()
      .from(users)
      .where(eq(users.id, userId))
      .limit(1)
    if (!user) throw AppError.notFound('用户不存在')
    if (
      patch.exportImageFormat !== undefined &&
      !isExportImageFormat(patch.exportImageFormat)
    ) {
      throw AppError.validation('导出图片格式无效')
    }
    let imagegenShortcutIds = user.imagegenShortcutIds
    if (patch.imagegenShortcutIds !== undefined) {
      const parsed = parseImagegenShortcutIds(patch.imagegenShortcutIds)
      if (!parsed) throw AppError.validation('生图快捷栏顺序无效')
      imagegenShortcutIds = imagegenShortcutsToStored(parsed)
    }
    await this.db
      .update(users)
      .set({
        displayName:
          patch.displayName !== undefined
            ? patch.displayName.trim()
            : user.displayName,
        avatarUrl:
          patch.avatarUrl !== undefined ? patch.avatarUrl : user.avatarUrl,
        exportImageFormat:
          patch.exportImageFormat !== undefined
            ? patch.exportImageFormat
            : user.exportImageFormat,
        imagegenShortcutIds,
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
      throw AppError.validation('新密码至少 8 位')
    }
    const [user] = await this.db
      .select()
      .from(users)
      .where(eq(users.id, userId))
      .limit(1)
    if (!user) throw AppError.notFound('用户不存在')
    const ok = await argon2.verify(user.passwordHash, currentPassword)
    if (!ok) throw AppError.forbidden('当前密码不正确')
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
      throw AppError.validation('新密码至少 8 位')
    }
    const [user] = await this.db
      .select()
      .from(users)
      .where(eq(users.id, userId))
      .limit(1)
    if (!user) throw AppError.notFound('用户不存在')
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
      throw AppError.validation('状态无效')
    }
    if (status === 'suspended' && actorUserId === targetUserId) {
      throw AppError.validation('不能停用当前登录账号')
    }
    const [user] = await this.db
      .select()
      .from(users)
      .where(eq(users.id, targetUserId))
      .limit(1)
    if (!user) throw AppError.notFound('用户不存在')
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
    if (!user) throw AppError.notFound('用户不存在')
    const status =
      user.accountStatus === 'suspended' ? 'suspended' : 'active'
    const phone = user.phoneE164 ? cnMobileNational(user.phoneE164) : null
    const referral = await loadAdminReferralFacts(this.db, user)
    try {
      const me = await this.toMe(userId)
      return { ...me, status, phone, ...referral }
    } catch {
      // Orphan (no org membership) still surfaces account_status as-is.
      return {
        id: user.id,
        displayName: user.displayName,
        email: user.email,
        avatarUrl: user.avatarUrl,
        phoneMasked: user.phoneMasked,
        phoneBound: user.phoneBound,
        phone,
        role: (user.roleGlobal as Me['role']) ?? 'user',
        pointsBalance: 0,
        planName: '—',
        planExpiresAt: new Date(0).toISOString(),
        concurrencyImage: 0,
        concurrencyVideo: 0,
        exportImageFormat: normalizeExportImageFormat(user.exportImageFormat),
        imagegenShortcutIds: imagegenShortcutsFromStored(
          user.imagegenShortcutIds,
        ),
        createdAt: user.createdAt.toISOString(),
        status,
        ...referral,
      }
    }
  }

  async setPhone(userId: string, phoneE164: string): Promise<Me> {
    const [existing] = await this.db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1)
    if (!existing) throw AppError.notFound('用户不存在')
    await this.db
      .update(users)
      .set({
        phoneE164,
        phoneMasked: maskCnMobile(phoneE164),
        phoneBound: true,
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId))
    return this.toMe(userId)
  }

  async setEmail(userId: string, email: string): Promise<Me> {
    const [existing] = await this.db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1)
    if (!existing) throw AppError.notFound('用户不存在')
    await this.db
      .update(users)
      .set({ email, updatedAt: new Date() })
      .where(eq(users.id, userId))
    return this.toMe(userId)
  }

  async toReplicaSession(auth: AuthContext): Promise<ReplicaSession> {
    const me = await this.toMe(auth.userId)
    return {
      userId: auth.userId,
      orgId: auth.orgId,
      projectId: auth.projectId,
      displayName: me.displayName,
      avatarUrl: me.avatarUrl ?? null,
      phoneMasked: me.phoneMasked ?? null,
      email: me.email ?? null,
      planName: me.planName,
      pointsBalance: me.pointsBalance,
    }
  }

  async toMe(userId: string): Promise<Me> {
    const [user] = await this.db
      .select()
      .from(users)
      .where(eq(users.id, userId))
      .limit(1)
    if (!user) throw AppError.notFound('用户不存在')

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
      exportImageFormat: normalizeExportImageFormat(user.exportImageFormat),
      imagegenShortcutIds: imagegenShortcutsFromStored(user.imagegenShortcutIds),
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
    if (!m) throw AppError.forbidden('未加入组织')

    if (m.projectId) {
      return { orgId: m.orgId, projectId: m.projectId }
    }

    const [proj] = await this.db
      .select()
      .from(projects)
      .where(eq(projects.orgId, m.orgId))
      .limit(1)
    if (!proj) throw AppError.forbidden('未设置默认项目')
    return { orgId: m.orgId, projectId: proj.id }
  }
}

function normalizeExportImageFormat(value: string | null | undefined): ExportImageFormat {
  return isExportImageFormat(value) ? value : 'jpg'
}

export async function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, { type: argon2.argon2id })
}
