import { AppShell, Viewport } from '@vertexidea/ui'
import { GuestBrowseLock } from '../auth/GuestBrowseLock'
import { LoginGateProvider } from '../auth/LoginGate'
import { RechargePromptProvider } from './recharge-prompt/RechargePrompt'
import { AppSidebar } from './AppSidebar'
import { JobsQueueProvider } from './jobs-queue/JobsQueueContext'
import { MediaTransferProvider } from './media-transfer'
import { PageTransitionOutlet } from './PageTransitionOutlet'
import { ShellTopbar } from './ShellTopbar'
import { useSidebarFrame } from './use-sidebar-frame'
import styles from './shell.module.css'

export function RootLayout() {
  const sidebar = useSidebarFrame()
  return (
    <div className={styles.shellRoot}>
      <LoginGateProvider>
        <RechargePromptProvider>
          <JobsQueueProvider>
            <MediaTransferProvider>
              <AppShell
                data-sidebar={sidebar.mode}
                onScrim={sidebar.mode === 'overlay' ? sidebar.closeOverlay : undefined}
                sidebar={
                  <AppSidebar
                    collapsed={sidebar.collapsed}
                    onToggleCollapse={sidebar.toggle}
                  />
                }
              >
                <Viewport header={<ShellTopbar />}>
                  <GuestBrowseLock>
                    <PageTransitionOutlet />
                  </GuestBrowseLock>
                </Viewport>
              </AppShell>
            </MediaTransferProvider>
          </JobsQueueProvider>
        </RechargePromptProvider>
      </LoginGateProvider>
    </div>
  )
}
