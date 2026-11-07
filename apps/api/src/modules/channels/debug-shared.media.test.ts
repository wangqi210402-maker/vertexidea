import { describe, expect, it } from 'vitest'
import { extractMediaUrls, extractTaskId } from './debug-shared.js'

describe('extractMediaUrls', () => {
  it('pulls image urls and b64 from task-shaped payload', () => {
    const urls = extractMediaUrls(
      {
        data: {
          status: 'completed',
          images: [
            { url: 'https://cdn.example/out.png' },
            { b64_json: 'a'.repeat(80) },
          ],
        },
      },
      'image',
    )
    expect(urls).toContain('https://cdn.example/out.png')
    expect(urls.some((u) => u.startsWith('data:image/png;base64,'))).toBe(true)
  })

  it('pulls video urls from nested result', () => {
    const urls = extractMediaUrls(
      {
        data: {
          status: 'success',
          result: { video_url: 'https://cdn.example/clip.mp4' },
        },
      },
      'video',
    )
    expect(urls).toEqual(['https://cdn.example/clip.mp4'])
  })
})

describe('extractTaskId', () => {
  it('reads APIMart submit array task_id', () => {
    expect(
      extractTaskId({ data: [{ task_id: 'task_abc' }] }),
    ).toBe('task_abc')
  })
})
