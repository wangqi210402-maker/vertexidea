import { describe, expect, it } from 'vitest'
import {
  accountLabel,
  cnMobileNational,
  isPublicSmsPurpose,
  maskCnMobile,
  normalizeCnMobile,
} from './phone.js'

describe('normalizeCnMobile', () => {
  it('accepts domestic, country-code, and spaced input', () => {
    expect(normalizeCnMobile('13800000001')).toBe('+8613800000001')
    expect(normalizeCnMobile('+86 138-0000-0001')).toBe('+8613800000001')
    expect(normalizeCnMobile('8613800000001')).toBe('+8613800000001')
  })

  it('rejects email, short numbers, and non-mobile prefixes', () => {
    expect(normalizeCnMobile('123@123.com')).toBeNull()
    expect(normalizeCnMobile('1234567')).toBeNull()
    expect(normalizeCnMobile('12800000001')).toBeNull()
  })
})

describe('maskCnMobile', () => {
  it('hides the middle digits', () => {
    expect(maskCnMobile('+8613800000001')).toBe('138****0001')
    expect(cnMobileNational('+8613800000001')).toBe('13800000001')
  })
})

describe('accountLabel', () => {
  it('prefers the masked phone', () => {
    expect(accountLabel({ phoneMasked: '138****0001', email: 'a@b.co' })).toBe(
      '138****0001',
    )
    expect(accountLabel({ email: 'a@b.co' })).toBe('a@b.co')
    expect(accountLabel({})).toBe('未绑定手机')
  })
})

describe('isPublicSmsPurpose', () => {
  it('keeps change-phone purposes off the public endpoint', () => {
    expect(isPublicSmsPurpose('register')).toBe(true)
    expect(isPublicSmsPurpose('reset_password')).toBe(true)
    expect(isPublicSmsPurpose('change_current')).toBe(false)
    expect(isPublicSmsPurpose('login')).toBe(false)
  })
})
