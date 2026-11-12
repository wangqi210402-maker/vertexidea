import { describe, expect, it } from 'vitest'
import { resolvePersistedOutputUrls } from './resolve-persisted-output-urls.js'

describe('resolvePersistedOutputUrls', () => {
  it('uses signed objectKey URL when signing succeeds', () => {
    const r = resolvePersistedOutputUrls({
      objectKey: 'org/proj/jobs/j1/out1',
      thumbObjectKey: null,
      signedOriginal: 'https://cdn.example/signed-orig',
      signedThumb: null,
    })
    expect(r.url).toBe('https://cdn.example/signed-orig')
    expect(r.thumbUrl).toBe('https://cdn.example/signed-orig')
  })

  it('does not fall back to upstream when objectKey signing fails', () => {
    const r = resolvePersistedOutputUrls({
      objectKey: 'org/proj/jobs/j1/out1',
      thumbObjectKey: null,
      signedOriginal: undefined,
      signedThumb: null,
    })
    expect(r.url).toBeUndefined()
    expect(r.thumbUrl).toBeUndefined()
  })

  it('falls thumb signing failure back to signed original of the same row', () => {
    const r = resolvePersistedOutputUrls({
      objectKey: 'org/proj/jobs/j1/out1',
      thumbObjectKey: 'org/proj/jobs/j1/out1-thumb',
      signedOriginal: 'https://cdn.example/signed-orig',
      signedThumb: undefined,
    })
    expect(r.url).toBe('https://cdn.example/signed-orig')
    expect(r.thumbUrl).toBe('https://cdn.example/signed-orig')
  })

  it('returns no URL when objectKey is missing (no upstream product preview)', () => {
    const r = resolvePersistedOutputUrls({
      objectKey: null,
      thumbObjectKey: null,
      signedOriginal: undefined,
      signedThumb: null,
    })
    expect(r.url).toBeUndefined()
    expect(r.thumbUrl).toBeUndefined()
  })

  it('allows signed thumb alone when only thumbObjectKey is stored', () => {
    const r = resolvePersistedOutputUrls({
      objectKey: null,
      thumbObjectKey: 'org/proj/jobs/j1/out1-thumb',
      signedOriginal: undefined,
      signedThumb: 'https://cdn.example/signed-thumb',
    })
    expect(r.url).toBeUndefined()
    expect(r.thumbUrl).toBe('https://cdn.example/signed-thumb')
  })
})
