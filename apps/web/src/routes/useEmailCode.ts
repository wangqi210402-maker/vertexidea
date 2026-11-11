import { useEffect, useState } from 'react'
import type { PublicEmailPurpose } from '@vertexidea/shared'
import { sendEmailCode } from '../api/auth'

export function useEmailCode(purpose: PublicEmailPurpose) {
  const [cooldown, setCooldown] = useState(0)
  const [sending, setSending] = useState(false)

  useEffect(() => {
    if (cooldown <= 0) return
    const timer = window.setTimeout(() => setCooldown((value) => value - 1), 1000)
    return () => window.clearTimeout(timer)
  }, [cooldown])

  const send = async (email: string) => {
    setSending(true)
    try {
      await sendEmailCode({ email: email.trim(), purpose })
      setCooldown(60)
    } finally {
      setSending(false)
    }
  }

  return { cooldown, sending, send }
}
