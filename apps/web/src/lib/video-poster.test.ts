import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  VIDEO_POSTER_ERROR,
  captureVideoPoster,
  computePosterSize,
  posterFileName,
} from './video-poster.js'

describe('video-poster', () => {
  it('computePosterSize keeps small frames', () => {
    assert.deepEqual(computePosterSize(640, 360, 1280), {
      width: 640,
      height: 360,
    })
  })

  it('computePosterSize scales long edge down', () => {
    assert.deepEqual(computePosterSize(2560, 1440, 1280), {
      width: 1280,
      height: 720,
    })
    assert.deepEqual(computePosterSize(1080, 1920, 1280), {
      width: 720,
      height: 1280,
    })
  })

  it('posterFileName swaps extension', () => {
    assert.equal(posterFileName('clip.mp4', 'image/webp'), 'clip-poster.webp')
    assert.equal(posterFileName('clip.MOV', 'image/jpeg'), 'clip-poster.jpg')
  })

  it('captureVideoPoster rejects outside browser', async () => {
    await assert.rejects(
      () => captureVideoPoster(new File([], 'a.mp4', { type: 'video/mp4' })),
      (err: unknown) => {
        assert.ok(err instanceof Error)
        assert.equal(err.message, VIDEO_POSTER_ERROR)
        return true
      },
    )
  })
})
