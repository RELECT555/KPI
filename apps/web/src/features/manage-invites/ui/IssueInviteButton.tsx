import { LinkIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { newIdempotencyKey } from '@/shared/api/idempotency';
import { useErrorToast } from '@/shared/lib';
import { Button } from '@/shared/ui';
import { inviteLink, useInvitesCreateMutation } from '@/entities/invite';

/**
 * Makes an invitation for a person who has not signed in yet and puts the link on the clipboard.
 * The token is shown once: it is not kept anywhere, so a lost link is made again with the same button.
 */
export function IssueInviteButton({ userId }: { userId: string }) {
  const { t } = useTranslation('teamAdmin');
  const [create, { isLoading }] = useInvitesCreateMutation();
  const notifyError = useErrorToast();

  async function issue() {
    try {
      const { token } = await create({ 'idempotency-key': newIdempotencyKey(), createInviteBodyInput: { userId } }).unwrap();
      const link = inviteLink(token, window.location.origin);
      try {
        await navigator.clipboard.writeText(link);
        toast.success(t('invite.copied'));
      } catch {
        // No clipboard (an insecure page, a refusal): the link is shown so it is not lost.
        toast.info(t('invite.copy_failed'), { description: link, duration: 30_000 });
      }
    } catch (failure) {
      notifyError(failure);
    }
  }

  return (
    <Button size="sm" variant="outline" disabled={isLoading} onClick={() => void issue()}>
      <LinkIcon />
      {t('invite.create')}
    </Button>
  );
}
