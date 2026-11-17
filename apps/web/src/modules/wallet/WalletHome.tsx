import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  PAY_CHANNEL_TITLE,
  formatPointsLedgerEntry,
} from '@vertexidea/shared'
import { Button, Page, Skeleton } from '@vertexidea/ui'
import { useAuth } from '../../auth/AuthContext'
import { formatDateTimeShort } from '../../lib/datetime'
import { CancelOrderButton } from './CancelOrderButton'
import { formatDelta, formatMoney, formatPoints, formatRemain } from './format'
import { useWalletHome } from './useWalletHome'
import styles from './wallet.module.css'

export function WalletHome() {
  const navigate = useNavigate()
  const { user, refreshMe } = useAuth()
  const { home, loading, error, reload } = useWalletHome()
  const [actionError, setActionError] = useState<string | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const open = home?.openOrder

  useEffect(() => {
    if (!home || !user) return
    if (home.pointsBalance !== user.pointsBalance) void refreshMe()
  }, [home, user, refreshMe])

  useEffect(() => {
    if (!open) return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [open])

  const balance = home?.pointsBalance
  const remain = open ? new Date(open.expiresAt).getTime() - now : 0

  return (
    <Page
      title="钱包"
      description="余额、近 30 日收支与最近明细"
      actions={
        <Button
          variant="primary"
          onClick={() => {
            void navigate('/wallet/recharge')
          }}
        >
          充值
        </Button>
      }
      data-nav-enter="fade"
      data-nav-exit="fade"
    >
      {error ? <p className={`${styles.flash} ${styles.flashErr}`}>{error}</p> : null}
      {actionError ? (
        <p className={`${styles.flash} ${styles.flashErr}`}>{actionError}</p>
      ) : null}
      <div className={styles.desk}>
          <section className={`${styles.panel} ${styles.sheet}`}>
            <p className={styles.balanceLabel}>当前积分</p>
            {loading && balance == null ? (
              <Skeleton width={220} height={48} />
            ) : (
              <p className={styles.balanceValue}>
                {balance == null ? '—' : formatPoints(balance)}
                <span className={styles.balanceUnit}>积分</span>
              </p>
            )}
            <div className={styles.stats}>
              <Stat
                label="近 30 日消耗"
                value={
                  !home ? '—' : home.spent30 === 0 ? '0' : formatDelta(-home.spent30)
                }
              />
              <Stat
                label="近 30 日入账"
                value={
                  !home
                    ? '—'
                    : home.credited30 === 0
                      ? '0'
                      : formatDelta(home.credited30)
                }
                up={Boolean(home && home.credited30 > 0)}
              />
              <Stat
                label="待支付"
                value={!home ? '—' : open ? `¥${formatMoney(open.amountFen)}` : '—'}
              />
            </div>
          </section>

          <section className={`${styles.panel} ${styles.statement}`}>
            <div className={styles.panelHead}>
              <div>
                <h2 className={styles.panelTitle}>最近明细</h2>
                <p className={styles.panelHint}>按时间排列，消耗与入账在同一张账单里</p>
              </div>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  void navigate('/wallet/ledger')
                }}
              >
                全部明细
              </Button>
            </div>
            {loading && !home ? (
              <Skeleton height={280} />
            ) : (home?.recent?.length ?? 0) === 0 ? (
              <div className={styles.empty}>
                {user ? '还没有积分变动' : '登录后查看明细'}
              </div>
            ) : (
              <div className={styles.ledger}>
                <div className={`${styles.ledgerHead} ${styles.ledgerHeadBill}`} aria-hidden>
                  <span>项目</span>
                  <span>类目</span>
                  <span>时间</span>
                  <span>变动</span>
                  <span>余额</span>
                </div>
                {home?.recent?.map((row) => {
                  const label = formatPointsLedgerEntry(row)
                  return (
                    <div
                      key={row.id}
                      className={`${styles.ledgerRow} ${styles.ledgerRowBill}`}
                    >
                      <div className={styles.ledgerMain}>
                        <span className={styles.ledgerProject}>{label.projectName}</span>
                      </div>
                      <span className={styles.ledgerCategory}>{label.category}</span>
                      <span className={styles.ledgerMeta}>
                        {formatDateTimeShort(row.createdAt)}
                      </span>
                      <span className={`${styles.amt} ${row.delta > 0 ? styles.amtUp : ''}`}>
                        {formatDelta(row.delta)}
                      </span>
                      <span className={`${styles.amt} ${styles.cellMute}`}>
                        {formatPoints(row.balanceAfter)}
                      </span>
                    </div>
                  )
                })}
              </div>
            )}
          </section>

        <aside className={styles.rail}>
          <section className={styles.panel}>
            <h2 className={styles.panelTitle}>账户</h2>
            <dl className={styles.facts}>
              <Fact
                label="汇率"
                value={home ? `1 元 = ${home.pointsPerYuan} 积分` : '—'}
              />
              <Fact
                label="单笔"
                value={home ? `${home.minYuan}–${formatPoints(home.maxYuan)} 元` : '—'}
              />
              <Fact
                label="收款码"
                value={home ? `${home.ttlMinutes} 分钟内有效` : '—'}
              />
            </dl>
            <h3 className={styles.subhead}>支付渠道</h3>
            {home ? (
              <ul className={styles.channelList}>
                {home.channels.map((offer) => (
                  <li key={offer.channel}>
                    <span>{offer.title}</span>
                    <span className={offer.available ? styles.ok : styles.cellMute}>
                      {offer.available ? '可支付' : offer.unavailableReason}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className={styles.note}>{user ? '正在读取渠道' : '登录后查看渠道'}</p>
            )}
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                void navigate('/wallet/orders')
              }}
            >
              充值记录
            </Button>
          </section>

          {open && (open.status === 'pending' || open.status === 'scanned') ? (
            <section className={styles.panel}>
              <h2 className={styles.panelTitle}>待支付订单</h2>
              <dl className={styles.facts}>
                <Fact label="渠道" value={PAY_CHANNEL_TITLE[open.channel]} />
                <Fact label="金额" value={`¥${formatMoney(open.amountFen)}`} />
                <Fact label="到账" value={`${formatPoints(open.points)} 积分`} />
                <Fact
                  label="剩余"
                  value={remain > 0 ? formatRemain(remain) : '即将失效'}
                />
                <Fact label="订单" value={open.id} mono />
              </dl>
              <div className={styles.openActions}>
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => {
                    void navigate(`/wallet/pay?order=${encodeURIComponent(open.id)}`)
                  }}
                >
                  继续支付
                </Button>
                <CancelOrderButton
                  orderId={open.id}
                  onDone={() => {
                    setActionError(null)
                    reload()
                  }}
                  onError={(message) => {
                    setActionError(message)
                    reload()
                  }}
                />
              </div>
            </section>
          ) : null}
        </aside>
      </div>
    </Page>
  )
}

function Stat({
  label,
  value,
  up = false,
}: {
  label: string
  value: string
  up?: boolean
}) {
  return (
    <div className={styles.stat}>
      <span className={styles.statLabel}>{label}</span>
      <span className={`${styles.statValue} ${up ? styles.amtUp : ''}`}>{value}</span>
    </div>
  )
}

function Fact({
  label,
  value,
  mono = false,
}: {
  label: string
  value: string
  mono?: boolean
}) {
  return (
    <div className={styles.fact}>
      <dt>{label}</dt>
      <dd className={mono ? styles.mono : undefined}>{value}</dd>
    </div>
  )
}
