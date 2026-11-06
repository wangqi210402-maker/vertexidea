import { useCallback, useEffect, useState } from 'react';
import {
  DEFAULT_DENSITY,
  isDensitySize,
  type DensitySize,
} from '../tokens/density';

const STORAGE_KEY = 'Vertexidea.ui.density';

function readStored(): DensitySize {
  if (typeof window === 'undefined') return DEFAULT_DENSITY;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (isDensitySize(raw)) return raw;
  } catch {
    /* ignore */
  }
  return DEFAULT_DENSITY;
}

function applyDensity(size: DensitySize, target: HTMLElement | null) {
  if (!target) return;
  target.setAttribute('data-size', size);
}

export type UseDensityOptions = {
  initial?: DensitySize;
  persist?: boolean;
  target?: HTMLElement | null;
};

export type UseDensityResult = {
  size: DensitySize;
  setSize: (size: DensitySize) => void;
};

export function useDensity(options: UseDensityOptions = {}): UseDensityResult {
  const { initial, persist = true, target } = options;
  const [size, setSizeState] = useState<DensitySize>(() => initial ?? readStored());

  useEffect(() => {
    const el = target ?? (typeof document !== 'undefined' ? document.documentElement : null);
    applyDensity(size, el);
    if (persist && typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(STORAGE_KEY, size);
      } catch {
        /* ignore */
      }
    }
  }, [size, persist, target]);

  const setSize = useCallback((next: DensitySize) => {
    setSizeState(next);
  }, []);

  return { size, setSize };
}
