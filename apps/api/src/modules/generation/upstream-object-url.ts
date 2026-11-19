import { canSignObjectKey } from '../catalog/object-key-access.js'
import type { ObjectStorePort } from '../../infra/object-store.js'

/** Signed just before an upstream fetch. Longer than the 15-minute browser preview. */
export const UPSTREAM_OBJECT_URL_TTL_SEC = 2 * 60 * 60

export type UpstreamObjectScope = {
  orgId: string
  projectId: string
}

/**
 * Copy of a job input whose reference URLs are freshly signed.
 * Object keys win. A URL on this store is re-signed only when its path
 * is in the same scope as media sign-gets. The original value is not modified
 * and the result is not written back to the job row.
 */
export async function freshenJobInput(
  objects: ObjectStorePort,
  input: unknown,
  scope: UpstreamObjectScope,
): Promise<unknown> {
  return freshenNode(objects, input, scope)
}

async function freshenNode(
  objects: ObjectStorePort,
  value: unknown,
  scope: UpstreamObjectScope,
): Promise<unknown> {
  if (Array.isArray(value)) {
    const out: unknown[] = []
    for (const item of value) {
      out.push(await freshenNode(objects, item, scope))
    }
    return out
  }
  if (!value || typeof value !== 'object') return value

  const src = value as Record<string, unknown>
  const out: Record<string, unknown> = {}
  for (const [key, child] of Object.entries(src)) {
    if (isUrlListField(key) && Array.isArray(child)) {
      const keys = src[urlListToKeyField(key)]
      const next: unknown[] = []
      for (let i = 0; i < child.length; i++) {
        const item = child[i]
        if (typeof item !== 'string') {
          next.push(await freshenNode(objects, item, scope))
          continue
        }
        next.push(await freshenUrl(objects, item, keyAt(keys, i), scope))
      }
      out[key] = next
      continue
    }
    if (isSingleUrlField(key) && typeof child === 'string') {
      const sibling = src[singleUrlToKeyField(key)]
      const explicit = typeof sibling === 'string' ? sibling : null
      out[key] = await freshenUrl(objects, child, explicit, scope)
      continue
    }
    if (isObjectKeyField(key)) {
      out[key] = child
      continue
    }
    out[key] = await freshenNode(objects, child, scope)
  }
  return out
}

function isUrlListField(key: string): boolean {
  return key.endsWith('Urls')
}

function isSingleUrlField(key: string): boolean {
  return key === 'url' || (key.endsWith('Url') && !key.endsWith('Urls'))
}

function isObjectKeyField(key: string): boolean {
  return (
    key === 'objectKey' ||
    key.endsWith('ObjectKey') ||
    key.endsWith('ObjectKeys')
  )
}

function urlListToKeyField(key: string): string {
  return `${key.slice(0, -'Urls'.length)}ObjectKeys`
}

function singleUrlToKeyField(key: string): string {
  if (key === 'url') return 'objectKey'
  return `${key.slice(0, -'Url'.length)}ObjectKey`
}

function keyAt(raw: unknown, index: number): string | null {
  if (!Array.isArray(raw)) return null
  const item = raw[index]
  if (typeof item !== 'string') return null
  const trimmed = item.trim()
  return trimmed || null
}

function leavesUrlAlone(url: string): boolean {
  return (
    url.startsWith('data:') ||
    url.startsWith('asset:') ||
    url.startsWith('blob:')
  )
}

async function freshenUrl(
  objects: ObjectStorePort,
  url: string,
  explicitKey: string | null,
  scope: UpstreamObjectScope,
): Promise<string> {
  const explicit = explicitKey?.trim() ?? ''
  if (explicit) {
    if (!canSignObjectKey(explicit, scope)) return url
    try {
      return await objects.getSignedUrl(explicit, UPSTREAM_OBJECT_URL_TTL_SEC)
    } catch {
      return url
    }
  }
  if (leavesUrlAlone(url)) return url
  const own = objects.ownObjectKey?.(url) ?? null
  if (!own || !canSignObjectKey(own, scope)) return url
  try {
    return await objects.getSignedUrl(own, UPSTREAM_OBJECT_URL_TTL_SEC)
  } catch {
    return url
  }
}
