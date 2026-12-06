import { useCallback, useEffect, useState } from 'react';

const KEY = 'kpi_sidebar';
/** From here the page has room for the full sidebar next to a table; below it the sidebar starts as a rail. */
const WIDE = '(min-width: 80rem)';

type Stored = 'collapsed' | 'expanded';

function read(): Stored | null {
  try {
    const value = window.localStorage.getItem(KEY);
    return value === 'collapsed' || value === 'expanded' ? value : null;
  } catch {
    return null;
  }
}

const media = () => (typeof window.matchMedia === 'function' ? window.matchMedia(WIDE) : null);

/**
 * Whether the side navigation is a rail of icons. The person's own choice wins and is remembered on this
 * device; with none made, the sidebar follows the width of the window (a rail below 80rem, so that a
 * 768-1279 px screen is not split between the menu and a table that no longer fits).
 */
export function useSidebarCollapsed() {
  const [stored, setStored] = useState<Stored | null>(read);
  const [wide, setWide] = useState(() => media()?.matches ?? true);

  useEffect(() => {
    const query = media();
    if (!query) return;
    const sync = () => setWide(query.matches);
    query.addEventListener('change', sync);
    return () => query.removeEventListener('change', sync);
  }, []);

  const collapsed = stored === null ? !wide : stored === 'collapsed';

  const toggle = useCallback(() => {
    const next: Stored = collapsed ? 'expanded' : 'collapsed';
    setStored(next);
    try {
      window.localStorage.setItem(KEY, next);
    } catch {
      // Private mode: the choice lasts until the page is closed.
    }
  }, [collapsed]);

  return { collapsed, toggle };
}
