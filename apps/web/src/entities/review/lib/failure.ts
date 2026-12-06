import { isVersionConflict, parseApiError } from '@/shared/lib';

/**
 * Как экран должен отреагировать на отказ записи самооценки:
 * - `conflict` — 409 `review.version_conflict`: встроенный баннер, ввод остаётся в форме;
 * - `stale` — оценка или квартал сменили состояние (`review.self_locked`, `period.locked`): перечитать;
 * - `other` — остальное: тост с кодом запроса.
 * Автоповтора нет (docs/frontend/01-overview.md §5).
 */
export type SelfAssessmentFailure = 'conflict' | 'stale' | 'other';

const STALE = new Set(['review.self_locked', 'period.locked', 'review.invalid_state']);

export function classifyFailure(error: unknown): SelfAssessmentFailure {
  if (isVersionConflict(error)) return 'conflict';
  return STALE.has(parseApiError(error).code) ? 'stale' : 'other';
}
