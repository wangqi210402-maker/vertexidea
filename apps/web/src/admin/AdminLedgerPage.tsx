import { useEffect, useRef, useState } from 'react'
import {
  ADMIN_LEDGER_FLOW_LABEL,
  ADMIN_LEDGER_FLOWS,
  accountLabel,
  adminLedgerItemOptions,
  adminLedgerProjectOptions,
  type AdminLedgerEntry,
  type AdminLedgerFlow,
} from '@vertexidea/shared'
import {
  ChevronLeft,
  ChevronRight,
  Download,
  IconButton,
  Refresh,
  SearchField,
  Select,
} from '@vertexidea/ui'
import { ApiClientError } from '../api/client'
import { fetchAdminLedger, fetchAllAdminLedger } from '../api/admin'
import { useApiGuard } from '../hooks/useApiGuard'
import {
  createAutoRecoverLoad,
  RECOVERING_MESSAGE,
  type AutoRecoverController,
} from '../lib/auto-recover-load'
import { formatDateTime } from '../lib/datetime'
import { LedgerDateRange } from './LedgerDateRange'
import { buildAdminLedgerWorkbook, ledgerExportFilename } from './ledger-xlsx'
import styles from './admin.module.css'

const PAGE_SIZE = 50

type FlowFilter = '' | AdminLedgerFlow

function dash(value: string): string {
  return value.trim() ? value : '—'
}

export function AdminLedgerPage() {
  const { token, requireToken, onError } = useApiGuard()
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [userInput, setUserInput] = useState('')
  const [user, setUser] = useState('')
  const [flow, setFlow] = useState<FlowFilter>('')
  const [project, setProject] = useState('')
  const [item, setItem] = useState('')
  const [page, setPage] = useState(1)
  const [items, setItems] = useState<AdminLedgerEntry[]>([])
  const [total, setTotal] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [exporting, setExporting] = useState(false)
  const recoverRef = useRef<AutoRecoverController | null>(null)

  const flowValue = flow || undefined
  const projectOptions = adminLedgerProjectOptions(flowValue)
  const itemOptions = adminLedgerItemOptions(flowValue)

  useEffect(() => {
    const next = userInput.trim()
    const id = window.setTimeout(() => setUser(next), 300)
    return () => window.clearTimeout(id)
  }, [userInput])

  const queryRef = useRef({
    token,
    from,
    to,
    user,
    flow,
    project,
    item,
    page,
    onError,
  })
  queryRef.current = { token, from, to, user, flow, project, item, page, onError }

  useEffect(() => {
    let alive = true
    const controller = createAutoRecoverLoad({
      load: async () => {
        const current = queryRef.current
        if (!current.token) {
          if (!alive) return
          setItems([])
          setTotal(0)
          setLoading(false)
          return
        }
        const result = await fetchAdminLedger(current.token, {
          page: current.page,
          pageSize: PAGE_SIZE,
          from: current.from || undefined,
          to: current.to || undefined,
          user: current.user,
          flow: current.flow || undefined,
          project: current.project || undefined,
          item: current.item || undefined,
        })
        if (!alive) return
        setItems(result.items)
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
    recoverRef.current = controller
    setLoading(true)
    void controller.run().catch((err: unknown) => {
      if (!alive) return
      setLoading(false)
      if (err instanceof ApiClientError && err.isUnauthorized) return
      setError(queryRef.current.onError(err))
    })
    return () => {
      alive = false
      controller.dispose()
      if (recoverRef.current === controller) recoverRef.current = null
    }
  }, [token, from, to, user, flow, project, item, page])

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  const changeFlow = (next: FlowFilter) => {
    const nextFlow = next || undefined
    const projects = adminLedgerProjectOptions(nextFlow)
    const itemsForFlow = adminLedgerItemOptions(nextFlow)
    setFlow(next)
    setProject((current) => (current && projects.includes(current) ? current : ''))
    setItem((current) =>
      current && itemsForFlow.includes(current) ? current : '',
    )
    setPage(1)
  }

  const refresh = () => {
    setLoading(true)
    void recoverRef.current?.run().catch((err: unknown) => {
      setLoading(false)
      if (err instanceof ApiClientError && err.isUnauthorized) return
      setError(onError(err))
    })
  }

  const exportExcel = () => {
    setExporting(true)
    setError(null)
    void (async () => {
      try {
        const current = requireToken()
        const rows = await fetchAllAdminLedger(current, {
          from: from || undefined,
          to: to || undefined,
          user: userInput.trim(),
          flow: flow || undefined,
          project: project || undefined,
          item: item || undefined,
        })
        if (rows.length === 0) {
          setError('当前筛选下没有可导出的记录')
          return
        }
        const blob = await buildAdminLedgerWorkbook(rows)
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = ledgerExportFilename(from, to)
        a.click()
        URL.revokeObjectURL(url)
      } catch (err) {
        if (err instanceof ApiClientError && err.isUnauthorized) return
        setError(onError(err))
      } finally {
        setExporting(false)
      }
    })()
  }

  return (
    <div>
      <div className={styles.pageHead}>
        <div className={styles.ledgerFilters}>
          <LedgerDateRange
            from={from}
            to={to}
            onChange={(nextFrom, nextTo) => {
              setFrom(nextFrom)
              setTo(nextTo)
              setPage(1)
            }}
          />
          <SearchField
            className={styles.ledgerUser}
            value={userInput}
            onChange={(e) => {
              setUserInput(e.target.value)
              setPage(1)
            }}
            onClear={() => {
              setUserInput('')
              setPage(1)
            }}
            placeholder="用户"
            aria-label="用户"
          />
          <Select
            className={styles.ledgerFilter}
            aria-label="类别"
            value={flow}
            onChange={(e) => changeFlow(e.target.value as FlowFilter)}
          >
            <option value="">全部类别</option>
            {ADMIN_LEDGER_FLOWS.map((id) => (
              <option key={id} value={id}>
                {ADMIN_LEDGER_FLOW_LABEL[id]}
              </option>
            ))}
          </Select>
          <Select
            className={styles.ledgerFilter}
            aria-label="类目"
            value={item}
            disabled={itemOptions.length === 0}
            onChange={(e) => {
              setItem(e.target.value)
              setPage(1)
            }}
          >
            <option value="">全部类目</option>
            {itemOptions.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </Select>
          <Select
            className={styles.ledgerFilter}
            aria-label="项目名称"
            value={project}
            onChange={(e) => {
              setProject(e.target.value)
              setPage(1)
            }}
          >
            <option value="">全部项目</option>
            {projectOptions.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </Select>
        </div>
        <div className={styles.pageActions}>
          <IconButton
            icon={Download}
            aria-label="导出 Excel"
            iconSize={16}
            disabled={exporting || (!loading && total === 0)}
            onClick={exportExcel}
          />
          <IconButton
            icon={Refresh}
            aria-label="刷新"
            iconSize={16}
            disabled={loading}
            onClick={refresh}
          />
        </div>
      </div>

      {error ? <p className={styles.errorText}>{error}</p> : null}

      <div className={styles.panel}>
        <div className={styles.panelHead}>
          <h2 className={styles.panelTitle}>全局流水</h2>
          <span className={styles.cellMeta}>
            {loading && items.length === 0 ? '加载中…' : `${total} 条`}
          </span>
        </div>
        {loading && items.length === 0 ? (
          <p className={styles.stateBlock}>加载中…</p>
        ) : items.length === 0 ? (
          <p className={styles.empty}>暂无流水</p>
        ) : (
          <>
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>时间</th>
                    <th>类别</th>
                    <th>用户</th>
                    <th>项目名称</th>
                    <th>类目</th>
                    <th>变动</th>
                    <th>余额</th>
                    <th>备注</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((row) => (
                    <tr key={row.id}>
                      <td className={styles.cellMeta}>
                        {formatDateTime(row.createdAt)}
                      </td>
                      <td>{ADMIN_LEDGER_FLOW_LABEL[row.flow]}</td>
                      <td>
                        <div className={styles.cellMain}>
                          <span className={styles.cellTitle}>
                            {row.userDisplayName}
                          </span>
                          <span className={styles.cellMeta}>
                            {accountLabel({
                              phoneMasked: row.userPhoneMasked,
                              email: row.userEmail,
                            })}
                          </span>
                        </div>
                      </td>
                      <td>
                        <span className={styles.cellTitle}>{row.projectName}</span>
                      </td>
                      <td className={styles.cellMeta}>{dash(row.itemName)}</td>
                      <td>
                        <span
                          className={
                            row.delta >= 0 ? styles.deltaPos : styles.deltaNeg
                          }
                        >
                          {row.delta > 0 ? '+' : ''}
                          {row.delta.toLocaleString('zh-CN')}
                        </span>
                      </td>
                      <td className={styles.mono}>
                        {row.balanceAfter.toLocaleString('zh-CN')}
                      </td>
                      <td className={`${styles.cellMeta} ${styles.noteCell}`}>
                        {row.note ?? '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className={styles.pager}>
              <span className={styles.cellMeta}>
                共 {total} 条 · 第 {page} / {totalPages} 页
              </span>
              <div className={styles.pagerBtns}>
                <IconButton
                  icon={ChevronLeft}
                  aria-label="上一页"
                  disabled={page <= 1 || loading}
                  onClick={() => setPage((current) => Math.max(1, current - 1))}
                />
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
          </>
        )}
      </div>
    </div>
  )
}
