import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
} from 'react'
import {
  formatPointsLedgerEntry,
  assertPasswordCharset,
  stripHan,
  type PointsLedgerEntry,
  type PointsLedgerKind,
} from '@vertexidea/shared'
import {
  Avatar,
  Button,
  ChevronLeft,
  ChevronRight,
  Chip,
  Download,
  Field,
  IconButton,
  Image,
  Input,
  Page,
  Select,
} from '@vertexidea/ui'
import {
  bindPhone,
  changePassword,
  fetchPointsLedger,
  updateMe,
} from '../../api/me'
import { useAuth } from '../../auth/AuthContext'
import { useApiGuard } from '../../hooks/useApiGuard'
import type { ModulePageProps } from '../../registry'
import styles from './profile.module.css'

const PAGE_SIZE = 8
const DEMO_SMS = '123456'

type ModalKind = 'phone' | 'password' | null
type RangeDays = 0 | 7 | 30

function formatAmt(delta: number): string {
  const abs = Math.abs(delta).toLocaleString('zh-CN')
  return delta > 0 ? `+${abs}` : `−${abs}`
}

function formatWhen(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  const hh = String(d.getHours()).padStart(2, '0')
  const mi = String(d.getMinutes()).padStart(2, '0')
  return `${mm}-${dd} ${hh}:${mi}`
}

function exportCsv(rows: PointsLedgerEntry[]): void {
  const header = ['时间', '项目名称', '扣费类目', '变动', '余额']
  const lines = rows.map((r) => {
    const label = formatPointsLedgerEntry(r)
    return [
      r.createdAt,
      label.projectName,
      label.category,
      String(r.delta),
      String(r.balanceAfter),
    ]
      .map((cell) => `"${cell.replaceAll('"', '""')}"`)
      .join(',')
  })
  const csv = `\uFEFF${[header.join(','), ...lines].join('\n')}`
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `points-ledger-${new Date().toISOString().slice(0, 10)}.csv`
  a.click()
  URL.revokeObjectURL(url)
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error ?? new Error('read failed'))
    reader.readAsDataURL(file)
  })
}

export default function ProfilePage(_props: ModulePageProps) {
  const { user, setUser, logout } = useAuth()
  const { requireToken, onError } = useApiGuard()
  const avatarInputId = useId()
  const fileRef = useRef<HTMLInputElement>(null)

  const [editingNick, setEditingNick] = useState(false)
  const [nickDraft, setNickDraft] = useState(user?.displayName ?? '')
  const [modal, setModal] = useState<ModalKind>(null)

  const [phone, setPhone] = useState('')
  const [code, setCode] = useState(DEMO_SMS)
  const [smsCooldown, setSmsCooldown] = useState(0)

  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')

  const [kind, setKind] = useState<PointsLedgerKind>('all')
  const [rangeDays, setRangeDays] = useState<RangeDays>(0)
  const [page, setPage] = useState(1)
  const [ledger, setLedger] = useState<PointsLedgerEntry[]>([])
  const [total, setTotal] = useState(0)
  const [ledgerLoading, setLedgerLoading] = useState(true)

  const [pending, setPending] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setNickDraft(user?.displayName ?? '')
  }, [user?.displayName])

  useEffect(() => {
    if (smsCooldown <= 0) return
    const t = window.setTimeout(() => setSmsCooldown((c) => c - 1), 1000)
    return () => window.clearTimeout(t)
  }, [smsCooldown])

  useEffect(() => {
    if (!modal) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setModal(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [modal])

  const loadLedger = useCallback(async () => {
    setLedgerLoading(true)
    setError(null)
    try {
      const token = requireToken()
      const result = await fetchPointsLedger(token, {
        page,
        pageSize: PAGE_SIZE,
        kind,
        rangeDays: rangeDays || undefined,
      })
      setLedger(result.items)
      setTotal(result.total)
    } catch (err) {
      setError(onError(err))
      setLedger([])
      setTotal(0)
    } finally {
      setLedgerLoading(false)
    }
  }, [requireToken, onError, page, kind, rangeDays])

  useEffect(() => {
    void loadLedger()
  }, [loadLedger])

  const run = async (key: string, fn: () => Promise<void>) => {
    setPending(key)
    setMessage(null)
    setError(null)
    try {
      await fn()
    } catch (err) {
      setError(onError(err))
    } finally {
      setPending(null)
    }
  }

  const onSaveNick = () => {
    const next = nickDraft.trim()
    if (!next || next === user?.displayName) {
      setEditingNick(false)
      setNickDraft(user?.displayName ?? '')
      return
    }
    void run('nick', async () => {
      const token = requireToken()
      const updated = await updateMe(
        token,
        { displayName: next },
        crypto.randomUUID(),
      )
      setUser(updated)
      setEditingNick(false)
      setMessage('昵称已更新')
    })
  }

  const onPickAvatar = () => {
    fileRef.current?.click()
  }

  const onAvatarFile = (file: File | undefined) => {
    if (!file || !file.type.startsWith('image/')) {
      setError('请选择图片文件')
      return
    }
    void run('avatar', async () => {
      const dataUrl = await readFileAsDataUrl(file)
      const token = requireToken()
      const updated = await updateMe(
        token,
        { avatarUrl: dataUrl },
        crypto.randomUUID(),
      )
      setUser(updated)
      setMessage('头像已更新')
    })
  }

  const openPhone = () => {
    setPhone('')
    setCode(DEMO_SMS)
    setSmsCooldown(0)
    setModal('phone')
    setError(null)
    setMessage(null)
  }

  const openPassword = () => {
    setCurrentPassword('')
    setNewPassword('')
    setConfirmPassword('')
    setModal('password')
    setError(null)
    setMessage(null)
  }

  const onSendSms = () => {
    const digits = phone.replace(/\D/g, '')
    if (digits.length !== 11) {
      setError('请输入 11 位手机号')
      return
    }
    setError(null)
    setCode(DEMO_SMS)
    setSmsCooldown(60)
    setMessage('验证码已发送（演示码 123456）')
  }

  const onBindPhone = (e: FormEvent) => {
    e.preventDefault()
    void run('phone', async () => {
      const token = requireToken()
      const next = await bindPhone(
        token,
        { phone, code },
        crypto.randomUUID(),
      )
      setUser(next)
      setModal(null)
      setMessage('手机已绑定')
    })
  }

  const onChangePassword = (e: FormEvent) => {
    e.preventDefault()
    try {
      assertPasswordCharset(currentPassword)
      assertPasswordCharset(newPassword)
      assertPasswordCharset(confirmPassword)
    } catch (err) {
      setError(err instanceof Error ? err.message : '密码不能包含中文')
      return
    }
    if (newPassword.length < 8) {
      setError('新密码至少 8 位')
      return
    }
    if (newPassword !== confirmPassword) {
      setError('两次输入的新密码不一致')
      return
    }
    void run('password', async () => {
      const token = requireToken()
      await changePassword(
        token,
        { currentPassword, newPassword },
        crypto.randomUUID(),
      )
      setModal(null)
      setMessage('密码已更新')
    })
  }

  const onExport = () => {
    void run('export', async () => {
      const token = requireToken()
      const result = await fetchPointsLedger(token, {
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
      setMessage(`已导出 ${result.items.length} 条`)
    })
  }

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const kindOptions: { id: PointsLedgerKind; label: string }[] = [
    { id: 'all', label: '全部' },
    { id: 'credit', label: '充值' },
    { id: 'debit', label: '消耗' },
  ]

  return (
    <Page
      title="个人中心"
      description="账号信息与积分明细"
      data-nav-enter="fade"
      data-nav-exit="fade"
    >
      <div className={styles.stack}>
        {message ? (
          <p className={`${styles.flash} ${styles.flashOk}`}>{message}</p>
        ) : null}
        {error && !modal ? (
          <p className={`${styles.flash} ${styles.flashErr}`}>{error}</p>
        ) : null}

        <section className={styles.panel}>
          <div className={styles.panelHead}>
            <h2 className={styles.panelTitle}>账号信息</h2>
            <span className={styles.panelHint}>昵称和头像可以自己改</span>
          </div>

          <div className={styles.head}>
            <button
              type="button"
              className={styles.avatarBtn}
              title="更换头像"
              onClick={onPickAvatar}
              disabled={pending === 'avatar'}
            >
              <Avatar
                size="lg"
                name={user?.displayName ?? '?'}
                src={user?.avatarUrl ?? undefined}
              />
              <span className={styles.avatarCam} aria-hidden>
                <Image size={20} />
              </span>
            </button>
            <input
              ref={fileRef}
              id={avatarInputId}
              className={styles.srOnly}
              type="file"
              accept="image/*"
              onChange={(e) => {
                onAvatarFile(e.target.files?.[0])
                e.target.value = ''
              }}
            />

            <div className={styles.identity}>
              <div className={styles.nickRow}>
                {editingNick ? (
                  <>
                    <Input
                      className={styles.nickInput}
                      value={nickDraft}
                      onChange={(e) => setNickDraft(e.target.value)}
                      maxLength={32}
                      autoFocus
                      aria-label="昵称"
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') onSaveNick()
                        if (e.key === 'Escape') {
                          setEditingNick(false)
                          setNickDraft(user?.displayName ?? '')
                        }
                      }}
                    />
                    <Button
                      size="sm"
                      variant="primary"
                      disabled={pending === 'nick'}
                      onClick={onSaveNick}
                    >
                      {pending === 'nick' ? '保存中…' : '保存'}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setEditingNick(false)
                        setNickDraft(user?.displayName ?? '')
                      }}
                    >
                      取消
                    </Button>
                  </>
                ) : (
                  <>
                    <b className={styles.nick}>{user?.displayName}</b>
                    <Button
                      size="sm"
                      onClick={() => {
                        setNickDraft(user?.displayName ?? '')
                        setEditingNick(true)
                      }}
                    >
                      修改昵称
                    </Button>
                  </>
                )}
              </div>
              <span className={styles.email}>{user?.email}</span>
            </div>

            <div className={styles.actions}>
              <Button size="sm" onClick={openPhone}>
                {user?.phoneBound ? '换绑手机' : '绑定手机'}
              </Button>
              <Button size="sm" onClick={openPassword}>
                修改密码
              </Button>
              <Button size="sm" variant="ghost" onClick={() => void logout()}>
                退出登录
              </Button>
            </div>
          </div>

          <div className={styles.grid}>
            <div className={styles.cell}>
              <span className={styles.cellLabel}>剩余积分</span>
              <b className={`${styles.cellValue} ${styles.cellAccent}`}>
                {(user?.pointsBalance ?? 0).toLocaleString('zh-CN')}
              </b>
            </div>
          </div>
        </section>

        <section className={styles.panel}>
          <div className={styles.panelHead}>
            <h2 className={styles.panelTitle}>积分明细</h2>
          </div>

          <div className={styles.tools}>
            {kindOptions.map((opt) => (
              <Chip
                key={opt.id}
                active={kind === opt.id}
                onClick={() => {
                  setKind(opt.id)
                  setPage(1)
                }}
              >
                {opt.label}
              </Chip>
            ))}
            <Select
              aria-label="时间范围"
              value={String(rangeDays)}
              onChange={(e) => {
                setRangeDays(Number(e.target.value) as RangeDays)
                setPage(1)
              }}
            >
              <option value="0">全部时间</option>
              <option value="7">近 7 天</option>
              <option value="30">近 30 天</option>
            </Select>
            <span className={styles.toolsGrow} />
            <Button
              size="sm"
              disabled={pending === 'export'}
              onClick={onExport}
              leadingIcon={<Download size={14} />}
            >
              {pending === 'export' ? '导出中…' : '导出账单'}
            </Button>
          </div>

          {ledgerLoading ? (
            <div className={styles.stateBlock}>加载中…</div>
          ) : ledger.length === 0 ? (
            <div className={styles.empty}>这个条件下没有记录</div>
          ) : (
            <div className={styles.ledger}>
              <div className={styles.ledgerHead} aria-hidden>
                <span>项目名称</span>
                <span>扣费类目</span>
                <span>变动</span>
              </div>
              {ledger.map((row) => {
                const label = formatPointsLedgerEntry(row)
                return (
                  <div key={row.id} className={styles.ledgerRow}>
                    <div className={styles.ledgerMain}>
                      <strong className={styles.ledgerProject}>
                        {label.projectName}
                      </strong>
                      <span className={styles.ledgerMeta}>
                        {formatWhen(row.createdAt)}
                      </span>
                    </div>
                    <span className={styles.ledgerCategory}>
                      {label.category}
                    </span>
                    <span
                      className={`${styles.amt} ${row.delta > 0 ? styles.amtUp : ''}`}
                    >
                      {formatAmt(row.delta)}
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
                disabled={page <= 1 || ledgerLoading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              />
              <Button size="sm" variant="ghost" disabled>
                {page}
              </Button>
              <IconButton
                icon={ChevronRight}
                aria-label="下一页"
                disabled={page >= totalPages || ledgerLoading}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              />
            </div>
          </div>
        </section>
      </div>

      {modal === 'phone' ? (
        <div
          className={styles.backdrop}
          role="presentation"
          onClick={() => setModal(null)}
        >
          <form
            className={styles.dialog}
            role="dialog"
            aria-modal="true"
            aria-labelledby="pf-phone-title"
            onClick={(e) => e.stopPropagation()}
            onSubmit={onBindPhone}
          >
            <h2 id="pf-phone-title" className={styles.dialogTitle}>
              {user?.phoneBound ? '换绑手机' : '绑定手机'}
            </h2>
            <div className={styles.dialogBody}>
              {user?.phoneBound ? (
                <p className={styles.panelHint}>
                  当前：{user.phoneMasked ?? '已绑定'}
                </p>
              ) : null}
              {error ? (
                <p className={`${styles.flash} ${styles.flashErr}`}>{error}</p>
              ) : null}
              <Field label="手机号" htmlFor="pf-phone">
                <Input
                  id="pf-phone"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="11 位手机号"
                  required
                  inputMode="numeric"
                  autoComplete="tel"
                />
              </Field>
              <div className={styles.codeRow}>
                <Field label="验证码" htmlFor="pf-code">
                  <Input
                    id="pf-code"
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    required
                  />
                </Field>
                <Button
                  type="button"
                  size="sm"
                  disabled={smsCooldown > 0}
                  onClick={onSendSms}
                >
                  {smsCooldown > 0 ? `${smsCooldown}s` : '获取验证码'}
                </Button>
              </div>
            </div>
            <div className={styles.dialogActions}>
              <Button
                type="button"
                variant="ghost"
                onClick={() => setModal(null)}
                disabled={pending === 'phone'}
              >
                取消
              </Button>
              <Button
                type="submit"
                variant="primary"
                disabled={pending === 'phone'}
              >
                {pending === 'phone' ? '提交中…' : '确认绑定'}
              </Button>
            </div>
          </form>
        </div>
      ) : null}

      {modal === 'password' ? (
        <div
          className={styles.backdrop}
          role="presentation"
          onClick={() => setModal(null)}
        >
          <form
            className={styles.dialog}
            role="dialog"
            aria-modal="true"
            aria-labelledby="pf-pwd-title"
            onClick={(e) => e.stopPropagation()}
            onSubmit={onChangePassword}
          >
            <h2 id="pf-pwd-title" className={styles.dialogTitle}>
              修改密码
            </h2>
            <div className={styles.dialogBody}>
              {error ? (
                <p className={`${styles.flash} ${styles.flashErr}`}>{error}</p>
              ) : null}
              <Field label="当前密码" htmlFor="pf-cur">
                <Input
                  id="pf-cur"
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(stripHan(e.target.value))}
                  required
                  autoComplete="current-password"
                />
              </Field>
              <Field label="新密码（≥8 位）" htmlFor="pf-new">
                <Input
                  id="pf-new"
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(stripHan(e.target.value))}
                  required
                  minLength={8}
                  autoComplete="new-password"
                />
              </Field>
              <Field label="确认新密码" htmlFor="pf-confirm">
                <Input
                  id="pf-confirm"
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(stripHan(e.target.value))}
                  required
                  minLength={8}
                  autoComplete="new-password"
                />
              </Field>
            </div>
            <div className={styles.dialogActions}>
              <Button
                type="button"
                variant="ghost"
                onClick={() => setModal(null)}
                disabled={pending === 'password'}
              >
                取消
              </Button>
              <Button
                type="submit"
                variant="primary"
                disabled={pending === 'password'}
              >
                {pending === 'password' ? '提交中…' : '更新密码'}
              </Button>
            </div>
          </form>
        </div>
      ) : null}
    </Page>
  )
}
