import { AppShell, Viewport } from '@vertexidea/ui'
import { AppSidebar } from './AppSidebar'
import { JobsQueueProvider } from './jobs-queue/JobsQueueContext'
import { MediaTransferProvider } from './media-transfer'
import { PageTransitionOutlet } from './PageTransitionOutlet'
import { ShellTopbar } from './ShellTopbar'
import styles from './shell.module.css'

export function RootLayout() {
  return (
    <div className={styles.shellRoot}>
      <JobsQueueProvider>
        <MediaTransferProvider>
          <AppShell sidebar={<AppSidebar />}>
            <Viewport header={<ShellTopbar />}>
              <PageTransitionOutlet />
            </Viewport>
          </AppShell>
        </MediaTransferProvider>
      </JobsQueueProvider>
    </div>
  )
}
