import { useEffect, useState } from 'react'
import type { PublicSmsPurpose } from '@vertexidea/shared'
import { sendSmsCode } from '../api/auth'

export function useSmsCode(purpose: PublicSmsPurpose) {
  const [cooldown, setCooldown] = useState(0)
  const [sending, setSending] = useState(false)

  useEffect(() => {
    if (cooldown <= 0) return
    const timer = window.setTimeout(() => setCooldown((value) => value - 1), 1000)
    return () => window.clearTimeout(timer)
  }, [cooldown])

  const send = async (phone: string) => {
    setSending(true)
    try {
      await sendSmsCode({ phone: phone.trim(), purpose })
      setCooldown(60)
    } finally {
      setSending(false)
    }
  }

  return { cooldown, sending, send }
}
