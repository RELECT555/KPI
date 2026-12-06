import { usePeriodsCurrentQuery } from '@/entities/period';

/**
 * Department settings (metrics, weight scale) are read-only once the last quarter is
 * published and none is active (docs/product/01-business-logic.md §6): `periodsCurrent`
 * answers the active quarter, else the last published one. FE-INV-8: the lock comes from
 * the response, never from a guess. While it loads the screen is editable and the server
 * still answers `period.locked` to a write.
 */
export function useSettingsLocked(): boolean {
  return usePeriodsCurrentQuery().data?.status === 'published';
}
