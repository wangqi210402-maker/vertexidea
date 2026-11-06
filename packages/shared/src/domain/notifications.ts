export type NotificationKind =
  | 'job'
  | 'system'
  | 'billing'
  | 'product'
  | 'other'

export type Notification = {
  id: string
  kind: NotificationKind
  title: string
  body: string
  read: boolean
  createdAt: string
  href?: string | null
  jobId?: string | null
}

export type MarkNotificationsReadRequest = {
  ids?: string[]
  /** When true, mark all unread for the authenticated user. */
  all?: boolean
}

export type MarkNotificationsReadResult = {
  updatedIds: string[]
  unreadCount: number
}
