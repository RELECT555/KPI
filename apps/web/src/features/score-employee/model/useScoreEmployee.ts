import { toast } from 'sonner';
import { useTranslation } from 'react-i18next';
import {
  isVersionConflict,
  useReviewsScoresSaveMutation,
  type ManagerReview,
  type ScoresPatch,
} from '@/entities/manager-review';
import { useErrorToast } from '@/shared/lib';

export type SaveOutcome = { ok: true; review: ManagerReview } | { ok: false; conflict: boolean };

/**
 * Save the manager's scores and comment as a draft (`reviewsScoresSave`). The status does not change.
 * A version conflict is returned, not toasted: the screen answers it with an inline banner and keeps the draft.
 */
export function useScoreEmployee() {
  const { t } = useTranslation('employeeReview');
  const [run, { isLoading }] = useReviewsScoresSaveMutation();
  const notifyError = useErrorToast();

  async function save(patch: ScoresPatch, options: { silent?: boolean } = {}): Promise<SaveOutcome> {
    try {
      const { reviewId, ...body } = patch;
      const review = await run({ id: reviewId, reviewScoresBodyInput: body }).unwrap();
      if (!options.silent) toast.success(t('toast.saved'));
      return { ok: true, review };
    } catch (error) {
      if (isVersionConflict(error)) return { ok: false, conflict: true };
      notifyError(error);
      return { ok: false, conflict: false };
    }
  }

  return { save, saving: isLoading };
}
