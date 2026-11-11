import { describe, expect, it } from 'vitest'
import {
  PASSWORD_HAN_MESSAGE,
  assertPasswordCharset,
  stripHan,
} from './auth.js'

describe('password charset', () => {
  it('strips Han characters from typed and pasted text', () => {
    expect(stripHan('ab中文c')).toBe('abc')
    expect(stripHan('密码')).toBe('')
    expect(stripHan('Passw0rd!')).toBe('Passw0rd!')
  })

  it('rejects a password that still contains Han characters', () => {
    expect(() => assertPasswordCharset('abc中')).toThrow(PASSWORD_HAN_MESSAGE)
    expect(() => assertPasswordCharset('ok-pass')).not.toThrow()
  })
})
