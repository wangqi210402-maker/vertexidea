export const DENSITY_SIZES = ['lg', 'md', 'sm', 'detail'] as const;

export type DensitySize = (typeof DENSITY_SIZES)[number];

export const DENSITY_LABELS: Record<DensitySize, string> = {
  lg: '大',
  md: '中',
  sm: '小',
  detail: '详',
};

export const DEFAULT_DENSITY: DensitySize = 'md';

export function isDensitySize(value: unknown): value is DensitySize {
  return typeof value === 'string' && (DENSITY_SIZES as readonly string[]).includes(value);
}
