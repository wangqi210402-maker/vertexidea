import { useState } from 'react'
import { createPortal } from 'react-dom'
import type { RechargeOrder } from '@vertexidea/shared'
import { Button, ModalConfirm } from '@vertexidea/ui'
import { cancelRecharge } from '../../api/wallet'
import { useApiGuard } from '../../hooks/useApiGuard'

export function CancelOrderButton({
  orderId,
  onDone,
  onError,
  size = 'sm',
  variant = 'ghost',
  className,
}: {
  orderId: string
  onDone: (order: RechargeOrder) => void
  onError: (message: string) => void
  size?: 'md' | 'sm'
  variant?: 'default' | 'ghost' | 'danger'
  className?: string
}) {
  const { requireToken, onError: guardError } = useApiGuard()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)

  const confirm = () => {
    if (busy) return
    setBusy(true)
    void (async () => {
      try {
        const token = requireToken()
        const order = await cancelRecharge(token, orderId, crypto.randomUUID())
        setOpen(false)
        onDone(order)
      } catch (err) {
        onError(guardError(err))
      } finally {
        setBusy(false)
      }
    })()
  }

  return (
    <>
      <Button size={size} variant={variant} className={className} onClick={() => setOpen(true)}>
        取消订单
      </Button>
      {/* ModalConfirm is inline fixed; shell overflow/transform traps it — portal like ImageLightbox. */}
      {createPortal(
        <ModalConfirm
          open={open}
          title="取消这笔充值？"
          description="收款码会失效。已经支付的金额仍会入账。"
          confirmLabel={busy ? '取消中…' : '取消订单'}
          cancelLabel="留下"
          danger
          busy={busy}
          onConfirm={confirm}
          onCancel={() => {
            if (!busy) setOpen(false)
          }}
        />,
        document.body,
      )}
    </>
  )
}
