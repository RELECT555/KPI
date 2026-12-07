import { useEffect, useState } from 'react';
import { Trash2Icon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '@/shared/ui';
import { isVersionConflict, useErrorToast } from '@/shared/lib';
import { Can } from '@/entities/permission';
import {
  ConfirmDeleteDialog,
  ResetConfirmDialog,
  useCriteriaDeleteMutation,
  useMetricsGetQuery,
  useResetGuard,
  useSettingsLocked,
} from '@/entities/metric';

/** Delete one criterion of a metric: confirmation, then the reset question if the server asks it (INV-8). */
export function DeleteCriterionButton({ metricId, criterionId }: { metricId: string; criterionId: string }) {
  const { t } = useTranslation('metrics');
  const notifyError = useErrorToast();
  const locked = useSettingsLocked();
  const query = useMetricsGetQuery({ id: metricId });
  const [remove, { isLoading }] = useCriteriaDeleteMutation();
  const guard = useResetGuard();
  const [open, setOpen] = useState(false);
  const [conflict, setConflict] = useState(false);

  useEffect(() => {
    if (guard.pending) setOpen(false);
  }, [guard.pending]);

  const criterion = query.data?.criteria.find((c) => c.id === criterionId);
  if (locked || !criterion) return null;

  function confirmDelete() {
    if (!criterion) return;
    setConflict(false);
    void guard.run(
      async (confirmReset) => {
        await remove({
          id: criterion.id,
          version: criterion.version,
          ...(confirmReset ? { confirmReset: 'true' as const } : {}),
        }).unwrap();
        setOpen(false);
        toast.success(t('criterion.deleted'));
      },
      (error) => {
        if (isVersionConflict(error)) {
          setConflict(true);
          void query.refetch();
        } else {
          setOpen(false);
          notifyError(error);
        }
      },
    );
  }

  return (
    <Can action="metric.manage">
      <Button
        variant="ghost"
        size="icon"
        className="size-8 text-muted-foreground hover:text-destructive"
        aria-label={t('criterion.delete_label', { title: criterion.title })}
        onClick={() => {
          setConflict(false);
          setOpen(true);
        }}
      >
        <Trash2Icon />
      </Button>
      <ConfirmDeleteDialog
        open={open}
        onOpenChange={setOpen}
        title={t('criterion.delete_title', { title: criterion.title })}
        description={t('criterion.delete_description')}
        confirm={t('delete.confirm')}
        busy={isLoading || query.isFetching}
        conflict={conflict}
        onConfirm={confirmDelete}
      />
      <ResetConfirmDialog guard={guard} />
    </Can>
  );
}
