import { imagegenModuleEntryPath } from '@vertexidea/shared'
import { Settings, Sidebar, type SidebarNavGroup } from '@vertexidea/ui'
import { BrandLockup } from '../brand-lockup'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { openReplicaApp } from '../replica-app'
import { moduleIndex } from '../registry'
import { resolveNavIcon } from '../registry/icons'
import styles from './shell.module.css'

type AppSidebarProps = {
  collapsed?: boolean
  onToggleCollapse?: () => void
}

export function AppSidebar({ collapsed = false, onToggleCollapse }: AppSidebarProps) {
  const location = useLocation()
  const navigate = useNavigate()
  const { user } = useAuth()
  const activeModule = location.pathname.split('/').filter(Boolean)[0] ?? ''
  const canAdmin = user?.role === 'admin'
  const adminActive = location.pathname.startsWith('/admin')

  const byGroup = new Map<string, SidebarNavGroup>()
  for (const mod of moduleIndex.ordered) {
    const groupId = mod.nav.group || 'main'
    let group = byGroup.get(groupId)
    if (!group) {
      group = {
        id: groupId,
        label: mod.nav.group || undefined,
        items: [],
      }
      byGroup.set(groupId, group)
    }
    group.items.push({
      id: mod.id,
      label: mod.title,
      icon: resolveNavIcon(mod.nav.icon),
      active: mod.id === activeModule,
      onSelect: () => {
        if (mod.id === 'replicate') {
          openReplicaApp()
          return
        }
        if (mod.id === 'imagegen' && user) {
          void navigate(imagegenModuleEntryPath(user.imagegenShortcutIds))
          return
        }
        void navigate(`/${mod.id}`)
      },
    })
  }

  if (canAdmin) {
    const system = byGroup.get('系统')
    if (system) {
      system.items.push({
        id: 'admin',
        label: '管理后台',
        icon: Settings,
        active: adminActive,
        onSelect: () => {
          void navigate('/admin')
        },
      })
    }
  }

  return (
    <Sidebar
      brand={<BrandLockup compact={collapsed} />}
      collapsed={collapsed}
      onToggleCollapse={onToggleCollapse}
      groups={[...byGroup.values()]}
      className={styles.sidebar}
    />
  )
}
