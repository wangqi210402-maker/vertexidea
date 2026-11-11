import { APP_VERSION } from '@vertexidea/shared'
import { Avatar } from '@vertexidea/ui'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { JobsQueueButton } from './jobs-queue/JobsQueueButton'
import styles from './shell.module.css'

/** Quiet chrome — balance + account from `/api/v0/me` via AuthContext (server/mock authority). */
export function ShellTopbar() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const points = (user?.pointsBalance ?? 0).toLocaleString('zh-CN')
  const displayName = user?.displayName ?? '未登录'

  return (
    <header className={styles.topbar}>
      <div className={styles.topbarStart}>
        <span className={styles.version}>v{APP_VERSION}</span>
      </div>
      <div className={styles.topbarEnd}>
        <JobsQueueButton />
        <span className={styles.topbarSep} aria-hidden />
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
        <span className={styles.topbarSep} aria-hidden />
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
      </div>
    </header>
  )
}
