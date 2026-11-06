import type {
  MarkNotificationsReadResult,
  Notification,
} from '../../domain/notifications.js'

/**
 * Mark notifications read by id list or all unread. Returns updated ids + unread count.
 */
export function markNotificationsRead(
  notifications: readonly Notification[],
  options: { ids?: string[]; all?: boolean } = {},
): { notifications: Notification[]; result: MarkNotificationsReadResult } {
  const markAll = options.all === true
  const idSet = markAll ? null : new Set(options.ids ?? [])

  const updatedIds: string[] = []
  const next = notifications.map((n) => {
    const shouldMark = markAll
      ? !n.read
      : idSet!.has(n.id) && !n.read
    if (!shouldMark) return n
    updatedIds.push(n.id)
    return { ...n, read: true }
  })

  const unreadCount = next.filter((n) => !n.read).length
  return {
    notifications: next,
    result: { updatedIds, unreadCount },
  }
}
