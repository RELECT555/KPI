import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { useErrorToast } from '@/shared/lib';
import { Button, ConfirmDialog } from '@/shared/ui';
import { useTeamMemberRemoveMutation } from '@/entities/team-member';

/** Takes the person out of the team after a confirmation. The server refuses when the person already has a review (409). */
export function RemoveTeamMemberButton({ userId }: { userId: string }) {
  const { t } = useTranslation('teamAdmin');
  const [open, setOpen] = useState(false);
  const [remove, { isLoading }] = useTeamMemberRemoveMutation();
  const notifyError = useErrorToast();

  async function run() {
    try {
      await remove({ id: userId }).unwrap();
      toast.success(t('remove.done'));
    } catch (failure) {
      notifyError(failure);
    } finally {
      setOpen(false);
    }
  }

  return (
    <>
      <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>
        {t('remove.action')}
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={t('remove.title')}
        description={t('remove.description')}
        confirm={t('remove.confirm')}
        cancel={t('remove.cancel')}
        busy={isLoading}
        onConfirm={() => void run()}
      />
    </>
  );
}
