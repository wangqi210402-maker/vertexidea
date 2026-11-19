import { useCallback, useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'

const STORAGE_KEY = 'vertexidea.sidebar.collapsed'
const NARROW_QUERY = '(max-width: 840px)'

export type SidebarMode = 'full' | 'rail' | 'overlay'

function readDesktopCollapsed(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

function writeDesktopCollapsed(collapsed: boolean): void {
  try {
    localStorage.setItem(STORAGE_KEY, collapsed ? '1' : '0')
  } catch {
    /* private mode */
  }
}

function queryNarrow(): boolean {
  if (typeof window.matchMedia !== 'function') return false
  return window.matchMedia(NARROW_QUERY).matches
}

/**
 * Desktop collapse is remembered. On a narrow viewport the rail stays in
 * flow, and expanding opens an overlay that is not written back as the
 * desktop preference.
 */
export function useSidebarFrame() {
  const { pathname } = useLocation()
  const [narrow, setNarrow] = useState(queryNarrow)
  const [desktopCollapsed, setDesktopCollapsed] = useState(readDesktopCollapsed)
  const [overlayOpen, setOverlayOpen] = useState(false)

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const media = window.matchMedia(NARROW_QUERY)
    const sync = () => {
      const next = media.matches
      setNarrow(next)
      if (!next) setOverlayOpen(false)
    }
    sync()
    media.addEventListener('change', sync)
    return () => media.removeEventListener('change', sync)
  }, [])

  useEffect(() => {
    setOverlayOpen(false)
  }, [pathname])

  useEffect(() => {
    if (!overlayOpen) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOverlayOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [overlayOpen])

  const mode: SidebarMode = narrow
    ? overlayOpen
      ? 'overlay'
      : 'rail'
    : desktopCollapsed
      ? 'rail'
      : 'full'

  const toggle = useCallback(() => {
    if (queryNarrow()) {
      setOverlayOpen((open) => !open)
      return
    }
    setDesktopCollapsed((value) => {
      const next = !value
      writeDesktopCollapsed(next)
      return next
    })
  }, [])

  const closeOverlay = useCallback(() => {
    setOverlayOpen(false)
  }, [])

  return {
    mode,
    collapsed: mode === 'rail',
    toggle,
    closeOverlay,
  }
}
