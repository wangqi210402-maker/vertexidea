import { APP_VERSION } from '@vertexidea/shared'
import { Avatar, Button } from '@vertexidea/ui'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { useLoginGate } from '../auth/LoginGate'
import { JobsQueueButton } from './jobs-queue/JobsQueueButton'
import styles from './shell.module.css'

/** Quiet chrome — balance + account from `/api/v0/me` via AuthContext (server authority). */
export function ShellTopbar() {
  const { user, status } = useAuth()
  const { requestLogin } = useLoginGate()
  const navigate = useNavigate()
  const authenticated = status === 'authenticated' && Boolean(user)
  const points = (user?.pointsBalance ?? 0).toLocaleString('zh-CN')
  const displayName = user?.displayName ?? '未登录'

  return (
    <header className={styles.topbar}>
      <div className={styles.topbarStart}>
        <span className={styles.version}>v{APP_VERSION}</span>
      </div>
      <div className={styles.topbarEnd}>
        {authenticated ? <JobsQueueButton /> : null}
        {authenticated ? <span className={styles.topbarSep} aria-hidden /> : null}
        {authenticated ? (
          <button
            type="button"
            className={styles.credits}
            onClick={() => {
              void navigate('/profile')
            }}
            aria-label={`积分余额 ${points}`}
          >
            <span className={styles.creditsLabel}>积分</span>
            <span className={styles.creditsValue}>{points}</span>
          </button>
        ) : null}
        <span className={styles.topbarSep} aria-hidden />
        {authenticated ? (
          <button
            type="button"
            className={styles.accountMain}
            onClick={() => {
              void navigate('/profile')
            }}
            aria-label={`打开个人中心，当前账号 ${displayName}`}
          >
            <Avatar
              name={displayName}
              src={user?.avatarUrl ?? undefined}
              size="sm"
              className={styles.accountAvatar}
            />
            <span className={styles.accountName}>{displayName}</span>
          </button>
        ) : (
          <Button
            type="button"
            size="sm"
            variant="primary"
            onClick={() =>
              requestLogin({
                reason: '登录后即可使用完整功能',
                force: true,
              })
            }
          >
            登录
          </Button>
        )}
      </div>
    </header>
  )
}
