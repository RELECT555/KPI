import { useReviewsSelfSubmitMutation } from '../api/endpoints';
import { classifyFailure } from '../lib/failure';
import type { SelfSaveInput } from './types';
import { useSaveSelfAssessment, type SelfAssessmentFailureHandlers } from './useSaveSelfAssessment';
import { useErrorToast } from '@/shared/lib';

interface Args extends SelfAssessmentFailureHandlers {
  reviewId: string;
  periodId: string;
}

/**
 * Отправить самооценку: `draft → submitted`. Сервер принимает только версию, поэтому несохранённый ввод
 * сначала сохраняется (и берётся новая `version` из его ответа). Пессимистично: ждём каждого ответа.
 * Возвращает `true`, только когда сервер подтвердил отправку.
 */
export function useSubmitSelfAssessment({ reviewId, periodId, ...handlers }: Args) {
  const [run, { isLoading }] = useReviewsSelfSubmitMutation();
  const { save, isSaving } = useSaveSelfAssessment(reviewId, periodId, handlers);
  const notifyError = useErrorToast();

  const submit = async (version: number, dirtyInput: SelfSaveInput | null): Promise<boolean> => {
    let current = version;
    if (dirtyInput) {
      const saved = await save(current, dirtyInput);
      if (!saved) return false;
      current = saved.version;
    }
    try {
      await run({ reviewId, periodId, version: current }).unwrap();
      return true;
    } catch (error) {
      const failure = classifyFailure(error);
      if (failure === 'conflict') {
        handlers.onConflict();
        return false;
      }
      notifyError(error);
      if (failure === 'stale') handlers.onStale?.();
      return false;
    }
  };

  return { submit, isSubmitting: isLoading || isSaving };
}
