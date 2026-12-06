import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { useErrorToast } from '@/shared/lib';
import { Button } from '@/shared/ui';
import { useInvitesRevokeMutation } from '@/entities/invite';

/** The pending invitation stops working; the person stays in the team and can be invited again. */
export function RevokeInviteButton({ inviteId }: { inviteId: string }) {
  const { t } = useTranslation('teamAdmin');
  const [revoke, { isLoading }] = useInvitesRevokeMutation();
  const notifyError = useErrorToast();

  async function run() {
    try {
      await revoke({ id: inviteId }).unwrap();
      toast.success(t('invite.revoked'));
    } catch (failure) {
      notifyError(failure);
    }
  }

  return (
    <Button size="sm" variant="ghost" disabled={isLoading} onClick={() => void run()}>
      {t('invite.revoke')}
    </Button>
  );
}
