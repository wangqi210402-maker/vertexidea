import { describe, expect, it } from 'vitest'
import { defaultTitleForAngle, PRODUCT_ASSET_ANGLES } from '@vertexidea/shared'

describe('product asset angles (shared contract)', () => {
  it('exposes shore-aligned angle vocabulary', () => {
    const values = PRODUCT_ASSET_ANGLES.map((a) => a.value)
    expect(values).toContain('hero')
    expect(values).toContain('side')
    expect(values).toContain('other')
  })

  it('defaultTitleForAngle uses Chinese labels', () => {
    expect(defaultTitleForAngle('hero', 0)).toBe('主视角')
    expect(defaultTitleForAngle('unknown', 3)).toBe('素材 4')
  })
})
