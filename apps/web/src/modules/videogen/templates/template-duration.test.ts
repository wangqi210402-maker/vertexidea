import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  formatTemplateDuration,
  templateDurationSec,
} from './template-duration.js'

describe('templateDurationSec', () => {
  it('reads dur: tag as whole seconds', () => {
    assert.equal(
      templateDurationSec({ tags: ['产品展示', 'dur:19'] }),
      19,
    )
    assert.equal(templateDurationSec({ tags: ['dur:13.7'] }), 14)
  })

  it('returns null when dur tag missing or invalid', () => {
    assert.equal(templateDurationSec({ tags: ['产品展示'] }), null)
    assert.equal(templateDurationSec({ tags: ['dur:0'] }), null)
    assert.equal(templateDurationSec({ tags: ['dur:abc'] }), null)
  })
})

describe('formatTemplateDuration', () => {
  it('formats m:ss', () => {
    assert.equal(formatTemplateDuration(19), '0:19')
    assert.equal(formatTemplateDuration(75), '1:15')
  })
})
