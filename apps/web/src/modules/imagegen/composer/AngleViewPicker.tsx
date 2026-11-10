import { useEffect, useId, useRef, useState } from 'react'
import {
  WHITE_BG_ANGLE_IDS,
  WHITE_BG_ANGLE_LABEL,
  type WhiteBgAngleId,
} from '@vertexidea/shared'
import { Check, ChevronDown, cx } from '@vertexidea/ui'
import front from './angles/front.jpg'
import heel from './angles/heel.jpg'
import inner from './angles/inner.jpg'
import side45 from './angles/side45.jpg'
import sole from './angles/sole.jpg'
import top from './angles/top.jpg'
import styles from '../imagegen.module.css'

const ANGLE_VIEW: Record<WhiteBgAngleId, string> = {
  side45,
  front,
  inner,
  heel,
  sole,
  top,
}

type Props = {
  angles: readonly WhiteBgAngleId[]
  onToggle: (id: WhiteBgAngleId) => void
}

function summary(count: number): string {
  if (count === WHITE_BG_ANGLE_IDS.length) return '全部角度'
  if (count === 0) return '选择角度'
  return `${count} 个角度`
}

/** One control. Opens upward into the six angle photos. */
export function AngleViewPicker({ angles, onToggle }: Props) {
  const panelId = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (!open) return
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div ref={rootRef} className={cx(styles.anglePicker, open && styles.anglePickerOpen)}>
      <button
        type="button"
        className={cx(styles.chip, styles.angleTrigger, open && styles.chipOn)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label="选择出图角度"
        onClick={() => setOpen((value) => !value)}
      >
        <span>视图</span>
        <span className={styles.angleTriggerValue}>{summary(angles.length)}</span>
        <ChevronDown size={14} className={styles.angleChevron} aria-hidden />
      </button>
      {open ? (
        <div
          id={panelId}
          className={styles.anglePanel}
          role="dialog"
          aria-label="出图角度"
        >
          <div className={styles.angleGrid}>
            {WHITE_BG_ANGLE_IDS.map((id) => {
              const on = angles.includes(id)
              return (
                <button
                  key={id}
                  type="button"
                  className={cx(styles.angleCard, on && styles.angleCardOn)}
                  aria-pressed={on}
                  onClick={() => onToggle(id)}
                >
                  <img className={styles.angleFig} src={ANGLE_VIEW[id]} alt="" />
                  <span className={styles.angleName}>{WHITE_BG_ANGLE_LABEL[id]}</span>
                  {on ? (
                    <Check size={12} className={styles.angleCheck} aria-hidden />
                  ) : null}
                </button>
              )
            })}
          </div>
        </div>
      ) : null}
    </div>
  )
}
