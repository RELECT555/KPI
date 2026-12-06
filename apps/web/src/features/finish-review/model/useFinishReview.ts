import { toast } from 'sonner';
import { useTranslation } from 'react-i18next';
import {
  isVersionConflict,
  useReviewsFinishMutation,
  type ManagerReview,
  type VersionedReview,
} from '@/entities/manager-review';
import { useErrorToast } from '@/shared/lib';

export type FinishOutcome = { ok: true; review: ManagerReview } | { ok: false; conflict: boolean };

/** `reviewsFinish`: → `reviewed`. The server re-checks that every score is filled (`review.scores_incomplete`). */
export function useFinishReview() {
  const { t } = useTranslation('employeeReview');
  const [run, { isLoading }] = useReviewsFinishMutation();
  const notifyError = useErrorToast();

  async function finish(input: VersionedReview): Promise<FinishOutcome> {
    try {
      const review = await run({ id: input.reviewId, reviewVersionBodyInput: { version: input.version } }).unwrap();
      toast.success(t('toast.finished'));
      return { ok: true, review };
    } catch (error) {
      if (isVersionConflict(error)) return { ok: false, conflict: true };
      notifyError(error);
      return { ok: false, conflict: false };
    }
  }

  return { finish, finishing: isLoading };
}
