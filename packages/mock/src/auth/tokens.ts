import type { Me } from '@vertexidea/shared'

/** Well-known mock Bearer tokens for local/dev/test. Never real credentials. */
export const MockToken = {
  /** Standard authenticated user. */
  User: 'vertexidea-mock-user',
  /** Authenticated but write-forbidden (simulates 403). */
  Forbidden: 'vertexidea-mock-forbidden',
  /** Admin role user. */
  Admin: 'vertexidea-mock-admin',
} as const

export type MockTokenValue = (typeof MockToken)[keyof typeof MockToken]

export type MockSession = {
  token: string
  userId: string
  /** When true, authenticated GETs succeed but covered writes return 403. */
  writeForbidden: boolean
}

/** Deterministic mock login accounts — passwords are fixtures, not production secrets. */
export const MockCredentials = {
  User: { email: 'demo@vertexidea.local', password: 'demo1234' },
  Admin: { email: 'admin@vertexidea.local', password: 'admin1234' },
  Forbidden: { email: 'readonly@vertexidea.local', password: 'readonly1234' },
} as const

const SESSIONS: ReadonlyMap<string, MockSession> = new Map([
  [
    MockToken.User,
    { token: MockToken.User, userId: 'user_demo', writeForbidden: false },
  ],
  [
    MockToken.Admin,
    { token: MockToken.Admin, userId: 'user_admin', writeForbidden: false },
  ],
  [
    MockToken.Forbidden,
    {
      token: MockToken.Forbidden,
      userId: 'user_readonly',
      writeForbidden: true,
    },
  ],
])

const EMAIL_TO_TOKEN: ReadonlyMap<string, MockTokenValue> = new Map([
  [MockCredentials.User.email, MockToken.User],
  [MockCredentials.Admin.email, MockToken.Admin],
  [MockCredentials.Forbidden.email, MockToken.Forbidden],
])

const PASSWORDS: ReadonlyMap<string, string> = new Map([
  [MockCredentials.User.email, MockCredentials.User.password],
  [MockCredentials.Admin.email, MockCredentials.Admin.password],
  [MockCredentials.Forbidden.email, MockCredentials.Forbidden.password],
])

/** Mutable password store for change-password UX (reset with mockDb.reset). */
const runtimePasswords = new Map<string, string>(PASSWORDS)

export function resetRuntimePasswords(): void {
  runtimePasswords.clear()
  for (const [email, password] of PASSWORDS) {
    runtimePasswords.set(email, password)
  }
}

export function resolveSession(token: string | null): MockSession | null {
  if (!token) return null
  return SESSIONS.get(token) ?? null
}

export function isKnownMockToken(token: string): token is MockTokenValue {
  return SESSIONS.has(token)
}

export function authenticateCredentials(
  email: string,
  password: string,
): MockSession | null {
  const normalized = email.trim().toLowerCase()
  const expected = runtimePasswords.get(normalized)
  if (!expected || expected !== password) return null
  const token = EMAIL_TO_TOKEN.get(normalized)
  if (!token) return null
  return SESSIONS.get(token) ?? null
}

export function changeRuntimePassword(
  email: string,
  currentPassword: string,
  newPassword: string,
): boolean {
  const normalized = email.trim().toLowerCase()
  const expected = runtimePasswords.get(normalized)
  if (!expected || expected !== currentPassword) return false
  if (newPassword.length < 8) return false
  runtimePasswords.set(normalized, newPassword)
  return true
}

export function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '')
  if (digits.length < 7) return '***'
  return `${digits.slice(0, 3)}****${digits.slice(-4)}`
}

/** Seed Me profiles keyed by userId. */
export function seedUsers(): Record<string, Me> {
  const createdAt = '2026-01-01T00:00:00.000Z'
  return {
    user_demo: {
      id: 'user_demo',
      displayName: '演示用户',
      email: 'demo@vertexidea.local',
      avatarUrl: null,
      phoneMasked: null,
      phoneBound: false,
      role: 'user',
      pointsBalance: 1200,
      planName: '年度企业版',
      planExpiresAt: '2027-11-01',
      concurrencyImage: 4,
      concurrencyVideo: 2,
      createdAt,
    },
    user_admin: {
      id: 'user_admin',
      displayName: '管理员',
      email: 'admin@vertexidea.local',
      avatarUrl: null,
      phoneMasked: '138****0001',
      phoneBound: true,
      role: 'admin',
      pointsBalance: 9999,
      planName: '内部运维',
      planExpiresAt: '2099-12-31',
      concurrencyImage: 16,
      concurrencyVideo: 8,
      createdAt,
    },
    user_readonly: {
      id: 'user_readonly',
      displayName: '只读用户',
      email: 'readonly@vertexidea.local',
      avatarUrl: null,
      phoneMasked: null,
      phoneBound: false,
      role: 'user',
      pointsBalance: 100,
      planName: '体验版',
      planExpiresAt: '2026-12-31',
      concurrencyImage: 1,
      concurrencyVideo: 1,
      createdAt,
    },
  }
}
