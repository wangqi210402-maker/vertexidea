import { Outlet } from 'react-router-dom'
import { DriftWall } from '../components/drift-wall/DriftWall'
import { SITE_NAME } from '../brand'
import { loginWallItems } from './login-wall'
import styles from './login.module.css'

/** Stays mounted across /login and /register so the wall and card do not remount. */
export function AuthLayout() {
  return (
    <div className={styles.stage}>
      {loginWallItems.length > 0 ? (
        <div className={styles.wall}>
          <DriftWall
            items={loginWallItems}
            decorative
            columns={8}
            tileWidth={188}
            tileHeight={248}
            gap={16}
            radius={12}
            tilt={14}
            turn={-16}
            perspective={1280}
            depth={110}
            speed={22}
            direction="up"
            variance={0.32}
            parallax={0.32}
            lift={36}
            fade={0.5}
            dim={0.94}
            overlayColor="#f3f4f7"
          />
        </div>
      ) : (
        <div className={styles.atmosphere} aria-hidden="true" />
      )}
      <div className={styles.veil} aria-hidden="true" />
      <div className={styles.dock}>
        <main className={styles.panel}>
          <p className={styles.brand}>{SITE_NAME}</p>
          <Outlet />
        </main>
      </div>
    </div>
  )
}
