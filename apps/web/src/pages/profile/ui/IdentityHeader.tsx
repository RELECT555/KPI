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
    <div className="flex min-w-0 items-center gap-4 sm:gap-5">
      <Avatar
        aria-hidden
        className="size-16 shrink-0 ring-4 ring-muted sm:size-20"
      >
        <AvatarFallback className="bg-primary/10 text-xl font-semibold text-primary sm:text-2xl">
          {initials(me.displayName)}
        </AvatarFallback>
      </Avatar>
      <div className="flex min-w-0 flex-col gap-2">
        <h2 className="text-xl leading-7 font-semibold tracking-tight break-words sm:text-2xl sm:leading-8">
          {me.displayName}
        </h2>
        <ul aria-label={t('role')} className="flex flex-wrap gap-2">
          <li className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">
            {t(`roles.${me.role}`)}
          </li>
          {me.isAdmin ? (
            <li className="rounded-full border px-2.5 py-1 text-xs font-medium">
              {t('admin')}
            </li>
          ) : null}
        </ul>
      </div>
    </div>
  );
}
