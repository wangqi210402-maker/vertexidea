import { AppShell, Viewport } from '@vertexidea/ui'
import { AppSidebar } from './AppSidebar'
import { PageTransitionOutlet } from './PageTransitionOutlet'
import { ShellTopbar } from './ShellTopbar'
import styles from './shell.module.css'

export function RootLayout() {
  return (
    <div className={styles.shellRoot}>
      <AppShell sidebar={<AppSidebar />}>
        <Viewport header={<ShellTopbar />}>
          <PageTransitionOutlet />
        </Viewport>
      </AppShell>
    </div>
  )
}
