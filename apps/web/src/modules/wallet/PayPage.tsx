import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import QRCode from 'qrcode'
import {
  PAY_CHANNEL_SCAN,
  PAY_CHANNEL_TITLE,
  RECHARGE_STATUS_LABEL,
  channelClosedMessage,
  isAlipayCheckoutUrl,
  isRechargeOrderId,
  parsePayChannel,
  parseRechargeYuan,
  pointsForYuan,
  rechargeOrderPayable,
  type PayChannel,
  type RechargeOrder,
} from '@vertexidea/shared'
import { Button, Copy, IconButton, Page, Skeleton } from '@vertexidea/ui'
import { ApiClientError } from '../../api/client'
import { createRecharge, fetchRecharge } from '../../api/wallet'
import { useAuth } from '../../auth/AuthContext'
import { useApiGuard } from '../../hooks/useApiGuard'
import { isTransientError, RECOVERING_MESSAGE } from '../../lib/auto-recover-load'
import { formatDateTime } from '../../lib/datetime'
import { CancelOrderButton } from './CancelOrderButton'
import { formatMoney, formatPoints, formatRemain } from './format'
import { PayChannelMark } from './PayChannelMark'
import { useWalletHome } from './useWalletHome'
import styles from './wallet.module.css'

export function PayPage() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const orderId = params.get('order') ?? ''
  const channelParam = parsePayChannel(params.get('channel'))
  const yuanParam = parseRechargeYuan(Number(params.get('yuan')))
  const validId = isRechargeOrderId(orderId)
  const { token, onError } = useApiGuard()
  const { refreshMe } = useAuth()
  const { home, loading: homeLoading } = useWalletHome()
  const [order, setOrder] = useState<RechargeOrder | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [blocked, setBlocked] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [now, setNow] = useState(() => Date.now())
  const [leaving, setLeaving] = useState(false)
  const creating = useRef(false)

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    const onReturn = () => setLeaving(false)
    window.addEventListener('pageshow', onReturn)
    return () => window.removeEventListener('pageshow', onReturn)
  }, [])

  const checkoutUrl =
    order?.codeUrl && isAlipayCheckoutUrl(order.codeUrl) ? order.codeUrl : null
  const payable = order ? rechargeOrderPayable(order, now) : false
  const jumpOrderId = order?.id ?? ''

  useEffect(() => {
    if (!checkoutUrl || !jumpOrderId || !payable || blocked) return
    if (hasAlipayJump(jumpOrderId)) return
    setLeaving(true)
    const timer = window.setTimeout(() => {
      try {
        sessionStorage.setItem(alipayJumpKey(jumpOrderId), '1')
      } catch {
        // Private mode still navigates; a later visit may jump once more.
      }
      window.location.assign(checkoutUrl)
    }, 800)
    return () => window.clearTimeout(timer)
  }, [blocked, checkoutUrl, jumpOrderId, payable])

  useEffect(() => {
    if (validId || !channelParam || yuanParam == null) return
    if (!token) {
      setLoading(false)
      return
    }
    if (homeLoading && !home) return
    if (!home) {
      setLoading(false)
      return
    }
    const offer = home.channels.find((item) => item.channel === channelParam)
    if (!offer?.available) {
      setBlocked(offer?.unavailableReason ?? channelClosedMessage(channelParam))
      setLoading(false)
      return
    }
    if (creating.current) return
    creating.current = true
    let stop = false
    const idempotencyKey = payAttemptKey(channelParam, yuanParam, attempt)
    void (async () => {
      try {
        const created = await createRecharge(
          token,
          { yuan: yuanParam, channel: channelParam },
          idempotencyKey,
        )
        if (stop) return
        forgetPayAttempt(channelParam, yuanParam, attempt)
        const stillOpen = created.status === 'pending' || created.status === 'scanned'
        if (!stillOpen && attempt < 1) {
          setAttempt(1)
          return
        }
        setOrder(created)
        setError(null)
        setLoading(false)
        void navigate(`/wallet/pay?order=${encodeURIComponent(created.id)}`, {
          replace: true,
        })
      } catch (err) {
        if (stop) return
        setLoading(false)
        if (err instanceof ApiClientError && err.isUnauthorized) {
          setError(onError(err))
          return
        }
        setError(onError(err))
      } finally {
        creating.current = false
      }
    })()
    return () => {
      stop = true
      creating.current = false
    }
  }, [
    attempt,
    channelParam,
    home,
    homeLoading,
    navigate,
    onError,
    token,
    validId,
    yuanParam,
  ])

  useEffect(() => {
    if (!validId) {
      if (!channelParam || yuanParam == null) setLoading(false)
      return
    }
    if (!token) {
      setLoading(false)
      return
    }
    let stop = false
    let timer = 0
    const tick = async () => {
      try {
        const next = await fetchRecharge(token, orderId)
        if (stop) return
        setOrder(next)
        setError(null)
        setLoading(false)
        if (next.status === 'paid') {
          void refreshMe()
          return
        }
        if (next.status === 'pending' || next.status === 'scanned') {
          timer = window.setTimeout(() => void tick(), 2000)
        }
      } catch (err) {
        if (stop) return
        setLoading(false)
        if (isTransientError(err)) {
          setError(RECOVERING_MESSAGE)
          timer = window.setTimeout(() => void tick(), 2000)
          return
        }
        if (err instanceof ApiClientError && err.isUnauthorized) {
          setError(onError(err))
          return
        }
        setError(onError(err))
      }
    }
    void tick()
    const onVisible = () => {
      if (document.visibilityState === 'visible') void tick()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      stop = true
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [token, orderId, validId, channelParam, yuanParam, onError, refreshMe])

  const channel: PayChannel | null = order?.channel ?? channelParam
  const title = channel ? PAY_CHANNEL_TITLE[channel] : '支付'
  const pageTitle = title.endsWith('支付') ? title : `${title}支付`
  const amountFen = order?.amountFen ?? (yuanParam != null ? yuanParam * 100 : null)
  const points =
    order?.points ??
    (yuanParam != null ? pointsForYuan(yuanParam, home?.pointsPerYuan) : null)
  const remain = order ? new Date(order.expiresAt).getTime() - now : 0
  const returned = Boolean(jumpOrderId && hasAlipayJump(jumpOrderId) && !leaving)

  const waiting =
    !order && !blocked && !error && (loading || homeLoading) && Boolean(channel)
  const handoff = channel === 'alipay' && (Boolean(checkoutUrl) || !order?.codeUrl)
  const statusLine = blocked
    ? blocked
    : order?.status === 'scanned'
      ? '已扫码，请在手机上确认'
      : order && remain <= 0
        ? '正在确认订单是否失效'
        : leaving
          ? '正在打开收银台'
          : returned
            ? '收银台已打开'
            : order
              ? RECHARGE_STATUS_LABEL[order.status]
            : error
              ? '没能生成收款码'
              : `正在向${title}申请收款码`

  return (
    <Page
      title={pageTitle}
      description={
        order
          ? PAY_CHANNEL_SCAN[order.channel]
          : channel
            ? PAY_CHANNEL_SCAN[channel]
            : '扫码完成充值'
      }
      actions={
        <Button
          variant="ghost"
          onClick={() => {
            void navigate('/wallet/recharge')
          }}
        >
          返回充值
        </Button>
      }
      data-nav-enter="fade"
      data-nav-exit="fade"
    >
      <div className={styles.stack}>
        {error && error !== RECOVERING_MESSAGE ? (
          <p className={`${styles.flash} ${styles.flashErr}`}>{error}</p>
        ) : null}
        {error === RECOVERING_MESSAGE ? (
          <p className={styles.note}>{RECOVERING_MESSAGE}</p>
        ) : null}

        {!validId && !channel ? (
          <div className={styles.empty}>没有找到这笔充值</div>
        ) : !token ? (
          <div className={styles.empty}>登录后才能支付</div>
        ) : waiting ? (
          <section className={styles.panel}>
            <Skeleton height={280} />
          </section>
        ) : validId && loading && !order ? (
          <section className={styles.panel}>
            <Skeleton height={280} />
          </section>
        ) : validId && !order ? (
          error ? null : <div className={styles.empty}>没有找到这笔充值</div>
        ) : order?.status === 'paid' ? (
          <section className={styles.panel}>
            <p className={styles.payStatus}>支付成功</p>
            <p className={styles.successValue}>
              {formatPoints(order.points)} 积分已到账
            </p>
            <p className={styles.payMeta}>
              {title} · ¥{formatMoney(order.amountFen)}
            </p>
            <div className={`${styles.openActions} ${styles.follow}`}>
              <Button
                variant="primary"
                onClick={() => {
                  void navigate('/wallet')
                }}
              >
                返回钱包
              </Button>
              <Button
                variant="ghost"
                onClick={() => {
                  void navigate('/wallet/ledger?kind=credit')
                }}
              >
                查看入账
              </Button>
            </div>
          </section>
        ) : order &&
          !payable &&
          order.status !== 'pending' &&
          order.status !== 'scanned' ? (
          <section className={styles.panel}>
            <p className={styles.payStatus}>{RECHARGE_STATUS_LABEL[order.status]}</p>
            <p className={styles.payMeta}>
              {order.failureReason ||
                (order.status === 'expired'
                  ? '收款码已失效，可以重新发起充值。'
                  : order.status === 'closed'
                    ? '这笔订单已取消。'
                    : '这笔支付没有完成。')}
            </p>
            <p className={styles.payMeta}>
              {title} · ¥{formatMoney(order.amountFen)} · {formatPoints(order.points)} 积分
            </p>
            <div className={`${styles.openActions} ${styles.follow}`}>
              <Button
                variant="primary"
                onClick={() => {
                  void navigate('/wallet/recharge')
                }}
              >
                重新充值
              </Button>
            </div>
          </section>
        ) : (
          handoff ? (
          <section className={`${styles.panel} ${styles.handoff}`}>
            <div className={styles.handoffTop}>
              {channel ? <PayChannelMark channel={channel} /> : null}
              <div>
                <p className={styles.handoffName}>{title}</p>
                <p className={styles.handoffState}>{statusLine}</p>
              </div>
              {order ? (
                <p className={styles.handoffClock}>
                  <span>剩余</span>
                  {remain > 0 ? formatRemain(remain) : '确认中'}
                </p>
              ) : null}
            </div>
            <p className={styles.balanceLabel}>应付金额</p>
            <p className={styles.payAmount}>
              {amountFen == null ? '¥—' : `¥${formatMoney(amountFen)}`}
            </p>
            <p className={styles.payMeta}>
              {points == null ? '到账积分确认中' : `到账 ${formatPoints(points)} 积分`}
            </p>
            {order ? (
              <dl className={`${styles.facts} ${styles.handoffFacts}`}>
                <div className={styles.fact}>
                  <dt>下单</dt>
                  <dd>{formatDateTime(order.createdAt)}</dd>
                </div>
                <div className={styles.fact}>
                  <dt>订单</dt>
                  <dd className={styles.mono}>
                    {order.id}
                    <IconButton
                      icon={Copy}
                      aria-label="复制订单号"
                      onClick={() => {
                        void navigator.clipboard.writeText(order.id)
                      }}
                    />
                  </dd>
                </div>
              </dl>
            ) : null}
            <div className={styles.handoffDock}>
              <p className={styles.handoffNote}>
                {blocked
                  ? '这个渠道还不能收款。'
                  : leaving
                    ? '正在打开支付宝收银台。请用付款人的支付宝登录。'
                    : returned
                      ? '如果没有看到收银台，再前往一次。'
                      : '即将打开支付宝收银台。请用付款人的支付宝登录。'}
              </p>
              <div className={styles.handoffActions}>
                {order && (order.status === 'pending' || order.status === 'scanned') ? (
                  <CancelOrderButton
                    orderId={order.id}
                    onDone={setOrder}
                    onError={setError}
                    size="md"
                    variant="default"
                    className={styles.handoffBtn}
                  />
                ) : null}
                {checkoutUrl ? (
                  <Button
                    variant="primary"
                    className={styles.handoffGo}
                    onClick={() => {
                      setLeaving(true)
                      try {
                        sessionStorage.setItem(alipayJumpKey(order?.id ?? jumpOrderId), '1')
                      } catch {
                        // Navigation still proceeds.
                      }
                      window.location.assign(checkoutUrl)
                    }}
                  >
                    {leaving ? '正在打开支付宝…' : returned ? '继续前往支付宝' : '前往支付宝付款'}
                  </Button>
                ) : !order && error ? (
                  <Button
                    variant="primary"
                    className={styles.handoffGo}
                    onClick={() => {
                      setError(null)
                      setLoading(true)
                      setAttempt((current) => current + 1)
                    }}
                  >
                    重试
                  </Button>
                ) : (
                  <Button variant="primary" className={styles.handoffGo} disabled>
                    正在准备收银台…
                  </Button>
                )}
              </div>
            </div>
          </section>
        ) : (
          <section className={`${styles.panel} ${styles.pay}`}>
            <div>
              <p className={styles.balanceLabel}>应付金额</p>
              <p className={styles.payAmount}>
                {amountFen == null ? '¥—' : `¥${formatMoney(amountFen)}`}
              </p>
              <p className={styles.payStatus}>{statusLine}</p>
              <dl className={styles.facts}>
                <div className={styles.fact}>
                  <dt>渠道</dt>
                  <dd>{title}</dd>
                </div>
                <div className={styles.fact}>
                  <dt>到账</dt>
                  <dd>{points == null ? '—' : `${formatPoints(points)} 积分`}</dd>
                </div>
                {order ? (
                  <div className={styles.fact}>
                    <dt>下单</dt>
                    <dd>{formatDateTime(order.createdAt)}</dd>
                  </div>
                ) : null}
                {order ? (
                  <div className={styles.fact}>
                    <dt>剩余</dt>
                    <dd>{remain > 0 ? formatRemain(remain) : '等待支付结果'}</dd>
                  </div>
                ) : null}
                {order ? (
                  <div className={styles.fact}>
                    <dt>订单</dt>
                    <dd className={styles.mono}>
                      {order.id}
                      <IconButton
                        icon={Copy}
                        aria-label="复制订单号"
                        onClick={() => {
                          void navigator.clipboard.writeText(order.id)
                        }}
                      />
                    </dd>
                  </div>
                ) : null}
              </dl>
              <div className={styles.openActions}>
                {order && (order.status === 'pending' || order.status === 'scanned') ? (
                  <CancelOrderButton
                    orderId={order.id}
                    onDone={setOrder}
                    onError={setError}
                  />
                ) : null}
                {!order && error ? (
                  <Button
                    size="sm"
                    onClick={() => {
                      setError(null)
                      setLoading(true)
                      setAttempt((current) => current + 1)
                    }}
                  >
                    重试
                  </Button>
                ) : null}
              </div>
            </div>
            <div>
              <div className={styles.qrFrame}>
                {order?.codeUrl ? (
                  <QrImage value={order.codeUrl} label={`${title}收款码`} />
                ) : (
                  <div className={styles.qrWait}>
                    {blocked
                      ? '渠道开通后，这里会出现收款码'
                      : error
                        ? '收款码没有生成'
                        : `正在向${title}申请收款码…`}
                  </div>
                )}
              </div>
              <p className={styles.scan}>
                {channel ? PAY_CHANNEL_SCAN[channel] : '扫码完成充值'}
              </p>
            </div>
          </section>
        )
        )}
      </div>
    </Page>
  )
}

function alipayJumpKey(orderId: string): string {
  return `vertexidea.alipay.goto.${orderId}`
}

function hasAlipayJump(orderId: string): boolean {
  try {
    return sessionStorage.getItem(alipayJumpKey(orderId)) === '1'
  } catch {
    return false
  }
}

function payAttemptStorageKey(channel: PayChannel, yuan: number, attempt: number): string {
  return `vertexidea.pay.${channel}.${yuan}.${attempt}`
}

/** Same key across a remounted create. Dropped once that create returns. */
function payAttemptKey(channel: PayChannel, yuan: number, attempt: number): string {
  const storageKey = payAttemptStorageKey(channel, yuan, attempt)
  try {
    const existing = sessionStorage.getItem(storageKey)
    if (existing) return existing
    const next = crypto.randomUUID()
    sessionStorage.setItem(storageKey, next)
    return next
  } catch {
    return crypto.randomUUID()
  }
}

function forgetPayAttempt(channel: PayChannel, yuan: number, attempt: number): void {
  try {
    sessionStorage.removeItem(payAttemptStorageKey(channel, yuan, attempt))
  } catch {
    // sessionStorage can throw in private mode.
  }
}

function QrImage({ value, label }: { value: string; label: string }) {
  const [src, setSrc] = useState<string | null>(null)
  useEffect(() => {
    let stop = false
    void QRCode.toDataURL(value, {
      errorCorrectionLevel: 'M',
      margin: 1,
      width: 232,
      color: { dark: '#141414', light: '#ffffff' },
    }).then((url) => {
      if (!stop) setSrc(url)
    })
    return () => {
      stop = true
    }
  }, [value])
  if (!src) return <div className={styles.qrWait}>正在绘制收款码…</div>
  return <img className={styles.qr} src={src} alt={label} width={232} height={232} />
}
