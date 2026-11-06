import {
  DENSITY_LABELS,
  DENSITY_SIZES,
  type DensitySize,
} from '../tokens/density';
import { cx } from '../utils/cx';
import styles from './layout.module.css';

export type DensityToggleProps = {
  value: DensitySize;
  onChange: (size: DensitySize) => void;
  className?: string;
  sizes?: readonly DensitySize[];
};

export function DensityToggle({
  value,
  onChange,
  className,
  sizes = DENSITY_SIZES,
}: DensityToggleProps) {
  return (
    <div className={cx(styles.densityToggle, className)} role="group" aria-label="密度">
      {sizes.map((size) => (
        <button
          key={size}
          type="button"
          className={cx(styles.densityBtn, value === size && styles.densityBtnOn)}
          aria-pressed={value === size}
          onClick={() => onChange(size)}
        >
          {DENSITY_LABELS[size]}
        </button>
      ))}
    </div>
  );
}
