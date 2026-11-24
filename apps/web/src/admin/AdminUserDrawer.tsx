import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type {
  AdminLedgerEntry,
  AdminLedgerFlow,
  AdminUserRow,
  InviteLedgerEntry,
} from '@vertexidea/shared'
import {
  ADMIN_LEDGER_FLOW_LABEL,
  ADMIN_LEDGER_FLOWS,
  adminLedgerItemOptions,
  adminLedgerProjectOptions,
  assertPasswordCharset,
  formatInviteYuan,
  jobLedgerLabels,
  normalizeCnMobile,
  stripHan,
} from '@vertexidea/shared'
import {
  Badge,
  Button,
  ChevronLeft,
  ChevronRight,
  Dialog,
  IconButton,
  Input,
  ModalConfirm,
  Refresh,
  Select,
} from '@vertexidea/ui'
import { ApiClientError } from '../api/client'
import {
  adjustAdminUserPoints,
  assignAdminUserPhone,
  fetchAdminInviteLedger,
  fetchAdminLedger,
  patchAdminUserReferralRate,
  patchAdminUserStatus,
  resetAdminUserPassword,
} from '../api/admin'
import { useAuth } from '../auth/AuthContext'
import { useApiGuard } from '../hooks/useApiGuard'
import {
  createAutoRecoverLoad,
  RECOVERING_MESSAGE,
  type AutoRecoverController,
} from '../lib/auto-recover-load'
import { formatDate, formatDateTime } from '../lib/datetime'
import { LedgerDateRange } from './LedgerDateRange'
import styles from './admin.module.css'

type FlowFilter = '' | AdminLedgerFlow

const LEDGER_PAGE_SIZE = 50

function contactLine(user: AdminUserRow): string {
  const parts = [user.phone, user.email].filter(
    (part): part is string => Boolean(part && part.trim()),
  )
  return parts.join(' · ') || '未绑定'
}

function roleLabel(role: AdminUserRow['role']): string {
  if (role === 'admin') return '管理员'
  if (role === 'agent') return '代理'
  if (role === 'operator') return '运营'
  return '用户'
}

function formatPoints(value: number): string {
  return value.toLocaleString('zh-CN')
}

function shortcutNames(ids: readonly string[]): string {
  if (ids.length === 0) return '—'
  return ids
    .map((id) => jobLedgerLabels('imagegen', id).projectName)
    .join(' · ')
}

function dash(value: string): string {
  return value.trim() ? value : '—'
}

type Props = {
  user: AdminUserRow | null
  onClose: () => void
  onUserUpdated: (next: AdminUserRow) => void
}

export function AdminUserDrawer({ user, onClose, onUserUpdated }: Props) {
  if (!user) return null
  return (
    <UserOpsDialog
      key={user.id}
      user={user}
      onClose={onClose}
      onUserUpdated={onUserUpdated}
    />
  )
}

function UserOpsDialog({
  user,
  onClose,
  onUserUpdated,
}: {
  user: AdminUserRow
  onClose: () => void
  onUserUpdated: (next: AdminUserRow) => void
}) {
  const { user: me } = useAuth()
  const { requireToken, onError } = useApiGuard()

  const [password, setPassword] = useState('')
  const [passwordConfirm, setPasswordConfirm] = useState('')
  const [passwordMsg, setPasswordMsg] = useState<string | null>(null)
  const [passwordBusy, setPasswordBusy] = useState(false)

  const [phone, setPhone] = useState('')
  const [phoneMsg, setPhoneMsg] = useState<string | null>(null)
  const [phoneBusy, setPhoneBusy] = useState(false)

  const [direction, setDirection] = useState<'grant' | 'deduct'>('grant')
  const [amount, setAmount] = useState('')
  const [reason, setReason] = useState('')
  const [pointsMsg, setPointsMsg] = useState<string | null>(null)
  const [pointsBusy, setPointsBusy] = useState(false)

  const [statusConfirmOpen, setStatusConfirmOpen] = useState(false)
  const [statusBusy, setStatusBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [avatarOk, setAvatarOk] = useState(true)
  const [ledgerReload, setLedgerReload] = useState(0)
  const [panel, setPanel] = useState<'account' | 'ledger' | 'invite'>('account')

  const isSelf = me != null && me.id === user.id
  const suspending = user.status === 'active'
  const parsedAmount = Number(amount)
  const parsedDelta =
    Number.isInteger(parsedAmount) && parsedAmount > 0
      ? direction === 'deduct'
        ? -parsedAmount
        : parsedAmount
      : 0
  const preview = parsedDelta !== 0 ? user.pointsBalance + parsedDelta : null
  const phoneNow = user.phone?.trim() || user.phoneMasked?.trim() || '未绑定'

  const facts: {
    label: string
    value: string
    mono?: boolean
    wide?: boolean
  }[] = [
    { label: '用户 ID', value: user.id, mono: true },
    {
      label: '手机',
      value: user.phone?.trim() || user.phoneMasked?.trim() || '未绑定',
      mono: Boolean(user.phone || user.phoneMasked),
    },
    { label: '邮箱', value: user.email?.trim() || '未绑定' },
    { label: '套餐', value: user.planName || '—' },
    { label: '到期', value: formatDate(user.planExpiresAt), mono: true },
    { label: '导出', value: user.exportImageFormat.toUpperCase(), mono: true },
    { label: '创建', value: formatDateTime(user.createdAt), mono: true },
    { label: '邀请码', value: user.inviteCode, mono: true },
    { label: '上级', value: user.invitedByDisplayName || '无' },
    { label: '直属下级', value: String(user.directInviteeCount) },
    {
      label: '邀请积分',
      value: `${formatPoints(user.invitePointsBalance)}（${formatInviteYuan(user.invitePointsBalance)}）`,
    },
    { label: '快捷', value: shortcutNames(user.imagegenShortcutIds), wide: true },
  ]

  const confirmStatus = async () => {
    setStatusBusy(true)
    setActionError(null)
    try {
      const token = requireToken()
      const nextStatus = suspending ? 'suspended' : 'active'
      const next = await patchAdminUserStatus(
        token,
        user.id,
        { status: nextStatus },
        crypto.randomUUID(),
      )
      onUserUpdated(next)
      setStatusConfirmOpen(false)
    } catch (err) {
      setActionError(onError(err))
    } finally {
      setStatusBusy(false)
    }
  }

  const submitPassword = async () => {
    setPasswordMsg(null)
    setActionError(null)
    try {
      assertPasswordCharset(password)
      assertPasswordCharset(passwordConfirm)
    } catch (err) {
      setPasswordMsg(err instanceof Error ? err.message : '密码不能包含中文')
      return
    }
    if (password.length < 8) {
      setPasswordMsg('新密码至少 8 位')
      return
    }
    if (password !== passwordConfirm) {
      setPasswordMsg('两次输入不一致')
      return
    }
    setPasswordBusy(true)
    try {
      const token = requireToken()
      await resetAdminUserPassword(
        token,
        user.id,
        { newPassword: password },
        crypto.randomUUID(),
      )
      setPassword('')
      setPasswordConfirm('')
      setPasswordMsg('已重置')
    } catch (err) {
      setActionError(onError(err))
    } finally {
      setPasswordBusy(false)
    }
  }

  const submitPhone = async () => {
    setPhoneMsg(null)
    setActionError(null)
    if (!normalizeCnMobile(phone)) {
      setPhoneMsg('请输入 11 位大陆手机号')
      return
    }
    setPhoneBusy(true)
    try {
      const token = requireToken()
      const next = await assignAdminUserPhone(
        token,
        user.id,
        { phone },
        crypto.randomUUID(),
      )
      onUserUpdated(next)
      setPhone('')
      setPhoneMsg('已写入')
    } catch (err) {
      setActionError(onError(err))
    } finally {
      setPhoneBusy(false)
    }
  }

  const submitPoints = async () => {
    setPointsMsg(null)
    setActionError(null)
    if (parsedDelta === 0) {
      setPointsMsg('请填写大于 0 的整数')
      return
    }
    if (!reason.trim()) {
      setPointsMsg('请填写原因')
      return
    }
    setPointsBusy(true)
    try {
      const token = requireToken()
      const next = await adjustAdminUserPoints(
        token,
        user.id,
        { delta: parsedDelta, reason: reason.trim() },
        crypto.randomUUID(),
      )
      onUserUpdated(next)
      setAmount('')
      setReason('')
      setPointsMsg('已调整')
      setLedgerReload((n) => n + 1)
    } catch (err) {
      setActionError(onError(err))
    } finally {
      setPointsBusy(false)
    }
  }

  // Portal past AppShell overflow/sidebar stacking: shared Dialog/ModalConfirm
  // are position:fixed without their own portal (same pattern as AssetsPage).
  return createPortal(
    <>
      <Dialog
        open
        fit
        size="lg"
        className={styles.userDialog}
        title={user.displayName}
        onClose={() => {
          if (statusConfirmOpen) return
          onClose()
        }}
      >
        <div className={styles.userDialogBody}>
          <div className={styles.userTabs} role="tablist" aria-label="用户详情">
            <button
              type="button"
              role="tab"
              aria-selected={panel === 'account'}
              className={
                panel === 'account'
                  ? `${styles.userTab} ${styles.userTabOn}`
                  : styles.userTab
              }
              onClick={() => setPanel('account')}
            >
              账户信息
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={panel === 'ledger'}
              className={
                panel === 'ledger'
                  ? `${styles.userTab} ${styles.userTabOn}`
                  : styles.userTab
              }
              onClick={() => setPanel('ledger')}
            >
              积分流水
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={panel === 'invite'}
              className={
                panel === 'invite'
                  ? `${styles.userTab} ${styles.userTabOn}`
                  : styles.userTab
              }
              onClick={() => setPanel('invite')}
            >
              邀请积分
            </button>
          </div>

          {panel === 'account' ? (
          <div className={styles.userTabAccount} role="tabpanel">
          <div className={styles.userProfile} aria-label="用户资料">
            <div className={styles.userIdentityCol}>
              <div className={styles.userIdentity}>
                {user.avatarUrl && avatarOk ? (
                  <img
                    src={user.avatarUrl}
                    alt=""
                    className={styles.userAvatar}
                    onError={() => setAvatarOk(false)}
                  />
                ) : null}
                <div className={styles.userPointsBlock}>
                  <span className={styles.opLabel}>积分</span>
                  <span className={styles.userPointsValue}>
                    {formatPoints(user.pointsBalance)}
                  </span>
                </div>
              </div>
              <div className={styles.userSideBadges}>
                <Badge
                  tone={
                    user.role === 'admin'
                      ? 'accent'
                      : user.role === 'agent'
                        ? 'ok'
                        : 'neutral'
                  }
                >
                  {roleLabel(user.role)}
                </Badge>
                <Badge tone={user.status === 'active' ? 'ok' : 'warn'}>
                  {user.status === 'active' ? '正常' : '停用'}
                </Badge>
              </div>
            </div>

            <dl className={styles.userFacts}>
              {facts.map((fact) => (
                <div
                  key={fact.label}
                  className={
                    fact.wide
                      ? `${styles.userFact} ${styles.userFactWide}`
                      : styles.userFact
                  }
                >
                  <dt>{fact.label}</dt>
                  <dd
                    className={fact.mono ? styles.mono : undefined}
                    title={fact.value}
                  >
                    {fact.value}
                  </dd>
                </div>
              ))}
            </dl>
          </div>

          <div className={styles.userOps}>
            {actionError ? (
              <p className={styles.userOpsError}>{actionError}</p>
            ) : null}

            <div className={styles.opRow}>
              <span className={styles.opTitle}>账户</span>
              <p className={styles.opHint}>
                {suspending && isSelf
                  ? '不能停用当前登录账号'
                  : suspending
                    ? '停用后无法登录'
                    : '恢复后可以登录'}
              </p>
              <Button
                size="sm"
                className={styles.opAction}
                variant={suspending ? 'danger' : 'primary'}
                disabled={statusBusy || (suspending && isSelf)}
                onClick={() => setStatusConfirmOpen(true)}
              >
                {suspending ? '停用账户' : '恢复账户'}
              </Button>
            </div>

            <form
              className={styles.opRow}
              autoComplete="off"
              onSubmit={(event) => {
                event.preventDefault()
                void submitPhone()
              }}
            >
              <span className={styles.opTitle}>手机</span>
              <Input
                aria-label="手机号"
                inputMode="numeric"
                autoComplete="off"
                value={phone}
                onChange={(e) =>
                  setPhone(e.target.value.replace(/\D/g, '').slice(0, 11))
                }
                placeholder={phoneNow === '未绑定' ? '11 位手机号' : `当前 ${phoneNow}`}
              />
              <Button
                size="sm"
                className={styles.opAction}
                type="submit"
                disabled={phoneBusy || phone.length !== 11}
              >
                {phoneBusy ? '保存中' : '保存手机'}
              </Button>
              {phoneMsg ? (
                <p
                  className={
                    phoneMsg === '已写入'
                      ? `${styles.opMsg} ${styles.successText}`
                      : `${styles.opMsg} ${styles.inlineWarn}`
                  }
                >
                  {phoneMsg === '已写入' ? '已保存' : phoneMsg}
                </p>
              ) : null}
            </form>

            <form
              className={styles.opRow}
              autoComplete="off"
              onSubmit={(event) => {
                event.preventDefault()
                void submitPassword()
              }}
            >
              <span className={styles.opTitle}>密码</span>
              <div className={styles.opFields}>
                <Input
                  aria-label="新密码"
                  type="password"
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(stripHan(e.target.value))}
                  placeholder="新密码，至少 8 位"
                />
                <Input
                  aria-label="再输入一次新密码"
                  type="password"
                  autoComplete="new-password"
                  value={passwordConfirm}
                  onChange={(e) => setPasswordConfirm(stripHan(e.target.value))}
                  placeholder="再输入一次"
                />
              </div>
              <Button
                size="sm"
                className={styles.opAction}
                type="submit"
                disabled={passwordBusy || password.length < 8}
              >
                {passwordBusy ? '重置中' : '重置密码'}
              </Button>
              {passwordMsg ? (
                <p
                  className={
                    passwordMsg === '已重置'
                      ? `${styles.opMsg} ${styles.successText}`
                      : `${styles.opMsg} ${styles.inlineWarn}`
                  }
                >
                  {passwordMsg}
                </p>
              ) : null}
            </form>

            <form
              className={styles.opRow}
              autoComplete="off"
              onSubmit={(event) => {
                event.preventDefault()
                void submitPoints()
              }}
            >
              <span className={styles.opTitle}>积分</span>
              <div className={styles.opFields}>
                <Select
                  aria-label="调整方向"
                  className={styles.opDirection}
                  value={direction}
                  onChange={(event) =>
                    setDirection(
                      event.target.value === 'deduct' ? 'deduct' : 'grant',
                    )
                  }
                >
                  <option value="grant">增加</option>
                  <option value="deduct">扣减</option>
                </Select>
                <Input
                  className={styles.opAmount}
                  aria-label="数量"
                  inputMode="numeric"
                  value={amount}
                  onChange={(e) =>
                    setAmount(e.target.value.replace(/\D/g, '').slice(0, 9))
                  }
                  placeholder="数量"
                />
                <Input
                  className={styles.opReason}
                  aria-label="原因"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="原因，会记入流水备注"
                />
              </div>
              <Button
                size="sm"
                className={styles.opAction}
                type="submit"
                variant="primary"
                disabled={pointsBusy || parsedDelta === 0 || !reason.trim()}
              >
                {pointsBusy ? '提交中' : '确认调整'}
              </Button>
              {pointsMsg || preview != null ? (
                <p
                  className={
                    pointsMsg === '已调整'
                      ? `${styles.opMsg} ${styles.successText}`
                      : pointsMsg
                        ? `${styles.opMsg} ${styles.inlineWarn}`
                        : styles.opMsg
                  }
                >
                  {pointsMsg === '已调整'
                    ? '已记入流水'
                    : pointsMsg
                      ? pointsMsg
                      : `调整后余额 ${formatPoints(preview ?? 0)}`}
                </p>
              ) : null}
            </form>
          </div>
          </div>
          ) : panel === 'ledger' ? (
          <div className={styles.userTabPanel} role="tabpanel">
            <UserLedger userId={user.id} reloadToken={ledgerReload} />
          </div>
          ) : (
          <div className={styles.userTabPanel} role="tabpanel">
            <UserInvite
              user={user}
              onUserUpdated={onUserUpdated}
            />
          </div>
          )}
        </div>
      </Dialog>

      <ModalConfirm
        open={statusConfirmOpen}
        title={suspending ? '确认停用账户？' : '确认恢复账户？'}
        description={
          suspending
            ? `将停用 ${user.displayName}（${contactLine(user)}）。`
            : `将恢复 ${user.displayName}（${contactLine(user)}）。`
        }
        confirmLabel={suspending ? '停用' : '恢复'}
        danger={suspending}
        busy={statusBusy}
        onConfirm={() => void confirmStatus()}
        onCancel={() => setStatusConfirmOpen(false)}
      />
    </>,
    document.body,
  )
}

function UserLedger({
  userId,
  reloadToken,
}: {
  userId: string
  reloadToken: number
}) {
  const { token, onError } = useApiGuard()
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [flow, setFlow] = useState<FlowFilter>('')
  const [project, setProject] = useState('')
  const [item, setItem] = useState('')
  const [page, setPage] = useState(1)
  const [items, setItems] = useState<AdminLedgerEntry[]>([])
  const [total, setTotal] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [seenReload, setSeenReload] = useState(reloadToken)
  if (reloadToken !== seenReload) {
    setSeenReload(reloadToken)
    if (reloadToken > 0) {
      setFlow('')
      setPage(1)
      setItems([])
      setTotal(0)
    }
  }
  const recoverRef = useRef<AutoRecoverController | null>(null)
  const flowValue = flow || undefined
  const projectOptions = adminLedgerProjectOptions(flowValue)
  const itemOptions = adminLedgerItemOptions(flowValue)
  const queryRef = useRef({
    token,
    userId,
    from,
    to,
    flow,
    project,
    item,
    page,
    onError,
  })
  queryRef.current = {
    token,
    userId,
    from,
    to,
    flow,
    project,
    item,
    page,
    onError,
  }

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
          userId: current.userId,
          from: current.from || undefined,
          to: current.to || undefined,
          flow: current.flow || undefined,
          project: current.project || undefined,
          item: current.item || undefined,
          page: current.page,
          pageSize: LEDGER_PAGE_SIZE,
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
  }, [token, userId, from, to, flow, project, item, page, reloadToken])

  const totalPages = Math.max(1, Math.ceil(total / LEDGER_PAGE_SIZE))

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

  return (
    <section className={styles.userLedger} aria-label="积分流水">
      <div className={styles.userLedgerHead}>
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
          <Select
            className={styles.ledgerFilter}
            aria-label="类别"
            value={flow}
            onChange={(event) => changeFlow(event.target.value as FlowFilter)}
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
            onChange={(event) => {
              setItem(event.target.value)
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
            onChange={(event) => {
              setProject(event.target.value)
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
        <div className={styles.userLedgerTools}>
          <span className={styles.cellMeta}>
            {loading && items.length === 0 ? '加载中…' : `${total} 条`}
          </span>
          <IconButton
            icon={Refresh}
            aria-label="刷新"
            iconSize={16}
            disabled={loading}
            onClick={refresh}
          />
        </div>
      </div>

      {error && items.length > 0 ? (
        <p
          className={
            error === RECOVERING_MESSAGE
              ? styles.userLedgerBannerMute
              : styles.userLedgerBanner
          }
        >
          {error}
        </p>
      ) : null}

      {loading && items.length === 0 ? (
        <p className={styles.userLedgerState}>加载中…</p>
      ) : error && items.length === 0 ? (
        <p
          className={
            error === RECOVERING_MESSAGE
              ? styles.userLedgerState
              : styles.userLedgerStateError
          }
        >
          {error}
        </p>
      ) : items.length === 0 ? (
        <p className={styles.userLedgerState}>暂无流水</p>
      ) : (
        <div className={styles.userLedgerScroll}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>时间</th>
                <th>类别</th>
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
      )}

      {items.length > 0 ? (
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
      ) : null}
    </section>
  )
}

function UserInvite({
  user,
  onUserUpdated,
}: {
  user: AdminUserRow
  onUserUpdated: (next: AdminUserRow) => void
}) {
  const { token, onError } = useApiGuard()
  const rateStamp = `${user.id}:${user.referralRatePercent ?? ''}`
  const [seenRate, setSeenRate] = useState(rateStamp)
  const [rateText, setRateText] = useState(
    user.referralRatePercent == null ? '' : String(user.referralRatePercent),
  )
  if (rateStamp !== seenRate) {
    setSeenRate(rateStamp)
    setRateText(
      user.referralRatePercent == null ? '' : String(user.referralRatePercent),
    )
  }
  const [rateBusy, setRateBusy] = useState(false)
  const [rateMsg, setRateMsg] = useState<string | null>(null)
  const [page, setPage] = useState(1)
  const [items, setItems] = useState<InviteLedgerEntry[]>([])
  const [total, setTotal] = useState(0)
  const [pageSize, setPageSize] = useState(20)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!token) {
      setLoading(false)
      return
    }
    let alive = true
    setLoading(true)
    void fetchAdminInviteLedger(token, user.id, page)
      .then((next) => {
        if (!alive) return
        setItems(next.items)
        setTotal(next.total)
        setPageSize(next.pageSize)
        setError(null)
      })
      .catch((err: unknown) => {
        if (!alive) return
        setError(err instanceof ApiClientError ? err.message : onError(err))
      })
      .finally(() => {
        if (alive) setLoading(false)
      })
    return () => {
      alive = false
    }
  }, [token, user.id, page, onError])

  const totalPages = Math.max(1, Math.ceil(total / pageSize))

  const saveRate = async () => {
    const trimmed = rateText.trim()
    const ratePercent =
      trimmed === ''
        ? null
        : Number(trimmed)
    if (
      ratePercent !== null &&
      (!Number.isInteger(ratePercent) || ratePercent < 0 || ratePercent > 100)
    ) {
      setRateMsg('比例须为 0 到 100 的整数，留空则跟随全局')
      return
    }
    if (!token) return
    setRateBusy(true)
    setRateMsg(null)
    try {
      const next = await patchAdminUserReferralRate(
        token,
        user.id,
        { ratePercent },
        crypto.randomUUID(),
      )
      onUserUpdated(next)
      setRateMsg(ratePercent == null ? '已改为跟随全局' : '已保存单独比例')
    } catch (err) {
      setRateMsg(err instanceof ApiClientError ? err.message : onError(err))
    } finally {
      setRateBusy(false)
    }
  }

  return (
    <section>
      <form
        className={styles.inviteRate}
        onSubmit={(event) => {
          event.preventDefault()
          void saveRate()
        }}
      >
        <span className={styles.cellMeta}>
          单独比例，当前生效 {user.effectiveReferralRatePercent}%
        </span>
        <Input
          aria-label="单独邀请赠送比例"
          inputMode="numeric"
          className={styles.rateInput}
          value={rateText}
          placeholder="跟随全局"
          onChange={(event) =>
            setRateText(event.target.value.replace(/\D/g, '').slice(0, 3))
          }
        />
        <span className={styles.cellMeta}>%</span>
        <Button size="sm" type="submit" disabled={rateBusy}>
          {rateBusy ? '保存中…' : '保存'}
        </Button>
        {rateMsg ? <span className={styles.cellMeta}>{rateMsg}</span> : null}
      </form>
      {error ? <p className={styles.errorText}>{error}</p> : null}
      {loading && items.length === 0 ? (
        <p className={styles.stateBlock}>加载中…</p>
      ) : items.length === 0 ? (
        <p className={styles.empty}>还没有邀请赠送</p>
      ) : (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>时间</th>
                <th>下级</th>
                <th>消费积分</th>
                <th>赠送积分</th>
                <th>折合</th>
                <th>邀请余额</th>
              </tr>
            </thead>
            <tbody>
              {items.map((row) => (
                <tr key={row.id}>
                  <td className={styles.mono}>{formatDateTime(row.createdAt)}</td>
                  <td>{row.spenderDisplayName}</td>
                  <td className={styles.mono}>
                    {row.spentPoints.toLocaleString('zh-CN')}
                  </td>
                  <td className={styles.mono}>
                    {row.giftPoints.toLocaleString('zh-CN')}
                  </td>
                  <td className={styles.mono}>{formatInviteYuan(row.giftPoints)}</td>
                  <td className={styles.mono}>
                    {row.balanceAfter.toLocaleString('zh-CN')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {total > pageSize ? (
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
      ) : null}
    </section>
  )
}
