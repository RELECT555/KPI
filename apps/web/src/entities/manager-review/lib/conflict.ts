import { parseApiError } from '@/shared/lib';

/** 409 `*.version_conflict`: somebody changed the row first (docs/frontend/01-overview.md §5). Never retried by itself. */
export function isVersionConflict(error: unknown): boolean {
  return parseApiError(error).code.endsWith('.version_conflict');
}
