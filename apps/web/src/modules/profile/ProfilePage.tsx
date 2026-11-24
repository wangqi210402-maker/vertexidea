import {
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
} from 'react'
import { createPortal } from 'react-dom'
import {
  assertPasswordCharset,
  normalizeCnMobile,
  stripHan,
} from '@vertexidea/shared'
import {
  Avatar,
  Button,
  Field,
  Image,
  Input,
  Page,
} from '@vertexidea/ui'
import {
  bindEmail,
  bindPhone,
  challengeCurrentEmail,
  challengeCurrentPhone,
  changePassword,
  sendNewEmailCode,
  sendNewPhoneCode,
  updateMe,
  verifyCurrentEmail,
  verifyCurrentPhone,
} from '../../api/me'
import { useAuth } from '../../auth/AuthContext'
import { useApiGuard } from '../../hooks/useApiGuard'
import { formatDate } from '../../lib/datetime'
import type { ModulePageProps } from '../../registry'
import { InviteRewardPanel } from './InviteRewardPanel'
import styles from './profile.module.css'

type ModalKind = 'phone' | 'email' | 'password' | null

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error ?? new Error('读取失败'))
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

  const [phoneStep, setPhoneStep] = useState<'current' | 'new'>('current')
  const [currentCode, setCurrentCode] = useState('')
  const [newPhone, setNewPhone] = useState('')
  const [newCode, setNewCode] = useState('')
  const [currentCooldown, setCurrentCooldown] = useState(0)
  const [newCooldown, setNewCooldown] = useState(0)

  const [emailStep, setEmailStep] = useState<'current' | 'new'>('current')
  const [currentEmailCode, setCurrentEmailCode] = useState('')
  const [newEmail, setNewEmail] = useState('')
  const [newEmailCode, setNewEmailCode] = useState('')
  const [emailCurrentCooldown, setEmailCurrentCooldown] = useState(0)
  const [emailNewCooldown, setEmailNewCooldown] = useState(0)

  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')

  const [pending, setPending] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setNickDraft(user?.displayName ?? '')
  }, [user?.displayName])

  useEffect(() => {
    if (currentCooldown <= 0) return
    const t = window.setTimeout(() => setCurrentCooldown((c) => c - 1), 1000)
    return () => window.clearTimeout(t)
  }, [currentCooldown])

  useEffect(() => {
    if (newCooldown <= 0) return
    const t = window.setTimeout(() => setNewCooldown((c) => c - 1), 1000)
    return () => window.clearTimeout(t)
  }, [newCooldown])

  useEffect(() => {
    if (emailCurrentCooldown <= 0) return
    const t = window.setTimeout(
      () => setEmailCurrentCooldown((c) => c - 1),
      1000,
    )
    return () => window.clearTimeout(t)
  }, [emailCurrentCooldown])

  useEffect(() => {
    if (emailNewCooldown <= 0) return
    const t = window.setTimeout(() => setEmailNewCooldown((c) => c - 1), 1000)
    return () => window.clearTimeout(t)
  }, [emailNewCooldown])

  useEffect(() => {
    if (!modal) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setModal(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [modal])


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
    setPhoneStep(user?.phoneBound ? 'current' : 'new')
    setCurrentCode('')
    setNewPhone('')
    setNewCode('')
    setCurrentCooldown(0)
    setNewCooldown(0)
    setModal('phone')
    setError(null)
    setMessage(null)
  }

  const openEmail = () => {
    setEmailStep(user?.email ? 'current' : 'new')
    setCurrentEmailCode('')
    setNewEmail('')
    setNewEmailCode('')
    setEmailCurrentCooldown(0)
    setEmailNewCooldown(0)
    setModal('email')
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

  const onSendCurrentCode = () => {
    void run('phone-send', async () => {
      const token = requireToken()
      await challengeCurrentPhone(token)
      setCurrentCooldown(60)
      setMessage('验证码已发送到当前手机号')
    })
  }

  const onVerifyCurrent = (e: FormEvent) => {
    e.preventDefault()
    void run('phone', async () => {
      const token = requireToken()
      await verifyCurrentPhone(token, { code: currentCode })
      setPhoneStep('new')
      setMessage(null)
      setError(null)
    })
  }

  const onSendNewCode = () => {
    if (!normalizeCnMobile(newPhone)) {
      setError('请输入 11 位大陆手机号')
      return
    }
    void run('phone-send', async () => {
      const token = requireToken()
      await sendNewPhoneCode(token, { phone: newPhone })
      setNewCooldown(60)
      setMessage('验证码已发送到新手机号')
    })
  }

  const onBindPhone = (e: FormEvent) => {
    e.preventDefault()
    if (!normalizeCnMobile(newPhone)) {
      setError('请输入 11 位大陆手机号')
      return
    }
    void run('phone', async () => {
      const token = requireToken()
      const next = await bindPhone(
        token,
        { phone: newPhone, code: newCode },
        crypto.randomUUID(),
      )
      setUser(next)
      setModal(null)
      setMessage('手机号已更新')
    })
  }

  const plausibleEmail = (value: string) => {
    const email = value.trim().toLowerCase()
    return email.length <= 320 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  }

  const onSendCurrentEmail = () => {
    void run('email-send', async () => {
      const token = requireToken()
      await challengeCurrentEmail(token)
      setEmailCurrentCooldown(60)
      setMessage('验证码已发送到当前邮箱')
    })
  }

  const onVerifyCurrentEmail = (e: FormEvent) => {
    e.preventDefault()
    void run('email', async () => {
      const token = requireToken()
      await verifyCurrentEmail(token, { code: currentEmailCode })
      setEmailStep('new')
      setMessage(null)
      setError(null)
    })
  }

  const onSendNewEmail = () => {
    if (!plausibleEmail(newEmail)) {
      setError('请输入有效邮箱')
      return
    }
    void run('email-send', async () => {
      const token = requireToken()
      await sendNewEmailCode(token, { email: newEmail })
      setEmailNewCooldown(60)
      setMessage('验证码已发送到新邮箱')
    })
  }

  const onBindEmail = (e: FormEvent) => {
    e.preventDefault()
    if (!plausibleEmail(newEmail)) {
      setError('请输入有效邮箱')
      return
    }
    void run('email', async () => {
      const token = requireToken()
      const next = await bindEmail(
        token,
        { email: newEmail, code: newEmailCode },
        crypto.randomUUID(),
      )
      setUser(next)
      setModal(null)
      setMessage('邮箱已更新')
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


  return (
    <Page
      title="个人中心"
      description="账号信息"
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
            </div>

            <div className={styles.actions}>
              <Button size="sm" onClick={openPhone}>
                {user?.phoneBound ? '换绑手机' : '绑定手机'}
              </Button>
              <Button size="sm" onClick={openEmail}>
                {user?.email ? '换绑邮箱' : '绑定邮箱'}
              </Button>
              <Button size="sm" onClick={openPassword}>
                修改密码
              </Button>
              <Button size="sm" variant="ghost" onClick={() => void logout()}>
                退出登录
              </Button>
            </div>
          </div>

          <dl className={styles.grid}>
            <div className={styles.cell}>
              <dt className={styles.cellLabel}>邮箱</dt>
              <dd
                className={`${styles.cellValue} ${user?.email ? '' : styles.cellEmpty}`}
                title={user?.email ?? undefined}
              >
                {user?.email || '未绑定'}
              </dd>
            </div>
            <div className={styles.cell}>
              <dt className={styles.cellLabel}>手机号</dt>
              <dd
                className={`${styles.cellValue} ${user?.phoneMasked ? '' : styles.cellEmpty}`}
              >
                {user?.phoneMasked || '未绑定'}
              </dd>
            </div>
            <div className={styles.cell}>
              <dt className={styles.cellLabel}>套餐</dt>
              <dd className={styles.cellValue}>{user?.planName || '—'}</dd>
            </div>
            <div className={styles.cell}>
              <dt className={styles.cellLabel}>有效期</dt>
              <dd className={styles.cellValue}>{formatDate(user?.planExpiresAt)}</dd>
            </div>
            <div className={styles.cell}>
              <dt className={styles.cellLabel}>注册时间</dt>
              <dd className={styles.cellValue}>{formatDate(user?.createdAt)}</dd>
            </div>
          </dl>
        </section>

        <InviteRewardPanel />
      </div>

      {/* Portal past shell page-transition `transform` (vi-fade-up forwards):
          in-tree position:fixed is trapped under .slotEnter — same pattern as Assets. */}
      {createPortal(
        <>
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
            onSubmit={phoneStep === 'current' ? onVerifyCurrent : onBindPhone}
          >
            <h2 id="pf-phone-title" className={styles.dialogTitle}>
              {phoneStep === 'current'
                ? '验证当前手机'
                : user?.phoneBound
                  ? '换绑手机'
                  : '绑定手机'}
            </h2>
            <div className={styles.dialogBody}>
              <p className={styles.panelHint}>
                {phoneStep === 'current'
                  ? `当前：${user?.phoneMasked ?? '已绑定'}`
                  : '验证码将发到新手机号'}
              </p>
              {error ? (
                <p className={`${styles.flash} ${styles.flashErr}`}>{error}</p>
              ) : null}
              {message && modal === 'phone' ? (
                <p className={styles.flash}>{message}</p>
              ) : null}
              {phoneStep === 'new' ? (
                <Field label="新手机号" htmlFor="pf-phone">
                  <Input
                    id="pf-phone"
                    value={newPhone}
                    onChange={(e) =>
                      setNewPhone(e.target.value.replace(/\D/g, '').slice(0, 11))
                    }
                    placeholder="11 位手机号"
                    required
                    inputMode="numeric"
                    autoComplete="tel"
                  />
                </Field>
              ) : null}
              <div className={styles.codeRow}>
                <Field
                  label="验证码"
                  htmlFor={phoneStep === 'current' ? 'pf-code' : 'pf-new-code'}
                >
                  <Input
                    id={phoneStep === 'current' ? 'pf-code' : 'pf-new-code'}
                    value={phoneStep === 'current' ? currentCode : newCode}
                    onChange={(e) => {
                      const next = e.target.value.replace(/\D/g, '').slice(0, 6)
                      if (phoneStep === 'current') setCurrentCode(next)
                      else setNewCode(next)
                    }}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    required
                  />
                </Field>
                <Button
                  type="button"
                  size="sm"
                  disabled={
                    pending === 'phone-send' ||
                    (phoneStep === 'current'
                      ? currentCooldown > 0
                      : newCooldown > 0 || newPhone.length !== 11)
                  }
                  onClick={
                    phoneStep === 'current' ? onSendCurrentCode : onSendNewCode
                  }
                >
                  {phoneStep === 'current'
                    ? currentCooldown > 0
                      ? `${currentCooldown}s`
                      : '获取验证码'
                    : newCooldown > 0
                      ? `${newCooldown}s`
                      : '获取验证码'}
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
                {pending === 'phone'
                  ? '提交中…'
                  : phoneStep === 'current'
                    ? '下一步'
                    : '确认绑定'}
              </Button>
            </div>
          </form>
        </div>
      ) : null}

      {modal === 'email' ? (
        <div
          className={styles.backdrop}
          role="presentation"
          onClick={() => setModal(null)}
        >
          <form
            className={styles.dialog}
            role="dialog"
            aria-modal="true"
            aria-labelledby="pf-email-title"
            onClick={(e) => e.stopPropagation()}
            onSubmit={emailStep === 'current' ? onVerifyCurrentEmail : onBindEmail}
          >
            <h2 id="pf-email-title" className={styles.dialogTitle}>
              {emailStep === 'current' ? '验证当前邮箱' : '绑定邮箱'}
            </h2>
            <div className={styles.dialogBody}>
              <p className={styles.panelHint}>
                {emailStep === 'current'
                  ? `当前：${user?.email ?? '已绑定'}`
                  : '验证码将发到新邮箱'}
              </p>
              {error ? (
                <p className={`${styles.flash} ${styles.flashErr}`}>{error}</p>
              ) : null}
              {message && modal === 'email' ? (
                <p className={styles.flash}>{message}</p>
              ) : null}
              {emailStep === 'new' ? (
                <Field label="邮箱" htmlFor="pf-email">
                  <Input
                    id="pf-email"
                    type="email"
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value.slice(0, 320))}
                    autoComplete="email"
                    required
                  />
                </Field>
              ) : null}
              <div className={styles.codeRow}>
                <Field label="验证码" htmlFor="pf-email-code">
                  <Input
                    id="pf-email-code"
                    value={emailStep === 'current' ? currentEmailCode : newEmailCode}
                    onChange={(e) => {
                      const next = e.target.value.replace(/\D/g, '').slice(0, 6)
                      if (emailStep === 'current') setCurrentEmailCode(next)
                      else setNewEmailCode(next)
                    }}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    required
                  />
                </Field>
                <Button
                  type="button"
                  size="sm"
                  disabled={
                    pending === 'email-send' ||
                    (emailStep === 'current'
                      ? emailCurrentCooldown > 0
                      : emailNewCooldown > 0 || !plausibleEmail(newEmail))
                  }
                  onClick={emailStep === 'current' ? onSendCurrentEmail : onSendNewEmail}
                >
                  {emailStep === 'current'
                    ? emailCurrentCooldown > 0
                      ? `${emailCurrentCooldown}s`
                      : '获取验证码'
                    : emailNewCooldown > 0
                      ? `${emailNewCooldown}s`
                      : '获取验证码'}
                </Button>
              </div>
            </div>
            <div className={styles.dialogActions}>
              <Button
                type="button"
                variant="ghost"
                onClick={() => setModal(null)}
                disabled={pending === 'email'}
              >
                取消
              </Button>
              <Button type="submit" variant="primary" disabled={pending === 'email'}>
                {pending === 'email'
                  ? '提交中…'
                  : emailStep === 'current'
                    ? '下一步'
                    : '确认绑定'}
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
        </>,
        document.body,
      )}
    </Page>
  )
}
