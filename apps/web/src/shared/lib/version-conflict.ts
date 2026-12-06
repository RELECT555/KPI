import { parseApiError } from './api-error';

/** 409 `<entity>.version_conflict`: someone saved the row after it was read (docs/frontend/01-overview.md §5). */
export function isVersionConflict(error: unknown): boolean {
  return parseApiError(error).code.endsWith('.version_conflict');
}

/** The server's `meta.currentVersion` of a conflict, when it sent one. */
export function currentVersionOf(error: unknown): number | undefined {
  const value = parseApiError(error).meta['currentVersion'];
  return typeof value === 'number' ? value : undefined;
}
