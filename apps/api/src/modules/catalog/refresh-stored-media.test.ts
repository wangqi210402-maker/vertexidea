import { describe, expect, it } from 'vitest'
import { refreshStoredMediaUrls } from './refresh-stored-media.js'

const scope = { orgId: 'org_demo', projectId: 'proj_demo' }

describe('refreshStoredMediaUrls', () => {
  it('replaces an expired tenant signature and a shared template URL', async () => {
    const input = {
      count: 1,
      shoeImageUrls: [
        'https://dd.sghl.top/org_demo/proj_demo/library/models/m1/identity.jpg?X-Amz-Signature=expired',
      ],
      videoUrl:
        'https://dd.sghl.top/templates/video/V021.mp4?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Signature=expired',
      note: 'keep me',
    }
    const seen: string[] = []
    const next = await refreshStoredMediaUrls(input, scope, async (key) => {
      seen.push(key)
      return `https://cdn.example/${key}?fresh=1`
    })
    expect(seen).toEqual([
      'org_demo/proj_demo/library/models/m1/identity.jpg',
      'templates/video/V021.mp4',
    ])
    expect(next).toEqual({
      count: 1,
      shoeImageUrls: [
        'https://cdn.example/org_demo/proj_demo/library/models/m1/identity.jpg?fresh=1',
      ],
      videoUrl: 'https://cdn.example/templates/video/V021.mp4?fresh=1',
      note: 'keep me',
    })
  })

  it('leaves another tenant and a plain sentence untouched', async () => {
    const input = {
      prompt: 'a light studio photograph',
      refImageUrls: [
        'https://dd.sghl.top/org_other/proj_other/jobs/a.jpg?X-Amz-Signature=x',
      ],
    }
    const next = await refreshStoredMediaUrls(input, scope, async (key) => {
      throw new Error(`should not sign ${key}`)
    })
    expect(next).toEqual(input)
  })
})