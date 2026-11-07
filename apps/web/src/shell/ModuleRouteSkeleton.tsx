import type { ReactNode } from 'react'
import { Skeleton } from '@vertexidea/ui'
import styles from './module-route-skeleton.module.css'

function PageHeadBones({ wideTitle = false }: { wideTitle?: boolean }) {
  return (
    <div className={styles.pageHead}>
      <Skeleton height={22} width={wideTitle ? '42%' : '28%'} rounded="sm" />
      <Skeleton height={12} width="58%" rounded="xs" />
    </div>
  )
}

function ToolbarBones() {
  return (
    <div className={styles.toolbar}>
      <Skeleton className={styles.toolbarGrow} height={34} rounded="sm" />
      <Skeleton height={34} width={88} rounded="sm" />
      <Skeleton height={34} width={34} rounded="sm" />
    </div>
  )
}

function ComposerGalleryBones({ video = false }: { video?: boolean }) {
  const cards = video ? 10 : 8
  return (
    <>
      <div className={styles.heroCenter}>
        <Skeleton height={28} width="30%" rounded="sm" />
        <Skeleton height={12} width="42%" rounded="xs" />
      </div>
      <div className={styles.composer}>
        <Skeleton height={88} width="100%" rounded="md" />
        <div className={styles.composerFoot}>
          <Skeleton height={32} width={96} rounded="sm" />
          <Skeleton height={32} width={72} rounded="sm" />
          <Skeleton height={32} width={72} rounded="sm" />
          <span className={styles.composerFootGrow} />
          <Skeleton height={36} width={36} rounded="full" />
        </div>
      </div>
      <div className={styles.galleryHead}>
        <div className={styles.galleryTabs}>
          <Skeleton height={28} width={64} rounded="sm" />
          <Skeleton height={28} width={72} rounded="sm" />
          <Skeleton height={28} width={56} rounded="sm" />
        </div>
        <Skeleton height={28} width={120} rounded="sm" />
      </div>
      <div className={video ? `${styles.gallery} ${styles.galleryVideo}` : styles.gallery}>
        {Array.from({ length: cards }, (_, i) => (
          <div key={i} className={styles.card}>
            <Skeleton height={video ? 220 : 168} width="100%" rounded="md" />
            <Skeleton height={11} width="70%" rounded="xs" />
            <Skeleton height={10} width="46%" rounded="xs" />
          </div>
        ))}
      </div>
    </>
  )
}

function WorkbenchBones() {
  return (
    <div className={styles.workbenchStack}>
      <Skeleton height={180} width="100%" rounded="md" />
      <Skeleton height={72} width="100%" rounded="md" />
      <Skeleton height={72} width="100%" rounded="md" />
      <div className={styles.profileGrid}>
        <Skeleton height={160} width="100%" rounded="md" />
        <Skeleton height={160} width="100%" rounded="md" />
      </div>
    </div>
  )
}

function ReplicateBones() {
  return (
    <>
      <PageHeadBones wideTitle />
      <div className={styles.wizardShell}>
        <div className={styles.wizardMain}>
          <div className={styles.stepRail}>
            {Array.from({ length: 5 }, (_, i) => (
              <Skeleton key={i} height={34} width={88} rounded="sm" />
            ))}
          </div>
          <div className={styles.wizardBody}>
            <Skeleton height={16} width="36%" rounded="xs" />
            <Skeleton height={120} width="100%" rounded="md" />
            <Skeleton height={12} width="70%" rounded="xs" />
            <div className={styles.toolbar}>
              <Skeleton height={34} width={96} rounded="sm" />
              <Skeleton height={34} width={88} rounded="sm" />
            </div>
          </div>
        </div>
        <div className={styles.wizardSide}>
          <Skeleton height={14} width="50%" rounded="xs" />
          <Skeleton height={88} width="100%" rounded="md" />
          <Skeleton height={12} width="80%" rounded="xs" />
          <Skeleton height={12} width="64%" rounded="xs" />
        </div>
      </div>
    </>
  )
}

function AssetGridBones() {
  return (
    <>
      <PageHeadBones />
      <ToolbarBones />
      <div className={styles.listGrid}>
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className={styles.card}>
            <Skeleton height={140} width="100%" rounded="md" />
            <Skeleton height={11} width="68%" rounded="xs" />
            <Skeleton height={10} width="42%" rounded="xs" />
          </div>
        ))}
      </div>
    </>
  )
}

function JobsBones() {
  return (
    <>
      <PageHeadBones />
      <ToolbarBones />
      <div className={styles.toolbar}>
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} height={56} width={88} rounded="md" />
        ))}
      </div>
      <div className={styles.listRows}>
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className={styles.row}>
            <Skeleton height={40} width={40} rounded="sm" />
            <div className={styles.rowCopy}>
              <Skeleton height={12} width="48%" rounded="xs" />
              <Skeleton height={10} width="72%" rounded="xs" />
            </div>
            <Skeleton height={22} width={64} rounded="full" />
          </div>
        ))}
      </div>
    </>
  )
}

function ProfileBones() {
  return (
    <>
      <PageHeadBones />
      <div className={styles.profileGrid}>
        <div className={styles.panel}>
          <Skeleton height={48} width={48} rounded="full" />
          <Skeleton height={14} width="42%" rounded="xs" />
          <Skeleton height={12} width="70%" rounded="xs" />
          <Skeleton height={34} width="100%" rounded="sm" />
          <Skeleton height={34} width="100%" rounded="sm" />
        </div>
        <div className={styles.panel}>
          <Skeleton height={14} width="36%" rounded="xs" />
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} height={40} width="100%" rounded="sm" />
          ))}
        </div>
      </div>
    </>
  )
}

function HelpBones() {
  return (
    <>
      <PageHeadBones />
      <div className={styles.helpLayout}>
        <div className={styles.stack}>
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} height={28} width="100%" rounded="sm" />
          ))}
        </div>
        <div className={styles.panel}>
          <Skeleton height={18} width="46%" rounded="xs" />
          <Skeleton height={12} width="92%" rounded="xs" />
          <Skeleton height={12} width="86%" rounded="xs" />
          <Skeleton height={12} width="78%" rounded="xs" />
          <Skeleton height={12} width="68%" rounded="xs" />
        </div>
      </div>
    </>
  )
}

function DefaultBones() {
  return (
    <div className={styles.stack}>
      <PageHeadBones />
      <Skeleton height={120} width="100%" rounded="md" />
      <Skeleton height={72} width="100%" rounded="md" />
      <Skeleton height={72} width="100%" rounded="md" />
    </div>
  )
}

export function ModuleRouteSkeleton({ moduleId }: { moduleId: string }) {
  let body: ReactNode
  switch (moduleId) {
    case 'workbench':
      body = <WorkbenchBones />
      break
    case 'replicate':
      body = <ReplicateBones />
      break
    case 'imagegen':
      body = <ComposerGalleryBones />
      break
    case 'videogen':
      body = <ComposerGalleryBones video />
      break
    case 'products':
    case 'models':
    case 'assets':
      body = <AssetGridBones />
      break
    case 'jobs':
      body = <JobsBones />
      break
    case 'profile':
      body = <ProfileBones />
      break
    case 'help':
      body = <HelpBones />
      break
    default:
      body = <DefaultBones />
  }

  return (
    <div
      className={styles.root}
      role="status"
      aria-busy="true"
      aria-live="polite"
      aria-label="页面加载中"
    >
      {body}
    </div>
  )
}
