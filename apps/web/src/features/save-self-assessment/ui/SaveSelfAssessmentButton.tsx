import { toast } from 'sonner';
import { useTranslation } from 'react-i18next';
import { Can } from '@/entities/permission';
import { useSaveSelfAssessment, type SelfAssessmentFailureHandlers, type SelfSaveInput } from '@/entities/review';
import { Button } from '@/shared/ui';

interface Props extends SelfAssessmentFailureHandlers {
  reviewId: string;
  periodId: string;
  /** Версия, прочитанная вместе с формой. */
  version: number;
  /** Введённое сейчас: несохранённый ввод, не копия серверного значения. */
  input: SelfSaveInput;
  /** Временно нельзя (нечего сохранять, чтение в процессе); причину рядом показывает вызывающий. */
  disabled?: boolean;
  variant?: 'outline' | 'default';
  label?: string;
  onSaved?: () => void;
}

/** «Сохранить черновик»: неполный допустим. Без права `review.self.write` кнопки в DOM нет. */
export function SaveSelfAssessmentButton({
  reviewId,
  periodId,
  version,
  input,
  disabled,
  variant = 'outline',
  label,
  onSaved,
  ...handlers
}: Props) {
  const { t } = useTranslation('selfAssessment');
  const { save, isSaving } = useSaveSelfAssessment(reviewId, periodId, handlers);

  const run = async () => {
    const saved = await save(version, input);
    if (!saved) return;
    toast.success(t('save.done'));
    onSaved?.();
  };

  return (
    <Can action="review.self.write">
      <Button variant={variant} disabled={disabled || isSaving} onClick={() => void run()}>
        {label ?? t('save.action')}
      </Button>
    </Can>
  );
}
