import { useEffect, useState } from 'react'
import type { AdminUserRow } from '@vertexidea/shared'
import { assertPasswordCharset, normalizeCnMobile, stripHan } from '@vertexidea/shared'
import {
  Badge,
  Button,
  Drawer,
  Field,
  Input,
  ModalConfirm,
} from '@vertexidea/ui'
import {
  adjustAdminUserPoints,
  assignAdminUserPhone,
  patchAdminUserStatus,
  resetAdminUserPassword,
} from '../api/admin'
import { useAuth } from '../auth/AuthContext'
import { useApiGuard } from '../hooks/useApiGuard'
import { formatDate } from '../lib/datetime'
import styles from './admin.module.css'

function contactLine(user: AdminUserRow): string {
  const parts = [user.phone, user.email].filter(
    (part): part is string => Boolean(part && part.trim()),
  )
  return parts.join(' · ') || '未绑定'
}

function roleLabel(role: AdminUserRow['role']): string {
  if (role === 'admin') return '管理员'
  if (role === 'operator') return '运营'
  return '用户'
}

type Props = {
  user: AdminUserRow | null
  onClose: () => void
  onUserUpdated: (next: AdminUserRow) => void
}

export function AdminUserDrawer({ user, onClose, onUserUpdated }: Props) {
  const { user: me } = useAuth()
  const { requireToken, onError } = useApiGuard()

  const [password, setPassword] = useState('')
  const [passwordConfirm, setPasswordConfirm] = useState('')
  const [passwordMsg, setPasswordMsg] = useState<string | null>(null)
  const [passwordBusy, setPasswordBusy] = useState(false)

  const [phone, setPhone] = useState('')
  const [phoneMsg, setPhoneMsg] = useState<string | null>(null)
  const [phoneBusy, setPhoneBusy] = useState(false)

  const [delta, setDelta] = useState('')
  const [reason, setReason] = useState('')
  const [pointsMsg, setPointsMsg] = useState<string | null>(null)
  const [pointsBusy, setPointsBusy] = useState(false)

  const [statusConfirmOpen, setStatusConfirmOpen] = useState(false)
  const [statusBusy, setStatusBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)

  useEffect(() => {
    setPassword('')
    setPasswordConfirm('')
    setPasswordMsg(null)
    setPhone('')
    setPhoneMsg(null)
    setDelta('')
    setReason('')
    setPointsMsg(null)
    setActionError(null)
    setStatusConfirmOpen(false)
  }, [user?.id])

  const open = user != null
  const isSelf = me != null && user != null && me.id === user.id
  const suspending = user?.status === 'active'

  const confirmStatus = async () => {
    if (!user) return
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
    if (!user) return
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
    if (!user) return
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
      setPhoneMsg('已写入手机号')
    } catch (err) {
      setActionError(onError(err))
    } finally {
      setPhoneBusy(false)
    }
  }

  const submitPoints = async () => {
    if (!user) return
    setPointsMsg(null)
    setActionError(null)
    const parsed = Number(delta)
    if (!Number.isInteger(parsed) || parsed === 0) {
      setPointsMsg('请输入非零整数')
      return
    }
    if (!reason.trim()) {
      setPointsMsg('请填写调整原因')
      return
    }
    setPointsBusy(true)
    try {
      const token = requireToken()
      const next = await adjustAdminUserPoints(
        token,
        user.id,
        { delta: parsed, reason: reason.trim() },
        crypto.randomUUID(),
      )
      onUserUpdated(next)
      setDelta('')
      setReason('')
      setPointsMsg('积分已更新')
    } catch (err) {
      setActionError(onError(err))
    } finally {
      setPointsBusy(false)
    }
  }

  const previewBalance =
    user && Number.isInteger(Number(delta)) && Number(delta) !== 0
      ? user.pointsBalance + Number(delta)
      : user?.pointsBalance

  return (
    <>
      <Drawer
        open={open}
        title={user?.displayName ?? '用户'}
        description={user ? contactLine(user) : undefined}
        onClose={onClose}
      >
        {user ? (
          <div className={styles.drawerStack}>
            <div className={styles.drawerBadges}>
              <Badge tone={user.role === 'admin' ? 'accent' : 'neutral'}>
                {roleLabel(user.role)}
              </Badge>
              <Badge tone={user.status === 'active' ? 'ok' : 'warn'}>
                {user.status === 'active' ? '正常' : '停用'}
              </Badge>
            </div>

            {actionError ? (
              <p className={styles.errorText}>{actionError}</p>
            ) : null}

            <section className={styles.drawerSection}>
              <h3 className={styles.drawerSectionTitle}>基本信息</h3>
              <dl className={styles.userKv}>
                <dt>用户 ID</dt>
                <dd className={styles.mono}>{user.id}</dd>
                <dt>手机</dt>
                <dd className={styles.mono}>{user.phone ?? '未绑定'}</dd>
                <dt>邮箱</dt>
                <dd>{user.email ?? '未绑定'}</dd>
                <dt>套餐</dt>
                <dd>
                  {user.planName}
                  <span className={styles.cellMeta}>
                    {' '}
                    · 至 {formatDate(user.planExpiresAt)}
                  </span>
                </dd>
                <dt>积分</dt>
                <dd className={styles.mono}>
                  {user.pointsBalance.toLocaleString('zh-CN')}
                </dd>
                <dt>并发</dt>
                <dd>
                  图 {user.concurrencyImage} / 视频 {user.concurrencyVideo}
                </dd>
                <dt>创建</dt>
                <dd className={styles.mono}>{formatDate(user.createdAt)}</dd>
              </dl>
            </section>

            <section className={styles.drawerSection}>
              <h3 className={styles.drawerSectionTitle}>账户状态</h3>
              <p className={styles.drawerHint}>
                {suspending
                  ? '停用后该账号将无法登录与创建任务。'
                  : '恢复后账号恢复正常可用。'}
              </p>
              <Button
                size="sm"
                variant={suspending ? 'danger' : 'primary'}
                disabled={statusBusy || (suspending && isSelf)}
                onClick={() => setStatusConfirmOpen(true)}
              >
                {suspending ? '停用账户' : '恢复账户'}
              </Button>
              {suspending && isSelf ? (
                <p className={styles.drawerHint}>不能停用当前登录账号</p>
              ) : null}
            </section>

            <section className={styles.drawerSection}>
              <h3 className={styles.drawerSectionTitle}>绑定手机号</h3>
              <p className={styles.drawerHint}>
                线下确认身份后写入。用户之后用该手机号和原密码登录。
              </p>
              <div className={styles.drawerForm}>
                <Field label="手机号" htmlFor="admin-user-phone">
                  <Input
                    id="admin-user-phone"
                    inputMode="numeric"
                    autoComplete="tel"
                    value={phone}
                    onChange={(e) =>
                      setPhone(e.target.value.replace(/\D/g, '').slice(0, 11))
                    }
                    placeholder="11 位大陆手机号"
                  />
                </Field>
                {phoneMsg ? <p className={styles.drawerHint}>{phoneMsg}</p> : null}
                <Button
                  size="sm"
                  disabled={phoneBusy || phone.length !== 11}
                  onClick={() => void submitPhone()}
                >
                  {phoneBusy ? '提交中…' : '写入手机号'}
                </Button>
              </div>
            </section>

            <section className={styles.drawerSection}>
              <h3 className={styles.drawerSectionTitle}>重置密码</h3>
              <div className={styles.drawerForm}>
                <Field label="新密码" htmlFor="admin-user-pwd">
                  <Input
                    id="admin-user-pwd"
                    type="password"
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(stripHan(e.target.value))}
                    placeholder="至少 8 位"
                  />
                </Field>
                <Field label="确认密码" htmlFor="admin-user-pwd2">
                  <Input
                    id="admin-user-pwd2"
                    type="password"
                    autoComplete="new-password"
                    value={passwordConfirm}
                    onChange={(e) => setPasswordConfirm(stripHan(e.target.value))}
                  />
                </Field>
                {passwordMsg ? (
                  <p
                    className={
                      passwordMsg === '已重置'
                        ? styles.successText
                        : styles.inlineWarn
                    }
                  >
                    {passwordMsg}
                  </p>
                ) : null}
                <Button
                  size="sm"
                  variant="primary"
                  disabled={passwordBusy}
                  onClick={() => void submitPassword()}
                >
                  {passwordBusy ? '提交中…' : '重置密码'}
                </Button>
              </div>
            </section>

            <section className={styles.drawerSection}>
              <h3 className={styles.drawerSectionTitle}>调整积分</h3>
              <p className={styles.drawerHint}>
                当前余额{' '}
                <span className={styles.mono}>
                  {user.pointsBalance.toLocaleString('zh-CN')}
                </span>
                {previewBalance !== undefined && previewBalance !== user.pointsBalance
                  ? ` → 调整后 ${previewBalance.toLocaleString('zh-CN')}`
                  : null}
              </p>
              <div className={styles.drawerForm}>
                <Field
                  label="变动量"
                  htmlFor="admin-user-delta"
                  hint="正数增加，负数扣减"
                >
                  <Input
                    id="admin-user-delta"
                    inputMode="numeric"
                    value={delta}
                    onChange={(e) => setDelta(e.target.value)}
                    placeholder="例如 100 或 -50"
                  />
                </Field>
                <Field label="原因" htmlFor="admin-user-reason">
                  <Input
                    id="admin-user-reason"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="必填，写入积分流水"
                  />
                </Field>
                {pointsMsg ? (
                  <p
                    className={
                      pointsMsg === '积分已更新'
                        ? styles.successText
                        : styles.inlineWarn
                    }
                  >
                    {pointsMsg}
                  </p>
                ) : null}
                <Button
                  size="sm"
                  variant="primary"
                  disabled={pointsBusy}
                  onClick={() => void submitPoints()}
                >
                  {pointsBusy ? '提交中…' : '确认调整'}
                </Button>
              </div>
            </section>
          </div>
        ) : null}
      </Drawer>

      <ModalConfirm
        open={statusConfirmOpen}
        title={suspending ? '确认停用账户？' : '确认恢复账户？'}
        description={
          user
            ? suspending
              ? `将停用 ${user.displayName}（${contactLine(user)}）。`
              : `将恢复 ${user.displayName}（${contactLine(user)}）。`
            : undefined
        }
        confirmLabel={suspending ? '停用' : '恢复'}
        danger={suspending}
        busy={statusBusy}
        onConfirm={() => void confirmStatus()}
        onCancel={() => setStatusConfirmOpen(false)}
      />
    </>
  )
}
