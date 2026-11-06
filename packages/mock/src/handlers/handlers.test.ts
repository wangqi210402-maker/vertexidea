import { describe, expect, it } from 'vitest'
import {
  ApiPath,
  AuthHeader,
  VertexErrorCode,
  bearerAuthorization,
  buildAuthHeaders,
  isApiError,
  isApiSuccess,
  type AdminOverview,
  type ApiResponse,
  type LoginResponse,
  type MarkNotificationsReadResult,
  type Me,
  type Page,
  type WorkbenchSummary,
} from '@vertexidea/shared'
import { MockCredentials, MockToken } from '../auth/tokens.js'

const ORIGIN = 'http://localhost'

async function api<T>(
  path: string,
  init: RequestInit = {},
): Promise<{ status: number; body: ApiResponse<T> }> {
  const res = await fetch(`${ORIGIN}${path}`, init)
  const body = (await res.json()) as ApiResponse<T>
  return { status: res.status, body }
}

describe('mock auth failures', () => {
  it('GET /me without Bearer → 401 VERTEX_UNAUTHORIZED', async () => {
    const { status, body } = await api<Me>(ApiPath.me)
    expect(status).toBe(401)
    expect(isApiError(body)).toBe(true)
    if (isApiError(body)) {
      expect(body.error.code).toBe(VertexErrorCode.UNAUTHORIZED)
    }
  })

  it('GET /workbench/summary with invalid token → 401', async () => {
    const { status, body } = await api<WorkbenchSummary>(
      ApiPath.workbenchSummary,
      {
        headers: {
          [AuthHeader.Authorization]: bearerAuthorization('not-a-real-token'),
        },
      },
    )
    expect(status).toBe(401)
    expect(isApiError(body)).toBe(true)
    if (isApiError(body)) {
      expect(body.error.code).toBe(VertexErrorCode.UNAUTHORIZED)
    }
  })

  it('POST /jobs with forbidden token → 403 VERTEX_FORBIDDEN', async () => {
    const { status, body } = await api(ApiPath.jobs, {
      method: 'POST',
      headers: buildAuthHeaders(MockToken.Forbidden, {
        idempotencyKey: 'idem-forbidden-1',
        contentType: 'application/json',
      }),
      body: JSON.stringify({
        module: 'imagegen',
        feature: 'creative',
        input: {},
      }),
    })
    expect(status).toBe(403)
    expect(isApiError(body)).toBe(true)
    if (isApiError(body)) {
      expect(body.error.code).toBe(VertexErrorCode.FORBIDDEN)
    }
  })
})

describe('workbench summary happy path', () => {
  it('GET /workbench/summary returns assembled payload', async () => {
    const { status, body } = await api<WorkbenchSummary>(
      ApiPath.workbenchSummary,
      {
        headers: buildAuthHeaders(MockToken.User),
      },
    )

    expect(status).toBe(200)
    expect(isApiSuccess(body)).toBe(true)
    if (!isApiSuccess(body)) return

    const summary = body.data
    expect(summary.heroTitle).toBe('工作台')
    expect(summary.greeting).toContain('演示用户')
    expect(summary.stats.length).toBeGreaterThan(0)
    expect(summary.notifications.length).toBeGreaterThan(0)
    expect(summary.unreadNotificationCount).toBeGreaterThan(0)
    expect(summary.activeJobs.length).toBeGreaterThan(0)
    expect(
      summary.activeJobs.every((j) =>
        ['queued', 'running', 'partial'].includes(j.status),
      ),
    ).toBe(true)
    expect(summary.recentGenerations.length).toBeGreaterThan(0)
    expect(summary.capabilities.length).toBeGreaterThan(0)
    expect(summary.primaryCta.href).toBe('/imagegen/creative')
  })

  it('GET /me returns demo user profile', async () => {
    const { status, body } = await api<Me>(ApiPath.me, {
      headers: buildAuthHeaders(MockToken.User),
    })
    expect(status).toBe(200)
    expect(isApiSuccess(body)).toBe(true)
    if (isApiSuccess(body)) {
      expect(body.data.id).toBe('user_demo')
      expect(body.data.pointsBalance).toBe(1200)
      expect(body.data).not.toHaveProperty('passwordHash')
    }
  })
})

describe('notifications + jobs writes', () => {
  it('marks notifications read with Idempotency-Key', async () => {
    const { status, body } = await api<MarkNotificationsReadResult>(
      ApiPath.notifications,
      {
        method: 'POST',
        headers: buildAuthHeaders(MockToken.User, {
          idempotencyKey: 'idem-ntf-all-1',
          contentType: 'application/json',
        }),
        body: JSON.stringify({ all: true }),
      },
    )
    expect(status).toBe(200)
    expect(isApiSuccess(body)).toBe(true)
    if (isApiSuccess(body)) {
      expect(body.data.unreadCount).toBe(0)
      expect(body.data.updatedIds.length).toBeGreaterThan(0)
    }
  })

  it('creates a job and lists it', async () => {
    const create = await api(ApiPath.jobs, {
      method: 'POST',
      headers: buildAuthHeaders(MockToken.User, {
        idempotencyKey: 'idem-job-1',
        contentType: 'application/json',
      }),
      body: JSON.stringify({
        module: 'imagegen',
        feature: 'creative',
        input: { prompt: 'test shoe' },
      }),
    })
    expect(create.status).toBe(200)
    expect(isApiSuccess(create.body)).toBe(true)
    if (!isApiSuccess(create.body)) return

    const job = create.body.data as { id: string; status: string }
    expect(job.status).toBe('queued')

    const list = await api<Page<{ id: string }>>(ApiPath.jobs, {
      headers: buildAuthHeaders(MockToken.User),
    })
    expect(list.status).toBe(200)
    expect(isApiSuccess(list.body)).toBe(true)
    if (isApiSuccess(list.body)) {
      expect(list.body.data.items.some((j) => j.id === job.id)).toBe(true)
    }
  })

  it('lists products stub page', async () => {
    const { status, body } = await api<Page<{ id: string }>>(ApiPath.products, {
      headers: buildAuthHeaders(MockToken.User),
    })
    expect(status).toBe(200)
    expect(isApiSuccess(body)).toBe(true)
    if (isApiSuccess(body)) {
      expect(body.data.total).toBeGreaterThan(0)
    }
  })
})

describe('auth login + admin', () => {
  it('POST /auth/login returns token + user', async () => {
    const { status, body } = await api<LoginResponse>(ApiPath.authLogin, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: MockCredentials.User.email,
        password: MockCredentials.User.password,
      }),
    })
    expect(status).toBe(200)
    expect(isApiSuccess(body)).toBe(true)
    if (isApiSuccess(body)) {
      expect(body.data.token).toBe(MockToken.User)
      expect(body.data.user.id).toBe('user_demo')
      expect(body.data.user.phoneBound).toBe(false)
    }
  })

  it('POST /auth/login wrong password → 401', async () => {
    const { status, body } = await api(ApiPath.authLogin, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: MockCredentials.User.email,
        password: 'wrong-password',
      }),
    })
    expect(status).toBe(401)
    expect(isApiError(body)).toBe(true)
  })

  it('admin overview requires admin token', async () => {
    const denied = await api(ApiPath.adminOverview, {
      headers: buildAuthHeaders(MockToken.User),
    })
    expect(denied.status).toBe(403)

    const { status, body } = await api<AdminOverview>(ApiPath.adminOverview, {
      headers: buildAuthHeaders(MockToken.Admin),
    })
    expect(status).toBe(200)
    expect(isApiSuccess(body)).toBe(true)
    if (isApiSuccess(body)) {
      expect(body.data.userCount).toBeGreaterThan(0)
      expect(body.data.pendingTemplateCount).toBeGreaterThan(0)
    }
  })
})
