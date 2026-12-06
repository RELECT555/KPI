import { useReviewsSelfSaveMutation } from '../api/endpoints';
import { classifyFailure } from '../lib/failure';
import type { OwnReview, SelfSaveInput } from './types';
import { useErrorToast } from '@/shared/lib';

export interface SelfAssessmentFailureHandlers {
  /** 409 `review.version_conflict`: показать встроенный баннер. */
  onConflict: () => void;
  /** Состояние оценки изменилось на сервере: перечитать. */
  onStale?: () => void;
}

/**
 * Сохранить черновик. Пессимистично: `undefined` — запись отклонена (причина уже показана), иначе —
 * ответ сервера с новой `version`.
 */
export function useSaveSelfAssessment(reviewId: string, periodId: string, handlers: SelfAssessmentFailureHandlers) {
  const [run, { isLoading }] = useReviewsSelfSaveMutation();
  const notifyError = useErrorToast();

  const save = async (version: number, input: SelfSaveInput): Promise<OwnReview | undefined> => {
    try {
      return await run({ reviewId, periodId, version, ...input }).unwrap();
    } catch (error) {
      const failure = classifyFailure(error);
      if (failure === 'conflict') {
        handlers.onConflict();
        return undefined;
      }
      notifyError(error);
      if (failure === 'stale') handlers.onStale?.();
      return undefined;
    }
  };

  return { save, isSaving: isLoading };
}
