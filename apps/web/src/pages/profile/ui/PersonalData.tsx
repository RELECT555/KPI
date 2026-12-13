import { ContactRound } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { UserMe } from '@/entities/account';
import { CopyEmailButton } from './CopyEmailButton';

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5 py-4 sm:min-h-14 sm:flex-row sm:items-center sm:gap-6">
      <dt className="text-sm text-muted-foreground sm:w-36 sm:shrink-0">
        {label}
      </dt>
      <dd className="flex min-w-0 items-center gap-1 text-sm">{children}</dd>
    </div>
  );
}

/** What the person is in the company. A value that is not set reads quieter than one that is. */
export function PersonalData({ me }: { me: UserMe }) {
  const { t } = useTranslation('profile');
  const headingId = useId();
  return (
    <section
      aria-labelledby={headingId}
      className="flex flex-col gap-4 rounded-2xl border bg-background p-6 shadow-sm"
    >
      <div className="flex items-center gap-3">
        <span className="flex size-10 items-center justify-center rounded-xl bg-muted text-muted-foreground">
          <ContactRound className="size-5" aria-hidden />
        </span>
        <h2 id={headingId} className="text-base leading-6 font-semibold">
          {t('data')}
        </h2>
      </div>
      <dl className="divide-y">
        <Row label={t('email')}>
          <span className="min-w-0 break-all">{me.email}</span>
          <CopyEmailButton email={me.email} />
        </Row>
        <Row label={t('department')}>
          {me.department ? (
            me.department.name
          ) : (
            <span className="text-muted-foreground">{t('no_department')}</span>
          )}
        </Row>
        <Row label={t('job_title')}>
          {me.jobTitle ? (
            me.jobTitle.name
          ) : (
            <span className="text-muted-foreground">{t('none')}</span>
          )}
        </Row>
      </dl>
    </section>
  );
}
