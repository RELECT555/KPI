import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Can } from '@/entities/permission';
import { usePeriodsGetQuery, usePeriodsPublishMutation } from '@/entities/period';
import { usePeriodsReadinessQuery } from '@/entities/readiness';
import { newIdempotencyKey } from '@/shared/api/idempotency';
import { parseApiError, useErrorToast } from '@/shared/lib';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/ui';

interface Props {
  periodId: string;
  /** Id of the element that states why publishing is not possible yet: the button points at it. */
  reasonId?: string;
}

/**
 * «Опубликовать»: the screen's one primary action once everything is reviewed. Not ready → the button stays,
 * disabled, with the reason beside it (docs/frontend/01-overview.md §6: available but temporarily impossible).
 * Publishing is irreversible (бизнес-логика §6), so a dialog states what it freezes before the request.
 */
export function PublishPeriodButton({ periodId, reasonId }: Props) {
  const { t } = useTranslation('periods');
  const [open, setOpen] = useState(false);
  const period = usePeriodsGetQuery({ id: periodId });
  const readiness = usePeriodsReadinessQuery({ id: periodId });
  const [publish, { isLoading }] = usePeriodsPublishMutation();
  const notifyError = useErrorToast();

  const ready = readiness.data?.ready === true;
  const version = period.data?.version;

  const confirm = async () => {
    if (version === undefined) return;
    try {
      await publish({
        id: periodId,
        'idempotency-key': newIdempotencyKey(),
        periodPublishBodyInput: { version },
      }).unwrap();
      toast.success(t('publish.published', { title: period.data?.title ?? '' }));
      setOpen(false);
    } catch (error) {
      setOpen(false);
      // The state moved between «ready» and the click: show the server's reason and re-read.
      const { code } = parseApiError(error);
      if (code === 'period.not_ready' || code.endsWith('.version_conflict')) {
        void readiness.refetch();
        void period.refetch();
      }
      notifyError(error);
    }
  };

  return (
    <Can action="period.publish">
      <Button disabled={!ready || version === undefined} aria-describedby={ready ? undefined : reasonId} onClick={() => setOpen(true)}>
        {t('publish.action')}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t('publish.confirm_title', { title: period.data?.title ?? '' })}</DialogTitle>
            <DialogDescription>{t('publish.confirm_description')}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              {t('publish.cancel')}
            </Button>
            <Button disabled={isLoading} onClick={() => void confirm()}>
              {t('publish.confirm')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Can>
  );
}
