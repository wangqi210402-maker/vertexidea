import { eq, and, desc, isNull } from 'drizzle-orm'
import { jobs, notifications } from '@vertexidea/db'
import {
  jobCardTitle,
  type Job,
  type Notification,
  type WorkbenchSummary,
} from '@vertexidea/shared'
import { buildWorkbenchSummary } from '@vertexidea/shared/algo/server'
import type { Db } from '../../infra/pg.js'
import { HotResource, type ReadCache } from '../../infra/read-cache.js'
import { AppError } from '../../http/errors.js'
import type { AuthContext } from '../identity/auth-service.js'
import type { AuthService } from '../identity/auth-service.js'
import type { JobService } from '../jobs/job-service.js'

export class WorkbenchService {
  constructor(
    private readonly db: Db,
    private readonly auth: AuthService,
    private readonly jobs: JobService,
    private readonly hot: ReadCache,
    private readonly signedTtlSec: number,
  ) {}

  async summary(auth: AuthContext): Promise<WorkbenchSummary> {
    const summary = await this.hot.read({
      orgId: auth.orgId,
      projectId: auth.projectId,
      userId: auth.userId,
      resource: HotResource.workbench,
      variant: { op: 'summary' },
      signedTtlSec: this.signedTtlSec,
      load: () => this.summaryCold(auth),
    })
    if (summary.activeJobs.length === 0) return summary
    return {
      ...summary,
      activeJobs: await this.jobs.overlayLive(summary.activeJobs),
    }
  }

  private async summaryCold(auth: AuthContext): Promise<WorkbenchSummary> {
    const me = await this.auth.toMe(auth.userId)

    const jobRows = await this.db
      .select()
      .from(jobs)
      .where(
        and(
          eq(jobs.orgId, auth.orgId),
          eq(jobs.projectId, auth.projectId),
          isNull(jobs.parentId),
        ),
      )
      .orderBy(desc(jobs.createdAt))
      .limit(50)

    const jobDtos: Job[] = []
    for (const row of jobRows) {
      const job = await this.jobs.loadJobUncached(auth, row.id)
      if (!job) throw AppError.notFound('Job not found')
      jobDtos.push(job)
    }

    const ntfRows = await this.db
      .select()
      .from(notifications)
      .where(
        and(
          eq(notifications.orgId, auth.orgId),
          eq(notifications.userId, auth.userId),
        ),
      )
      .orderBy(desc(notifications.createdAt))
      .limit(20)

    const ntfs: Notification[] = ntfRows.map((r) => ({
      id: r.id,
      kind: r.kind as Notification['kind'],
      title: r.title,
      body: r.body,
      read: r.read,
      createdAt: r.createdAt.toISOString(),
      href: r.href,
      jobId: r.jobId,
    }))

    const active = jobDtos.filter((j) =>
      ['queued', 'running', 'partial'].includes(j.status),
    )
    const recent = jobDtos
      .filter((j) => j.status === 'succeeded')
      .slice(0, 8)
      .map((j) => ({
        id: `recent_${j.id}`,
        title: jobCardTitle({
          module: j.module,
          feature: j.feature,
          input: j.input,
        }),
        kind:
          j.module === 'videogen'
            ? ('video' as const)
            : j.outputs[0]?.kind === 'video'
              ? ('video' as const)
              : ('image' as const),
        thumbUrl:
          j.outputs[0]?.thumbUrl ?? j.outputs[0]?.url ?? null,
        createdAt: j.createdAt,
        jobId: j.id,
        href: `/jobs`,
      }))

    return buildWorkbenchSummary({
      displayName: me.displayName,
      capabilities: [
        {
          id: 'cap_image',
          title: '图像生成',
          description: '文生图 / 商品图',
          moduleId: 'imagegen',
          href: '/imagegen',
          status: 'live',
        },
        {
          id: 'cap_video',
          title: '视频生成',
          description: '短视频成片',
          moduleId: 'videogen',
          href: '/videogen',
          status: 'live',
        },
        {
          id: 'cap_library',
          title: '资产库',
          description: '模特成套与服装参考',
          moduleId: 'library',
          href: '/library',
          status: 'live',
        },
        {
          id: 'cap_assets',
          title: '素材库',
          description: '图片与视频素材',
          moduleId: 'assets',
          href: '/assets',
          status: 'live',
        },
      ],
      stats: [
        {
          id: 'stat_points',
          label: '积分余额',
          value: me.pointsBalance,
        },
        {
          id: 'stat_active_jobs',
          label: '进行中任务',
          value: active.length,
        },
      ],
      notifications: ntfs,
      jobs: jobDtos,
      recentGenerations: recent,
      guides: [
        {
          id: 'guide_start',
          title: '从工作台开始',
          body: '创建任务后可在任务页与 SSE 中查看进度。',
          href: '/jobs',
        },
      ],
    })
  }
}
