import { canSignObjectKey, storedMediaObjectKey } from './object-key-access.js'

type Scope = { orgId: string; projectId: string }

/**
 * Replace stored media URLs with a fresh signature for this job's tenant.
 * Keys outside that tenant, and strings that are not object-store URLs, stay as stored.
 */
export async function refreshStoredMediaUrls(
  value: unknown,
  scope: Scope,
  sign: (objectKey: string) => Promise<string>,
): Promise<unknown> {
  const signed = new Map<string, Promise<string>>()
  const fresh = (key: string) => {
    let pending = signed.get(key)
    if (!pending) {
      pending = sign(key)
      signed.set(key, pending)
    }
    return pending
  }
  return walk(value, scope, fresh)
}

async function walk(
  value: unknown,
  scope: Scope,
  sign: (objectKey: string) => Promise<string>,
): Promise<unknown> {
  if (typeof value === 'string') {
    const key = storedMediaObjectKey(value)
    if (!key || !canSignObjectKey(key, scope)) return value
    try {
      return await sign(key)
    } catch {
      return value
    }
  }
  if (Array.isArray(value)) {
    const next = []
    for (const item of value) next.push(await walk(item, scope, sign))
    return next
  }
  if (!value || typeof value !== 'object') return value
  const next: Record<string, unknown> = {}
  for (const [key, item] of Object.entries(value)) {
    next[key] = await walk(item, scope, sign)
  }
  return next
}
