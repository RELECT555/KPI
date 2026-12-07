import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Undo2 } from 'lucide-react';
import { z } from 'zod';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  isVersionConflict,
  useReviewsReturnMutation,
  type ManagerReview,
} from '@/entities/manager-review';
import { Can } from '@/entities/permission';
import { useErrorToast } from '@/shared/lib';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Label,
  Textarea,
} from '@/shared/ui';

interface Props {
  reviewId: string;
  version: number;
  /** The server answered; the screen resets its draft to the cleaned review. */
  onReturned: (review: ManagerReview) => void;
  onConflict: () => void;
  /** Placement of the trigger in the caller's layout. */
  className?: string;
}

const MAX_REASON = 1000;

/** «Вернуть на доработку»: the reason is required and the employee sees it (docs/product/01-business-logic.md §7). */
export function ReturnReviewButton({ reviewId, version, onReturned, onConflict, className }: Props) {
  const { t } = useTranslation('employeeReview');
  const [open, setOpen] = useState(false);
  const [run, { isLoading }] = useReviewsReturnMutation();
  const notifyError = useErrorToast();

  const schema = z.object({
    reason: z.string().trim().min(1, t('return.reason_required')).max(MAX_REASON, t('return.reason_too_long', { max: MAX_REASON })),
  });
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<{ reason: string }>({ resolver: zodResolver(schema), defaultValues: { reason: '' } });

  const submit = handleSubmit(async ({ reason }) => {
    try {
      const review = await run({ id: reviewId, reviewReturnBodyInput: { version, reason: reason.trim() } }).unwrap();
      toast.success(t('toast.returned'));
      setOpen(false);
      reset();
      onReturned(review);
    } catch (error) {
      if (isVersionConflict(error)) {
        setOpen(false);
        onConflict();
        return;
      }
      notifyError(error);
    }
  });

  return (
    <Can action="review.return">
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild>
          <Button variant="outline" className={className}>
            <Undo2 aria-hidden />
            {t('return.action')}
          </Button>
        </DialogTrigger>
        <DialogContent className="sm:max-w-md">
          <form onSubmit={submit} noValidate className="flex flex-col gap-4">
            <DialogHeader>
              <DialogTitle>{t('return.title')}</DialogTitle>
              <DialogDescription>{t('return.description')}</DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-2">
              <Label htmlFor="return-reason">{t('return.reason_label')}</Label>
              <Textarea
                id="return-reason"
                rows={3}
                maxLength={MAX_REASON + 1}
                aria-invalid={errors.reason ? true : undefined}
                aria-describedby={errors.reason ? 'return-reason-error' : undefined}
                {...register('reason')}
              />
              {errors.reason ? (
                <p id="return-reason-error" role="alert" className="text-sm text-destructive">
                  {errors.reason.message}
                </p>
              ) : null}
            </div>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
                {t('return.cancel')}
              </Button>
              <Button type="submit" disabled={isLoading}>
                {t('return.confirm')}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </Can>
  );
}
