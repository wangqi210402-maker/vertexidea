import { AppShell, Viewport } from '@vertexidea/ui'
import { GuestBrowseLock } from '../auth/GuestBrowseLock'
import { LoginGateProvider } from '../auth/LoginGate'
import { AppSidebar } from './AppSidebar'
import { JobsQueueProvider } from './jobs-queue/JobsQueueContext'
import { MediaTransferProvider } from './media-transfer'
import { PageTransitionOutlet } from './PageTransitionOutlet'
import { ShellTopbar } from './ShellTopbar'
import styles from './shell.module.css'

export function RootLayout() {
  return (
    <div className={styles.shellRoot}>
      <LoginGateProvider>
        <JobsQueueProvider>
          <MediaTransferProvider>
            <AppShell sidebar={<AppSidebar />}>
              <Viewport header={<ShellTopbar />}>
                <GuestBrowseLock>
                  <PageTransitionOutlet />
                </GuestBrowseLock>
              </Viewport>
            </AppShell>
          </MediaTransferProvider>
        </JobsQueueProvider>
      </LoginGateProvider>
    </div>
  )
}
