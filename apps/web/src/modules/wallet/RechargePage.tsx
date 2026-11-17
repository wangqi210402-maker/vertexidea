import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  PAY_CHANNEL_TITLE,
  type PayChannel,
} from '@vertexidea/shared'
import { Button, Field, Input, Page, QrCode, Skeleton } from '@vertexidea/ui'
import { formatMoney, formatPoints } from './format'
import { useWalletHome } from './useWalletHome'
import styles from './wallet.module.css'

export function RechargePage() {
  const navigate = useNavigate()
  const { home, loading, error } = useWalletHome()
  const [yuan, setYuan] = useState<number | null>(null)
  const [custom, setCustom] = useState('')
  const [pending, setPending] = useState<PayChannel | null>(null)

  const rate = home?.pointsPerYuan ?? 0
  const min = home?.minYuan ?? 1
  const max = home?.maxYuan ?? 5000
  const ttl = home?.ttlMinutes ?? 15
  const points = yuan != null && rate > 0 ? yuan * rate : null
  const open = home?.openOrder

  const customInvalid = useMemo(() => {
    if (!custom) return null
    const n = Number(custom)
    if (!Number.isInteger(n) || n < min || n > max) {
      return `请输入 ${min} 到 ${max} 的整数元`
    }
    return null
  }, [custom, min, max])

  const choosePack = (amount: number) => {
    setCustom('')
    setYuan(amount)
  }

  const onCustom = (raw: string) => {
    const next = raw.replace(/\D/g, '').slice(0, 4)
    setCustom(next)
    if (!next) {
      setYuan(null)
      return
    }
    const n = Number(next)
    if (Number.isInteger(n) && n >= min && n <= max) setYuan(n)
    else setYuan(null)
  }

  const pay = (channel: PayChannel) => {
    if (yuan == null || pending || customInvalid) return
    setPending(channel)
    void navigate(`/wallet/pay?channel=${channel}&yuan=${yuan}`)
  }

  return (
    <Page
      title="充值"
      description="选择金额，进入对应的扫码支付"
      actions={
        <Button
          variant="ghost"
          onClick={() => {
            void navigate('/wallet')
          }}
        >
          返回钱包
        </Button>
      }
      data-nav-enter="fade"
      data-nav-exit="fade"
    >
      <div className={styles.stack}>
        {error ? <p className={`${styles.flash} ${styles.flashErr}`}>{error}</p> : null}

        {open && (open.status === 'pending' || open.status === 'scanned') ? (
          <div className={styles.openOrder}>
            <div className={styles.openMain}>
              <span className={styles.openTitle}>未完成的支付</span>
              <span className={styles.openMeta}>
                {PAY_CHANNEL_TITLE[open.channel]} · ¥{formatMoney(open.amountFen)}
                。发起新的支付会关闭它。
              </span>
            </div>
            <Button
              size="sm"
              onClick={() => {
                void navigate(`/wallet/pay?order=${encodeURIComponent(open.id)}`)
              }}
            >
              继续支付
            </Button>
          </div>
        ) : null}

        <div className={styles.cashier}>
          <section className={styles.panel}>
            <div className={styles.panelHead}>
              <h2 className={styles.panelTitle}>充值金额</h2>
              {rate > 0 ? (
                <span className={styles.panelHint}>1 元 = {rate} 积分</span>
              ) : null}
            </div>
            {loading && !home ? (
              <Skeleton height={220} />
            ) : (
              <>
                <div className={styles.packs}>
                  {(home?.packs ?? []).map((pack) => {
                    const selected = yuan === pack.yuan && custom === ''
                    return (
                      <button
                        key={pack.yuan}
                        type="button"
                        className={styles.pack}
                        aria-pressed={selected}
                        onClick={() => choosePack(pack.yuan)}
                      >
                        <span className={styles.packYuan}>¥{pack.yuan}</span>
                        <span className={styles.packPoints}>
                          到账 {formatPoints(pack.points)} 积分
                        </span>
                      </button>
                    )
                  })}
                </div>
                <div className={styles.custom}>
                  <Field label="自定义金额" htmlFor="wallet-yuan">
                    <Input
                      id="wallet-yuan"
                      inputMode="numeric"
                      autoComplete="off"
                      placeholder={`${min}–${max} 的整数元`}
                      value={custom}
                      aria-invalid={customInvalid ? true : undefined}
                      onChange={(e) => onCustom(e.target.value)}
                    />
                  </Field>
                </div>
                {customInvalid ? (
                  <p className={`${styles.note} ${styles.noteWarn}`}>{customInvalid}</p>
                ) : (
                  <p className={styles.note}>
                    只收整数元。未支付的收款码 {ttl} 分钟后失效，新的支付会关闭上一笔。
                  </p>
                )}
              </>
            )}
          </section>

          <aside className={`${styles.panel} ${styles.ticket}`}>
            <h2 className={styles.panelTitle}>应付</h2>
            <p className={styles.quoteAmount}>
              {yuan == null ? '¥—' : `¥${formatMoney(yuan * 100)}`}
            </p>
            <p className={styles.quotePoints}>
              {points == null ? '先在左侧选择金额' : `到账 ${formatPoints(points)} 积分`}
            </p>
            <dl className={styles.facts}>
              <div className={styles.fact}>
                <dt>汇率</dt>
                <dd>{rate > 0 ? `1 元 = ${rate} 积分` : '—'}</dd>
              </div>
              <div className={styles.fact}>
                <dt>范围</dt>
                <dd>
                  {min}–{formatPoints(max)} 元
                </dd>
              </div>
              <div className={styles.fact}>
                <dt>有效期</dt>
                <dd>{ttl} 分钟</dd>
              </div>
            </dl>
            <div className={styles.windows}>
              {(home?.channels ?? []).map((offer) => {
                const disabled =
                  yuan == null || pending != null || customInvalid != null
                return (
                  <button
                    key={offer.channel}
                    type="button"
                    className={styles.window}
                    disabled={disabled}
                    aria-pressed={pending === offer.channel}
                    onClick={() => pay(offer.channel)}
                  >
                    <span className={styles.mark} aria-hidden>
                      <QrCode size={18} />
                    </span>
                    <span>
                      <span className={styles.windowName}>
                        {pending === offer.channel ? '正在打开…' : offer.title}
                      </span>
                      <span className={styles.windowHint}>
                        {offer.available
                          ? offer.channel === 'alipay'
                            ? '进入支付宝收款码'
                            : '进入微信收款码'
                          : offer.unavailableReason}
                      </span>
                    </span>
                  </button>
                )
              })}
            </div>
            {!loading && home && home.channels.length === 0 ? (
              <div className={styles.empty}>支付方式还没准备好</div>
            ) : null}
          </aside>
        </div>
      </div>
    </Page>
  )
}
