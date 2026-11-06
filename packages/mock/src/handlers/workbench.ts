import { http } from 'msw'
import { ApiPath } from '@vertexidea/shared'
import { buildWorkbenchSummary } from '@vertexidea/shared/algo/server'
import { requireAuth } from '../http/auth-guard.js'
import { mswPath } from '../http/paths.js'
import { jsonSuccess, notFound } from '../http/response.js'
import { mockDb } from '../store/db.js'

export const workbenchHandlers = [
  http.get(mswPath(ApiPath.workbenchSummary), ({ request }) => {
    const auth = requireAuth(request)
    if (!auth.ok) return auth.response

    const user = mockDb.getUser(auth.session.userId)
    if (!user) return notFound('用户不存在')

    const summary = buildWorkbenchSummary({
      displayName: user.displayName,
      capabilities: mockDb.capabilities,
      stats: mockDb.stats,
      notifications: mockDb.notifications,
      jobs: mockDb.jobs,
      recentGenerations: mockDb.recentGenerations,
      guides: mockDb.guides,
      primaryCta: { label: '开始创作', href: '/imagegen/creative' },
      heroTitle: '工作台',
      heroSubtitle: undefined,
    })

    return jsonSuccess(summary)
  }),
]
