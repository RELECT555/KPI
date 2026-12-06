import { useCallback, useState } from 'react';

const KEY = 'kpi_sidebar_width';

export const SIDEBAR_MIN = 224;
export const SIDEBAR_MAX = 448;
/** Wide enough for Russian section names and an email without a cut-off (it was 224 px). */
export const SIDEBAR_DEFAULT = 288;

const clamp = (value: number) => Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, Math.round(value)));

function read(): number {
  try {
    const value = Number(window.localStorage.getItem(KEY));
    return Number.isFinite(value) && value > 0 ? clamp(value) : SIDEBAR_DEFAULT;
  } catch {
    return SIDEBAR_DEFAULT;
  }
}

function write(value: number | null) {
  try {
    if (value === null) window.localStorage.removeItem(KEY);
    else window.localStorage.setItem(KEY, String(value));
  } catch {
    // Private mode: the width lasts until the page is closed.
  }
}

/**
 * The width of the expanded sidebar in pixels, remembered on this device. `preview` follows the pointer
 * while it is dragged and writes nothing; `commit` stores the result once; `reset` returns the default.
 */
export function useSidebarWidth() {
  const [width, setWidth] = useState(read);

  const preview = useCallback((value: number) => setWidth(clamp(value)), []);

  const commit = useCallback((value: number) => {
    const next = clamp(value);
    setWidth(next);
    write(next === SIDEBAR_DEFAULT ? null : next);
  }, []);

  const reset = useCallback(() => commit(SIDEBAR_DEFAULT), [commit]);

  return { width, preview, commit, reset };
}
