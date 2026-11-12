import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  DISPLAY_TIME_ZONE,
  formatDate,
  formatDateTime,
  formatDateTimeShort,
  formatTimeHms,
} from './datetime.ts'

describe('datetime Asia/Shanghai', () => {
  it('exposes Beijing display zone', () => {
    assert.equal(DISPLAY_TIME_ZONE, 'Asia/Shanghai')
  })

  it('formatDateTime converts UTC ISO to Beijing wall clock', () => {
    assert.equal(formatDateTime('2024-11-11T08:35:00.000Z'), '2024-11-11 16:35')
  })

  it('formatDateTimeShort uses MM-DD HH:mm', () => {
    assert.equal(formatDateTimeShort('2024-11-11T08:35:00.000Z'), '11-11 16:35')
  })

  it('formatDate uses Beijing calendar date', () => {
    assert.equal(formatDate('2024-11-11T20:00:00.000Z'), '2024-11-12')
    assert.equal(formatDate(null), '—')
    assert.equal(formatDate(undefined), '—')
  })

  it('formatTimeHms uses Beijing clock', () => {
    assert.equal(
      formatTimeHms(Date.parse('2024-11-11T08:35:09.000Z')),
      '16:35:09',
    )
  })

  it('invalid input falls back safely', () => {
    assert.equal(formatDateTime('not-a-date'), 'not-a-date')
    assert.equal(formatDate('definitely-not-a-date'), 'definitely')
    assert.equal(formatTimeHms(Number.NaN), 'NaN')
  })
})
