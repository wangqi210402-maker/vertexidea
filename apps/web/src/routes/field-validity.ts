import type { FormEvent } from 'react'

/** Replace the browser's English constraint bubble. */
export function onInvalidZh(event: FormEvent<HTMLInputElement>) {
  const el = event.currentTarget
  el.setCustomValidity('')
  const validity = el.validity
  if (validity.valueMissing) el.setCustomValidity('请填写此字段')
  else if (validity.typeMismatch) el.setCustomValidity('请输入有效的邮箱地址')
  else if (validity.tooShort) el.setCustomValidity(`至少输入 ${el.minLength} 个字符`)
  else if (validity.patternMismatch) el.setCustomValidity('格式不正确')
  else if (!validity.valid) el.setCustomValidity('请检查此字段')
}

export function clearValidity(event: FormEvent<HTMLInputElement>) {
  event.currentTarget.setCustomValidity('')
}
