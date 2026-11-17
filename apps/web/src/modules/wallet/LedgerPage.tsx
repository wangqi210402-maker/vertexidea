import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  formatPointsLedgerEntry,
  type PointsLedgerEntry,
  type PointsLedgerKind,
} from '@vertexidea/shared'
import {
  Button,
  ChevronLeft,
  ChevronRight,
  Chip,
  Download,
  IconButton,
  Page,
  Select,
  Skeleton,
} from '@vertexidea/ui'
import { ApiClientError } from '../../api/client'
import { fetchPointsLedger } from '../../api/me'
import { useApiGuard } from '../../hooks/useApiGuard'
import { formatDate, formatDateTime, formatDateTimeShort } from '../../lib/datetime'
import {
  createAutoRecoverLoad,
  RECOVERING_MESSAGE,
} from '../../lib/auto-recover-load'
import { formatDelta, formatPoints } from './format'
import styles from './wallet.module.css'

const PAGE_SIZE = 8
type RangeDays = 0 | 7 | 30

const KIND_OPTIONS: { id: PointsLedgerKind; label: string }[] = [
  { id: 'all', label: '全部' },
  { id: 'credit', label: '充值' },
  { id: 'debit', label: '消耗' },
]

function parseKind(value: string | null): PointsLedgerKind {
  if (value === 'credit' || value === 'debit') return value
  return 'all'
}

function exportCsv(rows: PointsLedgerEntry[]): void {
  const header = ['时间', '项目名称', '类目', '变动', '余额']
  const lines = rows.map((row) => {
    const label = formatPointsLedgerEntry(row)
    return [
      formatDateTime(row.createdAt),
      label.projectName,
      label.category,
      String(row.delta),
      String(row.balanceAfter),
    ]
      .map((cell) => `"${cell.replaceAll('"', '""')}"`)
      .join(',')
  })
  const csv = `\uFEFF${[header.join(','), ...lines].join('\n')}`
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `points-ledger-${formatDate(new Date().toISOString())}.csv`
  a.click()
  URL.revokeObjectURL(url)
}

export function LedgerPage() {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const { token, requireToken, onError } = useApiGuard()
  const kind = parseKind(params.get('kind'))
  const [rangeDays, setRangeDays] = useState<RangeDays>(0)
  const [page, setPage] = useState(1)
  const [rows, setRows] = useState<PointsLedgerEntry[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)

  const queryRef = useRef({ token, kind, rangeDays, page, onError })
  queryRef.current = { token, kind, rangeDays, page, onError }

  useEffect(() => {
    setPage(1)
  }, [kind, rangeDays])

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
        const result = await fetchPointsLedger(current.token, {
          page: current.page,
          pageSize: PAGE_SIZE,
          kind: current.kind,
          rangeDays: current.rangeDays || undefined,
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
  }, [token, kind, rangeDays, page])

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  const onExport = () => {
    setExporting(true)
    setError(null)
    void (async () => {
      try {
        const current = requireToken()
        const result = await fetchPointsLedger(current, {
          page: 1,
          pageSize: 100,
          kind,
          rangeDays: rangeDays || undefined,
        })
        if (result.items.length === 0) {
          setError('当前筛选下没有可导出的记录')
          return
        }
        exportCsv(result.items)
      } catch (err) {
        setError(onError(err))
      } finally {
        setExporting(false)
      }
    })()
  }

  const setKind = (next: PointsLedgerKind) => {
    const following = new URLSearchParams(params)
    if (next === 'all') following.delete('kind')
    else following.set('kind', next)
    setParams(following, { replace: true })
  }

  return (
    <Page
      title="积分明细"
      description="充值与消耗"
      actions={
        <>
          <Button
            variant="ghost"
            onClick={() => {
              void navigate('/wallet')
            }}
          >
            返回钱包
          </Button>
          <Button
            size="sm"
            disabled={exporting}
            onClick={onExport}
            leadingIcon={<Download size={14} />}
          >
            {exporting ? '导出中…' : '导出账单'}
          </Button>
        </>
      }
      data-nav-enter="fade"
      data-nav-exit="fade"
    >
      <div className={styles.stack}>
        {error ? <p className={`${styles.flash} ${styles.flashErr}`}>{error}</p> : null}
        <section className={styles.panel}>
          <div className={styles.tools}>
            {KIND_OPTIONS.map((opt) => (
              <Chip
                key={opt.id}
                active={kind === opt.id}
                onClick={() => setKind(opt.id)}
              >
                {opt.label}
              </Chip>
            ))}
            <Select
              aria-label="时间范围"
              value={String(rangeDays)}
              onChange={(e) => setRangeDays(Number(e.target.value) as RangeDays)}
            >
              <option value="0">全部时间</option>
              <option value="7">近 7 天</option>
              <option value="30">近 30 天</option>
            </Select>
            <span className={styles.toolsGrow} />
          </div>
          {loading && rows.length === 0 ? (
            <Skeleton height={220} />
          ) : rows.length === 0 ? (
            <div className={styles.empty}>
              {token ? '这个条件下没有记录' : '登录后查看明细'}
            </div>
          ) : (
            <div className={styles.ledger}>
              <div className={`${styles.ledgerHead} ${styles.ledgerHeadBill}`} aria-hidden>
                <span>项目名称</span>
                <span>类目</span>
                <span>时间</span>
                <span>变动</span>
                <span>余额</span>
              </div>
              {rows.map((row) => {
                const label = formatPointsLedgerEntry(row)
                return (
                  <div
                    key={row.id}
                    className={`${styles.ledgerRow} ${styles.ledgerRowBill}`}
                  >
                    <div className={styles.ledgerMain}>
                      <span className={styles.ledgerProject}>{label.projectName}</span>
                      {row.jobId ? (
                        <span className={styles.ledgerMeta}>任务 {row.jobId}</span>
                      ) : null}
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
                onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
              />
            </div>
          </div>
        </section>
      </div>
    </Page>
  )
}
