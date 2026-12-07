import { useTranslation } from 'react-i18next';
import { initials, type UserMe } from '@/entities/account';
import { Avatar, AvatarFallback } from '@/shared/ui';

/**
 * The face of the page: who this is and what they are in the system. The name sits next to the avatar and the
 * badges say the same in words, so the avatar itself is decorative.
 */
export function IdentityHeader({ me }: { me: UserMe }) {
  const { t } = useTranslation('profile');
  return (
    <div className="flex min-w-0 items-center gap-5">
      <Avatar aria-hidden className="size-20 ring-1 ring-border">
        <AvatarFallback className="text-2xl font-semibold">{initials(me.displayName)}</AvatarFallback>
      </Avatar>
      <div className="flex min-w-0 flex-col gap-2">
        <h2 className="text-2xl leading-8 font-semibold break-words">{me.displayName}</h2>
        <ul aria-label={t('role')} className="flex flex-wrap gap-2">
          <li className="rounded-md bg-muted px-2 py-0.5 text-xs font-medium">{t(`roles.${me.role}`)}</li>
          {me.isAdmin ? <li className="rounded-md border px-2 py-0.5 text-xs font-medium">{t('admin')}</li> : null}
        </ul>
      </div>
    </div>
  );
}
