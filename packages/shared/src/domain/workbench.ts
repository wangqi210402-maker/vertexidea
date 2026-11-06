import type { Job } from '../api/job.js'
import type { Notification } from './notifications.js'

export type WorkbenchStat = {
  id: string
  label: string
  value: number
  unit?: string
}

export type WorkbenchCapability = {
  id: string
  title: string
  description: string
  moduleId: string
  featureId?: string
  href: string
  status: 'live' | 'skeleton'
}

export type WorkbenchGuide = {
  id: string
  title: string
  body: string
  href?: string | null
}

export type WorkbenchRecentItem = {
  id: string
  title: string
  kind: 'image' | 'video' | 'other'
  thumbUrl?: string | null
  createdAt: string
  jobId?: string | null
  href?: string | null
}

/** Authoritative workbench payload assembled by server/mock. */
export type WorkbenchSummary = {
  greeting: string
  heroTitle: string
  heroSubtitle: string
  primaryCta: { label: string; href: string }
  capabilities: WorkbenchCapability[]
  stats: WorkbenchStat[]
  notifications: Notification[]
  unreadNotificationCount: number
  activeJobs: Job[]
  recentGenerations: WorkbenchRecentItem[]
  guides: WorkbenchGuide[]
}
