import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { isVersionConflict, useReviewsMetricsSetMutation, type ManagerReview } from '@/entities/manager-review';
import { parseApiError, useErrorToast } from '@/shared/lib';

/** What taking a metric away or changing a non-draft review would lose (`meta.affected` of the server's 409). */
export interface MetricsAffected {
  reviews: number;
  items: number;
}

export type MetricsOutcome =
  | { ok: true; review: ManagerReview }
  | { ok: false; conflict: boolean; confirm?: MetricsAffected };

const affectedOf = (meta: Record<string, unknown>): MetricsAffected => {
  const a = (meta['affected'] ?? {}) as Partial<MetricsAffected>;
  return { reviews: a.reviews ?? 0, items: a.items ?? 0 };
};

/**
 * `reviewsMetricsSet`: the whole set of metrics this employee answers (the manager drags a metric into the
 * assessment, or takes one out). The first try is without `confirmReset`; a 409 that says something would be lost
 * comes back as `confirm` for the screen to ask (INV-8). A version conflict is returned, not toasted.
 */
export function useChooseReviewMetrics() {
  const { t } = useTranslation('employeeReview');
  const [run, { isLoading }] = useReviewsMetricsSetMutation();
  const notifyError = useErrorToast();

  async function choose(review: Pick<ManagerReview, 'id' | 'version'>, metricIds: string[], confirmReset = false): Promise<MetricsOutcome> {
    try {
      const updated = await run({ id: review.id, body: { version: review.version, metricIds, confirmReset } }).unwrap();
      toast.success(t('toast.metrics_saved'));
      return { ok: true, review: updated };
    } catch (error) {
      if (isVersionConflict(error)) return { ok: false, conflict: true };
      const info = parseApiError(error);
      if (info.code === 'review.metrics_reset_confirmation_required') return { ok: false, conflict: false, confirm: affectedOf(info.meta) };
      notifyError(error);
      return { ok: false, conflict: false };
    }
  }

  return { choose, choosing: isLoading };
}
