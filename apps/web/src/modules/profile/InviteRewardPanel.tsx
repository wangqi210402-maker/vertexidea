import { useEffect, useState } from 'react'
import { formatInviteYuan, type MyReferral } from '@vertexidea/shared'
import { Button } from '@vertexidea/ui'
import { ApiClientError } from '../../api/client'
import { fetchMyReferral } from '../../api/referral'
import { useApiGuard } from '../../hooks/useApiGuard'
import { formatDateTime } from '../../lib/datetime'
import styles from './profile.module.css'

export function InviteRewardPanel() {
  const { token, onError } = useApiGuard()
  const [book, setBook] = useState<'ledger' | 'people'>('ledger')
  const [ledgerPage, setLedgerPage] = useState(1)
  const [peoplePage, setPeoplePage] = useState(1)
  const [query, setQuery] = useState('')
  const [appliedQuery, setAppliedQuery] = useState('')
  const [data, setData] = useState<MyReferral | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    const handle = window.setTimeout(() => {
      const next = query.trim()
      setAppliedQuery((prev) => (prev === next ? prev : next))
    }, 250)
    return () => window.clearTimeout(handle)
  }, [query])

  useEffect(() => {
    setLedgerPage(1)
    setPeoplePage(1)
  }, [appliedQuery])

  useEffect(() => {
    if (!token) {
      setLoading(false)
      return
    }
    let alive = true
    setLoading(true)
    void fetchMyReferral(token, {
      ledgerPage,
      inviteePage: peoplePage,
      q: appliedQuery,
    })
      .then((next) => {
        if (!alive) return
        setData(next)
        setError(null)
      })
      .catch((err: unknown) => {
        if (!alive) return
        setError(
          err instanceof ApiClientError ? err.message : onError(err),
        )
      })
      .finally(() => {
        if (alive) setLoading(false)
      })
    return () => {
      alive = false
    }
  }, [token, ledgerPage, peoplePage, appliedQuery, onError])

  const link =
    data && typeof window !== 'undefined'
      ? `${window.location.origin}/register?code=${data.inviteCode}`
      : ''
  const onCopy = () => {
    if (!link) return
    void navigator.clipboard.writeText(link).then(
      () => {
        setCopied(true)
        window.setTimeout(() => setCopied(false), 1600)
      },
      () => setError('复制失败，请手动选择链接'),
    )
  }

  return (
    <section className={styles.panel}>
      <div className={styles.panelHead}>
        <h2 className={styles.panelTitle}>邀请奖励</h2>
        <span className={styles.panelHint}>100 积分 = 1 元</span>
      </div>
      {error ? <p className={`${styles.flash} ${styles.flashErr}`}>{error}</p> : null}
      {loading && !data ? (
        <p className={styles.rewardEmpty}>加载中…</p>
      ) : data ? (
        <>
          <div className={styles.rewardHero}>
            <div>
              <p className={styles.rewardKicker}>可提现</p>
              <p className={styles.rewardFigure}>
                <span className={styles.rewardPoints}>
                  {data.invitePointsBalance.toLocaleString('zh-CN')}
                </span>
                <span className={styles.rewardYuan}>
                  {formatInviteYuan(data.invitePointsBalance)}
                </span>
              </p>
              <p className={styles.rewardNote}>和生图积分分开</p>
            </div>
            <dl className={styles.rewardFacts}>
              <div>
                <dt>邀请人数</dt>
                <dd>{data.invitedCount.toLocaleString('zh-CN')}</dd>
              </div>
              <div>
                <dt>累计赠送</dt>
                <dd>
                  {data.invitePointsTotal.toLocaleString('zh-CN')}
                  <span>{formatInviteYuan(data.invitePointsTotal)}</span>
                </dd>
              </div>
              <div>
                <dt>奖励比例</dt>
                <dd>
                  {data.ratePercent}%
                  <span>{data.rateSource === 'user' ? '单独' : '全局'}</span>
                </dd>
              </div>
            </dl>
          </div>

          <div className={styles.rewardBlock}>
            <h3 className={styles.rewardLabel}>邀请链接</h3>
            <div className={styles.rewardLink}>
              <span className={styles.rewardCode}>{data.inviteCode}</span>
              <input
                className={styles.rewardLinkField}
                readOnly
                aria-label="邀请链接"
                value={link}
                onFocus={(event) => event.currentTarget.select()}
              />
              <Button size="sm" type="button" onClick={onCopy}>
                {copied ? '已复制' : '复制'}
              </Button>
            </div>
          </div>

          <ReferralBooks
            data={data}
            book={book}
            loading={loading}
            query={query}
            onQuery={setQuery}
            onBook={setBook}
            onLedgerPage={setLedgerPage}
            onPeoplePage={setPeoplePage}
          />
        </>
      ) : null}
    </section>
  )
}

function ReferralBooks({
  data,
  book,
  loading,
  query,
  onQuery,
  onBook,
  onLedgerPage,
  onPeoplePage,
}: {
  data: MyReferral
  book: 'ledger' | 'people'
  loading: boolean
  query: string
  onQuery: (value: string) => void
  onBook: (book: 'ledger' | 'people') => void
  onLedgerPage: (page: number) => void
  onPeoplePage: (page: number) => void
}) {
  const active = book === 'ledger' ? data.ledger : data.invitees
  const pages = Math.max(1, Math.ceil(active.total / active.pageSize))
  const page = Math.min(active.page, pages)
  const emptyCopy = loading
    ? '加载中…'
    : query.trim()
      ? '没有匹配的下级'
      : book === 'ledger'
        ? '还没有邀请赠送'
        : '还没有通过你的邀请码注册的用户'

  return (
    <div className={styles.rewardBooks}>
      <div className={styles.rewardToolbar}>
        <div className={styles.rewardSwitch} role="tablist" aria-label="邀请记录">
          <button
            type="button"
            role="tab"
            id="invite-tab-ledger"
            aria-selected={book === 'ledger'}
            aria-controls="invite-book"
            className={book === 'ledger' ? styles.rewardTabOn : styles.rewardTab}
            onClick={() => onBook('ledger')}
          >
            邀请流水
            <span>{data.ledger.total}</span>
          </button>
          <button
            type="button"
            role="tab"
            id="invite-tab-people"
            aria-selected={book === 'people'}
            aria-controls="invite-book"
            className={book === 'people' ? styles.rewardTabOn : styles.rewardTab}
            onClick={() => onBook('people')}
          >
            直属下级
            <span>{data.invitees.total}</span>
          </button>
        </div>
        <input
          className={styles.rewardSearch}
          value={query}
          aria-label="搜索下级"
          placeholder="搜索下级"
          onChange={(event) => onQuery(event.target.value)}
        />
      </div>

      <div
        className={styles.rewardBook}
        role="tabpanel"
        id="invite-book"
        aria-labelledby={book === 'ledger' ? 'invite-tab-ledger' : 'invite-tab-people'}
      >
        {active.items.length === 0 ? (
          <p className={styles.rewardEmpty}>{emptyCopy}</p>
        ) : book === 'ledger' ? (
          <>
            <div className={styles.rewardSheet} data-loading={loading ? '' : undefined}>
              <table className={styles.rewardTable}>
                <thead>
                  <tr>
                    <th>时间</th>
                    <th>下级</th>
                    <th className={styles.num}>消费积分</th>
                    <th className={styles.num}>赠送积分</th>
                    <th className={styles.num}>折合</th>
                    <th className={styles.num}>邀请余额</th>
                  </tr>
                </thead>
                <tbody>
                  {data.ledger.items.map((row) => (
                    <tr key={row.id}>
                      <td className={styles.rewardTime}>{formatDateTime(row.createdAt)}</td>
                      <td className={styles.rewardName} title={row.spenderDisplayName}>
                        {row.spenderDisplayName}
                      </td>
                      <td className={styles.num}>{row.spentPoints.toLocaleString('zh-CN')}</td>
                      <td className={`${styles.num} ${styles.rewardGain}`}>
                        +{row.giftPoints.toLocaleString('zh-CN')}
                      </td>
                      <td className={styles.num}>{formatInviteYuan(row.giftPoints)}</td>
                      <td className={styles.num}>{row.balanceAfter.toLocaleString('zh-CN')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className={styles.rewardCompact} data-loading={loading ? '' : undefined}>
              {data.ledger.items.map((row) => (
                <li key={row.id}>
                  <div className={styles.rewardCompactTop}>
                    <span className={styles.rewardCompactName} title={row.spenderDisplayName}>
                      {row.spenderDisplayName}
                    </span>
                    <span className={`${styles.num} ${styles.rewardGain}`}>
                      +{row.giftPoints.toLocaleString('zh-CN')}
                    </span>
                  </div>
                  <div className={styles.rewardCompactMeta}>
                    <span>{formatDateTime(row.createdAt)}</span>
                    <span>消费 {row.spentPoints.toLocaleString('zh-CN')}</span>
                    <span>{formatInviteYuan(row.giftPoints)}</span>
                    <span>余额 {row.balanceAfter.toLocaleString('zh-CN')}</span>
                  </div>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <>
            <div className={styles.rewardSheet} data-loading={loading ? '' : undefined}>
              <table className={styles.rewardTable}>
                <thead>
                  <tr>
                    <th>昵称</th>
                    <th>联系方式</th>
                    <th>注册时间</th>
                    <th className={styles.num}>已计入消费</th>
                    <th className={styles.num}>已赠送</th>
                    <th className={styles.num}>折合</th>
                  </tr>
                </thead>
                <tbody>
                  {data.invitees.items.map((row) => (
                    <tr key={row.id}>
                      <td className={styles.rewardName} title={row.displayName}>
                        {row.displayName}
                      </td>
                      <td className={styles.rewardName} title={row.phoneMasked || row.email || undefined}>
                        {row.phoneMasked || row.email || '—'}
                      </td>
                      <td className={styles.rewardTime}>{formatDateTime(row.createdAt)}</td>
                      <td className={styles.num}>{row.spentPoints.toLocaleString('zh-CN')}</td>
                      <td className={row.giftPoints > 0 ? `${styles.num} ${styles.rewardGain}` : styles.num}>
                        {row.giftPoints.toLocaleString('zh-CN')}
                      </td>
                      <td className={styles.num}>{formatInviteYuan(row.giftPoints)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className={styles.rewardCompact} data-loading={loading ? '' : undefined}>
              {data.invitees.items.map((row) => {
                const contact = row.phoneMasked || row.email || '—'
                return (
                  <li key={row.id}>
                    <div className={styles.rewardCompactTop}>
                      <span className={styles.rewardCompactName} title={row.displayName}>
                        {row.displayName}
                      </span>
                      <span className={row.giftPoints > 0 ? `${styles.num} ${styles.rewardGain}` : styles.num}>
                        {row.giftPoints.toLocaleString('zh-CN')}
                      </span>
                    </div>
                    <div className={styles.rewardCompactContact} title={contact}>
                      {contact}
                    </div>
                    <div className={styles.rewardCompactMeta}>
                      <span>{formatDateTime(row.createdAt)}</span>
                      <span>消费 {row.spentPoints.toLocaleString('zh-CN')}</span>
                      <span>{formatInviteYuan(row.giftPoints)}</span>
                    </div>
                  </li>
                )
              })}
            </ul>
          </>
        )}
        {active.total > active.pageSize ? (
          <div className={styles.rewardPager}>
            <span>
              共 {active.total.toLocaleString('zh-CN')} 条 · 第 {page} / {pages} 页
            </span>
            <div className={styles.rewardPagerBtns}>
              <Button
                size="sm"
                type="button"
                disabled={page <= 1 || loading}
                onClick={() =>
                  book === 'ledger'
                    ? onLedgerPage(Math.max(1, page - 1))
                    : onPeoplePage(Math.max(1, page - 1))
                }
              >
                上一页
              </Button>
              <Button
                size="sm"
                type="button"
                disabled={page >= pages || loading}
                onClick={() =>
                  book === 'ledger'
                    ? onLedgerPage(Math.min(pages, page + 1))
                    : onPeoplePage(Math.min(pages, page + 1))
                }
              >
                下一页
              </Button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  )
}
