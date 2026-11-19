import { describe, expect, it } from 'vitest'
import type { ObjectStorePort } from '../../infra/object-store.js'
import {
  UPSTREAM_OBJECT_URL_TTL_SEC,
  freshenJobInput,
} from './upstream-object-url.js'

const scope = { orgId: 'org_a', projectId: 'proj_a' }

function store() {
  const signed: string[] = []
  const objects = {
    ownObjectKey(url: string): string | null {
      try {
        const parsed = new URL(url)
        if (parsed.host !== 'dd.sghl.top') return null
        const path = decodeURIComponent(parsed.pathname.replace(/^\/+/, ''))
        if (!path || path.includes('..')) return null
        return path
      } catch {
        return null
      }
    },
    async getSignedUrl(key: string, expiresInSec?: number): Promise<string> {
      signed.push(`${key}|${expiresInSec}`)
      return `https://dd.sghl.top/${key}?fresh=1`
    },
  } as ObjectStorePort
  return { objects, signed }
}

describe('freshenJobInput', () => {
  it('signs the object key and leaves the stored url in place on the original', async () => {
    const { objects, signed } = store()
    const input = {
      effectImageUrls: [
        'https://dd.sghl.top/org_a/proj_a/effect.jpg?X-Amz-Expires=900',
      ],
      effectImageObjectKeys: ['org_a/proj_a/effect.jpg'],
      prompt: 'see https://dd.sghl.top/org_a/proj_a/effect.jpg',
    }
    const before = JSON.stringify(input)
    const next = await freshenJobInput(objects, input, scope)
    expect(input.effectImageUrls[0]).toContain('X-Amz-Expires=900')
    expect(JSON.stringify(input)).toBe(before)
    expect(next).toMatchObject({
      effectImageUrls: ['https://dd.sghl.top/org_a/proj_a/effect.jpg?fresh=1'],
      prompt: input.prompt,
    })
    expect(signed).toEqual([
      `org_a/proj_a/effect.jpg|${UPSTREAM_OBJECT_URL_TTL_SEC}`,
    ])
  })

  it('re-signs an own-host url when the aligned key is empty', async () => {
    const { objects, signed } = store()
    const next = await freshenJobInput(
      objects,
      {
        imageUrls: [
          'https://dd.sghl.top/org_a/proj_a/a.jpg?X-Amz-Date=old',
          'https://dd.sghl.top/aicgy/image/shoe.jpg',
        ],
        imageObjectKeys: [null, ''],
      },
      scope,
    )
    expect(next).toMatchObject({
      imageUrls: [
        'https://dd.sghl.top/org_a/proj_a/a.jpg?fresh=1',
        'https://dd.sghl.top/aicgy/image/shoe.jpg?fresh=1',
      ],
    })
    expect(signed).toEqual([
      `org_a/proj_a/a.jpg|${UPSTREAM_OBJECT_URL_TTL_SEC}`,
      `aicgy/image/shoe.jpg|${UPSTREAM_OBJECT_URL_TTL_SEC}`,
    ])
  })

  it('signs catalog, template, and shared library portrait keys', async () => {
    const { objects, signed } = store()
    const next = await freshenJobInput(
      objects,
      {
        refImageUrls: [
          'https://cdn.example/stale',
          'https://cdn.example/portrait',
        ],
        refImageObjectKeys: [
          'templates/video/v1.jpg',
          `system/library/models/lbm_${'c'.repeat(24)}/identity.jpg`,
        ],
      },
      scope,
    )
    expect(next).toMatchObject({
      refImageUrls: [
        'https://dd.sghl.top/templates/video/v1.jpg?fresh=1',
        `https://dd.sghl.top/system/library/models/lbm_${'c'.repeat(24)}/identity.jpg?fresh=1`,
      ],
    })
    expect(signed).toEqual([
      `templates/video/v1.jpg|${UPSTREAM_OBJECT_URL_TTL_SEC}`,
      `system/library/models/lbm_${'c'.repeat(24)}/identity.jpg|${UPSTREAM_OBJECT_URL_TTL_SEC}`,
    ])
  })

  it('does not sign keys outside the shared library prefix', async () => {
    const { objects, signed } = store()
    const url = 'https://cdn.example/keep.jpg'
    const next = await freshenJobInput(
      objects,
      {
        imageUrls: [url],
        imageObjectKeys: ['system/secrets/key.jpg'],
      },
      scope,
    )
    expect(next).toMatchObject({ imageUrls: [url] })
    expect(signed).toEqual([])
  })

  it('keeps another tenant, an external url, data and asset urls', async () => {
    const { objects, signed } = store()
    const input = {
      productImageUrls: [
        'https://dd.sghl.top/org_b/proj_b/secret.jpg',
        'https://cdn.example/shoe.jpg',
        'data:image/png;base64,aaaa',
        'asset://avatar/1',
      ],
      modelImageUrl: 'https://dd.sghl.top/org_b/proj_b/face.jpg?X-Amz-Signature=x',
      modelImageObjectKey: 'org_b/proj_b/face.jpg',
      nested: { url: 'https://dd.sghl.top/org_a/../x.jpg' },
    }
    const next = await freshenJobInput(objects, input, scope)
    expect(next).toEqual(input)
    expect(signed).toEqual([])
  })

  it('does not fall back to the url when the explicit key is out of scope', async () => {
    const { objects, signed } = store()
    const url = 'https://dd.sghl.top/org_a/proj_a/ok.jpg'
    const next = await freshenJobInput(
      objects,
      {
        effectImageUrls: [url],
        effectImageObjectKeys: ['org_b/proj_b/other.jpg'],
      },
      scope,
    )
    expect(next).toMatchObject({ effectImageUrls: [url] })
    expect(signed).toEqual([])
  })

  it('rejects a key that climbs out of the tenant prefix', async () => {
    const { objects, signed } = store()
    const url = 'https://cdn.example/keep.jpg'
    const next = await freshenJobInput(
      objects,
      {
        imageUrls: [url],
        imageObjectKeys: ['org_a/proj_a/../../secret.jpg'],
      },
      scope,
    )
    expect(next).toMatchObject({ imageUrls: [url] })
    expect(signed).toEqual([])
  })
})
