import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';

/** Mount overlays on `document.body` so AppShell / page-transition `transform` cannot trap `position:fixed`. */
export function portalToBody(node: ReactNode) {
  if (typeof document === 'undefined') return null;
  return createPortal(node, document.body);
}
