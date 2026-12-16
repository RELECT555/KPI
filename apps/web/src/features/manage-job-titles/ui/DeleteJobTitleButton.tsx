import { useState } from 'react';
import { Trash2Icon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button, ConfirmDialog } from '@/shared/ui';
import { useErrorToast } from '@/shared/lib';
import { Can } from '@/entities/permission';
import { useJobTitlesDeleteMutation, useJobTitlesListQuery } from '@/entities/directory';

/**
 * Delete a job title after a confirmation. A title still assigned to an employee or a
 * metric cannot go: the server answers `job_title.in_use` and the person is told what to do.
 */
export function DeleteJobTitleButton({ jobTitleId }: { jobTitleId: string }) {
  const { t } = useTranslation('directories');
  const notifyError = useErrorToast();
  const list = useJobTitlesListQuery({});
  const [remove, { isLoading }] = useJobTitlesDeleteMutation();
  const [open, setOpen] = useState(false);

  const jobTitle = list.data?.find((j) => j.id === jobTitleId);
  if (!jobTitle) return null;
  const current = jobTitle;

  async function confirm() {
    try {
      await remove({ id: current.id, version: current.version }).unwrap();
      setOpen(false);
      toast.success(t('job_titles.deleted'));
    } catch (error) {
      setOpen(false);
      notifyError(error);
      // A stale version or an already deleted row: show what is true now.
      void list.refetch();
    }
  }

  return (
    <Can action="directory.manage">
      <Button
        variant="ghost"
        size="icon"
        className="size-10 text-muted-foreground hover:text-destructive"
        aria-label={t('job_titles.delete_label', { name: current.name })}
        onClick={() => setOpen(true)}
      >
        <Trash2Icon />
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={t('job_titles.delete_title', { name: current.name })}
        description={t('job_titles.delete_description')}
        confirm={t('job_titles.delete_confirm')}
        cancel={t('job_titles.delete_cancel')}
        busy={isLoading}
        onConfirm={() => void confirm()}
      />
    </Can>
  );
}
