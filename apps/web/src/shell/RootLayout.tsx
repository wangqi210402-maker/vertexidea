import { AppShell, Viewport } from '@vertexidea/ui'
import { ExportDownloadProvider } from '../modules/products/transfer/download-progress'
import { ProductUploadProgress } from '../modules/products/transfer/upload-progress'
import { AppSidebar } from './AppSidebar'
import { PageTransitionOutlet } from './PageTransitionOutlet'
import { ShellTopbar } from './ShellTopbar'
import styles from './shell.module.css'

export function RootLayout() {
  return (
    <div className={styles.shellRoot}>
      <ExportDownloadProvider>
        <AppShell sidebar={<AppSidebar />}>
          <Viewport header={<ShellTopbar />}>
            <PageTransitionOutlet />
          </Viewport>
        </AppShell>
        <ProductUploadProgress />
      </ExportDownloadProvider>
    </div>
  )
}
