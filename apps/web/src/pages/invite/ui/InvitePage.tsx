import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { errorMessage, parseApiError } from '@/shared/lib';
import { Logo } from '@/shared/ui';
import { AcceptInviteForm } from '@/features/accept-invite';
import { readInviteToken, useInvitesCheckMutation } from '@/entities/invite';

/**
 * `/invite#<token>`, public. The token is read once from the fragment (never a query: queries reach logs)
 * and kept in memory; the fragment is wiped by the form when it is submitted.
 */
export function InvitePage() {
  const { t } = useTranslation('invite');
  const [token] = useState(() => readInviteToken(window.location.hash));
  const [check, { data, error, isLoading }] = useInvitesCheckMutation();
  const asked = useRef(false);

  useEffect(() => {
    if (!token || asked.current) return;
    asked.current = true;
    void check({ checkInviteBodyInput: { token } });
  }, [token, check]);

  const invalid = !token || (error !== undefined && parseApiError(error).code === 'invite.invalid');

  let body;
  if (invalid) {
    body = (
      <div role="alert">
        <h1 className="text-[32px] leading-[1.15] font-bold tracking-[-0.03em]">{t('invalid_title')}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{t('invalid_text')}</p>
        <Link to="/login" className="mt-6 inline-block text-sm font-medium underline underline-offset-4">
          {t('to_login')}
        </Link>
      </div>
    );
  } else if (error !== undefined) {
    body = (
      <p role="alert" className="text-sm font-medium text-destructive">
        {errorMessage(error, t)}
      </p>
    );
  } else if (data && token) {
    body = (
      <>
        <h1 className="text-[32px] leading-[1.15] font-bold tracking-[-0.03em]">{t('title')}</h1>
        <p className="mt-3 text-base font-medium">{data.displayName}</p>
        <p className="text-sm text-muted-foreground">{data.email}</p>
        <p className="mt-2 text-sm text-muted-foreground">{t('subtitle')}</p>
        <div className="mt-8">
          <AcceptInviteForm token={token} />
        </div>
      </>
    );
  } else {
    body = (
      <p className="text-sm text-muted-foreground" aria-busy={isLoading}>
        {t('checking')}
      </p>
    );
  }

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-10 bg-canvas px-4 py-16 text-foreground">
      <Logo />
      <main className="w-full max-w-sm">{body}</main>
    </div>
  );
}
