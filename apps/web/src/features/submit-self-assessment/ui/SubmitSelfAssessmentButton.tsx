import { useState } from 'react';
import { toast } from 'sonner';
import { useTranslation } from 'react-i18next';
import { Can } from '@/entities/permission';
import { useSubmitSelfAssessment, type SelfAssessmentFailureHandlers, type SelfSaveInput } from '@/entities/review';
import { Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/shared/ui';

interface Props extends SelfAssessmentFailureHandlers {
  reviewId: string;
  periodId: string;
  version: number;
  /** Несохранённый ввод; `null` — форма совпадает с сервером, сохранять нечего. */
  dirtyInput: SelfSaveInput | null;
  /** Временно нельзя (не всё заполнено, баллы вне 0–100); причину рядом показывает вызывающий. */
  disabled?: boolean;
  onSubmitted?: () => void;
}

/**
 * «Отправить»: необратимо для сотрудника, пока руководитель не вернёт, поэтому через подтверждение.
 * Основное действие экрана: единственная кнопка с акцентом.
 */
export function SubmitSelfAssessmentButton({ reviewId, periodId, version, dirtyInput, disabled, onSubmitted, ...handlers }: Props) {
  const { t } = useTranslation('selfAssessment');
  const [open, setOpen] = useState(false);
  const { submit, isSubmitting } = useSubmitSelfAssessment({ reviewId, periodId, ...handlers });

  const confirm = async () => {
    const done = await submit(version, dirtyInput);
    setOpen(false);
    if (!done) return;
    toast.success(t('submit.done'));
    onSubmitted?.();
  };

  return (
    <Can action="review.self.write">
      <Button disabled={disabled || isSubmitting} onClick={() => setOpen(true)}>
        {t('submit.action')}
      </Button>
      <Dialog open={open} onOpenChange={(next) => !isSubmitting && setOpen(next)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t('submit.confirm_title')}</DialogTitle>
            <DialogDescription>{t('submit.confirm_description')}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" disabled={isSubmitting} onClick={() => setOpen(false)}>
              {t('submit.cancel')}
            </Button>
            <Button disabled={isSubmitting} onClick={() => void confirm()}>
              {t('submit.confirm')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Can>
  );
}
