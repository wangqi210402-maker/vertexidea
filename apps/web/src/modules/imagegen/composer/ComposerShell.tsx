import type { ClipboardEvent, FormEvent, ReactNode } from 'react'
import styles from '../imagegen.module.css'

export type ComposerSlots = {
  attach: ReactNode
  body: ReactNode
  foot: ReactNode
}

type Props = ComposerSlots & {
  onSubmit: (e: FormEvent) => void
  /** Ctrl/Cmd+V image paste → import into attach slots. */
  onPaste?: (e: ClipboardEvent) => void
  /** Absolute chrome inside the card, e.g. prompt expand. */
  corner?: ReactNode
}

/**
 * Fixed three-slot composer frame — attach / body / foot.
 * Modes only fill slots; they must not wrap their own outer height shell.
 */
export function ComposerShell({
  attach,
  body,
  foot,
  onSubmit,
  onPaste,
  corner,
}: Props) {
  return (
    <div className={styles.composerWrap}>
      <form
        className={styles.composer}
        onPaste={onPaste}
        onSubmit={(e) => {
          e.preventDefault()
          onSubmit(e)
        }}
      >
        {corner}
        <div className={styles.composerMain}>
          <div className={styles.composerAttach}>{attach}</div>
          <div className={styles.composerBody}>{body}</div>
          <div className={styles.composerFootSlot}>{foot}</div>
        </div>
      </form>
    </div>
  )
}
