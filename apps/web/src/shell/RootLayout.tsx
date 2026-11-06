import { AppShell, Viewport } from '@vertexidea/ui'
import { Outlet } from 'react-router-dom'
import { AppSidebar } from './AppSidebar'
import { ShellTopbar } from './ShellTopbar'
import styles from './shell.module.css'

export function RootLayout() {
  return (
    <div className={styles.shellRoot}>
      <AppShell sidebar={<AppSidebar />}>
        <Viewport header={<ShellTopbar />}>
          <Outlet />
        </Viewport>
      </AppShell>
    </div>
  )
}
