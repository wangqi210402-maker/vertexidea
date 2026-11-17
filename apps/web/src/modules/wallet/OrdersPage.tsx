import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  PAY_CHANNEL_TITLE,
  RECHARGE_STATUS_LABEL,
  type RechargeOrder,
  type RechargeOrderListFilter,
} from '@vertexidea/shared'
import {
  Button,
  ChevronLeft,
  ChevronRight,
  Chip,
  IconButton,
  Page,
  Skeleton,
} from '@vertexidea/ui'
import { ApiClientError } from '../../api/client'
import { fetchRechargeOrders } from '../../api/wallet'
import { useApiGuard } from '../../hooks/useApiGuard'
import { formatDateTime } from '../../lib/datetime'
import {
  createAutoRecoverLoad,
  RECOVERING_MESSAGE,
} from '../../lib/auto-recover-load'
import { formatMoney, formatPoints } from './format'
import styles from './wallet.module.css'

const PAGE_SIZE = 8

const FILTERS: { id: RechargeOrderListFilter; label: string }[] = [
  { id: 'all', label: '全部' },
  { id: 'open', label: '待支付' },
  { id: 'paid', label: '已到账' },
]

export function OrdersPage() {
  const navigate = useNavigate()
  const { token, onError } = useApiGuard()
  const [filter, setFilter] = useState<RechargeOrderListFilter>('all')
  const [page, setPage] = useState(1)
  const [rows, setRows] = useState<RechargeOrder[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const queryRef = useRef({ token, filter, page, onError })
  queryRef.current = { token, filter, page, onError }

  useEffect(() => {
    setPage(1)
  }, [filter])

  useEffect(() => {
    let alive = true
    const controller = createAutoRecoverLoad({
      load: async () => {
        const current = queryRef.current
        if (!current.token) {
          if (!alive) return
          setRows([])
          setTotal(0)
          setLoading(false)
          return
        }
        const result = await fetchRechargeOrders(current.token, {
          page: current.page,
          pageSize: PAGE_SIZE,
          filter: current.filter,
        })
        if (!alive) return
        setRows(result.items)
        setTotal(result.total)
        setError(null)
        setLoading(false)
      },
      onDegradedChange: (degraded) => {
        if (!alive) return
        if (degraded) setError(RECOVERING_MESSAGE)
        else setError((prev) => (prev === RECOVERING_MESSAGE ? null : prev))
      },
    })
    void controller.run().catch((err: unknown) => {
      if (!alive) return
      setLoading(false)
      if (err instanceof ApiClientError && err.isUnauthorized) return
      setError(queryRef.current.onError(err))
    })
    return () => {
      alive = false
      controller.dispose()
    }
  }, [token, filter, page])

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  return (
    <Page
      title="充值记录"
      description="支付宝与微信支付"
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
        <section className={styles.panel}>
          <div className={styles.tools}>
            {FILTERS.map((opt) => (
              <Chip
                key={opt.id}
                active={filter === opt.id}
                onClick={() => setFilter(opt.id)}
              >
                {opt.label}
              </Chip>
            ))}
          </div>
          {loading && rows.length === 0 ? (
            <Skeleton height={180} />
          ) : rows.length === 0 ? (
            <div className={styles.empty}>
              {!token
                ? '登录后查看充值记录'
                : filter === 'open'
                  ? '没有待支付的订单'
                  : filter === 'paid'
                    ? '还没有到账的充值'
                    : '还没有充值记录'}
            </div>
          ) : (
            <div className={styles.ledger}>
              <div className={`${styles.ledgerHead} ${styles.ordersRow}`} aria-hidden>
                <span>下单时间</span>
                <span>渠道</span>
                <span>金额</span>
                <span>到账</span>
                <span>状态</span>
                <span>订单号</span>
                <span />
              </div>
              {rows.map((row) => {
                const open = row.status === 'pending' || row.status === 'scanned'
                return (
                  <div key={row.id} className={`${styles.ledgerRow} ${styles.ordersRow}`}>
                    <span className={styles.ledgerMeta}>
                      {formatDateTime(row.createdAt)}
                    </span>
                    <span className={styles.ledgerProject}>
                      {PAY_CHANNEL_TITLE[row.channel]}
                    </span>
                    <span className={styles.amt}>¥{formatMoney(row.amountFen)}</span>
                    <span className={styles.amt}>{formatPoints(row.points)}</span>
                    <span className={styles.cellMute}>
                      {RECHARGE_STATUS_LABEL[row.status]}
                    </span>
                    <span className={`${styles.mono} ${styles.cellMute}`}>{row.id}</span>
                    {open ? (
                      <Button
                        size="sm"
                        onClick={() => {
                          void navigate(
                            `/wallet/pay?order=${encodeURIComponent(row.id)}`,
                          )
                        }}
                      >
                        继续支付
                      </Button>
                    ) : (
                      <span />
                    )}
                  </div>
                )
              })}
            </div>
          )}
          <div className={styles.pager}>
            <span>
              共 {total} 条 · 第 {page} / {totalPages} 页
            </span>
            <div className={styles.pagerBtns}>
              <IconButton
                icon={ChevronLeft}
                aria-label="上一页"
                disabled={page <= 1 || loading}
                onClick={() => setPage((current) => Math.max(1, current - 1))}
              />
              <Button size="sm" variant="ghost" disabled>
                {page}
              </Button>
              <IconButton
                icon={ChevronRight}
                aria-label="下一页"
                disabled={page >= totalPages || loading}
                onClick={() =>
                  setPage((current) => Math.min(totalPages, current + 1))
                }
              />
            </div>
          </div>
        </section>
      </div>
    </Page>
  )
}
