import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { computePosterSize } from './video-poster.js'
import { IMAGE_PREVIEW_ERROR, createImagePreview } from './image-preview.js'

describe('image-preview', () => {
  it('createImagePreview rejects outside browser', async () => {
    await assert.rejects(
      () =>
        createImagePreview(
          new File([new Uint8Array([1, 2, 3])], 'a.jpg', {
            type: 'image/jpeg',
          }),
        ),
      (err: unknown) => {
        assert.ok(err instanceof Error)
        assert.equal(err.message, IMAGE_PREVIEW_ERROR)
        return true
      },
    )
  })

  it('preview target size matches MEDIA_THUMB_MAX_EDGE clamp', () => {
    assert.deepEqual(computePosterSize(4000, 3000, 512), {
      width: 512,
      height: 384,
    })
  })
})
