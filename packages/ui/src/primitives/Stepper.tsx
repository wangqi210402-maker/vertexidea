import { Check } from '../icons';
import { cx } from '../utils/cx';
import styles from './primitives.module.css';

export type StepperStep = {
  id: string;
  label: string;
};

export type StepperProps = {
  steps: StepperStep[];
  current: string;
  className?: string;
};

export function Stepper({ steps, current, className }: StepperProps) {
  const currentIndex = Math.max(
    0,
    steps.findIndex((step) => step.id === current),
  );

  return (
    <div className={cx(styles.stepper, className)} role="list">
      {steps.map((step, index) => {
        const done = index < currentIndex;
        const active = index === currentIndex;
        return (
          <div key={step.id} style={{ display: 'contents' }}>
            <div
              role="listitem"
              className={cx(
                styles.step,
                active && styles.stepCurrent,
                done && styles.stepDone,
              )}
            >
              <span className={styles.stepIndex} aria-hidden>
                {done ? <Check size={12} /> : index + 1}
              </span>
              <span className={styles.stepLabel}>{step.label}</span>
            </div>
            {index < steps.length - 1 ? <span className={styles.stepRail} aria-hidden /> : null}
          </div>
        );
      })}
    </div>
  );
}
