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
  useMetricsDeleteMutation,
  useMetricsGetQuery,
  useResetGuard,
  useSettingsLocked,
} from '@/entities/metric';

/**
 * Delete a metric: a plain confirmation, then — only if the server says answers would be
 * lost (INV-8) — the reset question with the numbers. Props are ids only.
 */
export function DeleteMetricButton({ metricId, onDeleted }: { metricId: string; onDeleted: () => void }) {
  const { t } = useTranslation('metrics');
  const notifyError = useErrorToast();
  const locked = useSettingsLocked();
  const query = useMetricsGetQuery({ id: metricId });
  const [remove, { isLoading }] = useMetricsDeleteMutation();
  const guard = useResetGuard();
  const [open, setOpen] = useState(false);
  const [conflict, setConflict] = useState(false);

  // The reset question replaces the first dialog instead of stacking on it.
  useEffect(() => {
    if (guard.pending) setOpen(false);
  }, [guard.pending]);

  const metric = query.data;
  if (locked || !metric) return null;

  function confirmDelete() {
    if (!metric) return;
    setConflict(false);
    void guard.run(
      async (confirmReset) => {
        await remove({
          id: metric.id,
          version: metric.version,
          ...(confirmReset ? { confirmReset: 'true' as const } : {}),
        }).unwrap();
        setOpen(false);
        toast.success(t('delete.deleted'));
        onDeleted();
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
        size="sm"
        // Quiet until it is pointed at: the footer's accent belongs to Save, not to the one irreversible button.
        className="text-muted-foreground hover:text-destructive"
        onClick={() => {
          setConflict(false);
          setOpen(true);
        }}
      >
        <Trash2Icon />
        {t('delete.action')}
      </Button>
      <ConfirmDeleteDialog
        open={open}
        onOpenChange={setOpen}
        title={t('delete.title', { title: metric.title })}
        description={t('delete.description')}
        confirm={t('delete.confirm')}
        busy={isLoading || query.isFetching}
        conflict={conflict}
        onConfirm={confirmDelete}
      />
      <ResetConfirmDialog guard={guard} />
    </Can>
  );
}
