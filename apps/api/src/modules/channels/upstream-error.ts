const DETAIL_MAX = 300

/**
 * Short human sentence from an upstream error body.
 * URLs are dropped so a signed object address never lands in the job text.
 */
export function upstreamErrorDetail(
  body: string,
  limit = DETAIL_MAX,
): string | null {
  const trimmed = body.trim()
  if (!trimmed) return null
  let message = trimmed
  try {
    const json = JSON.parse(trimmed) as {
      error?: { message?: unknown }
      message?: unknown
    }
    const nested =
      json.error && typeof json.error === 'object' ? json.error.message : undefined
    if (typeof nested === 'string' && nested.trim()) message = nested
    else if (typeof json.message === 'string' && json.message.trim()) {
      message = json.message
    }
  } catch {
    /* plain text */
  }
  message = message.replace(/https?:\/\/\S+/gi, '').replace(/\s+/g, ' ').trim()
  if (!message) return null
  return message.slice(0, limit)
}
