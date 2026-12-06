import type { ReactNode } from 'react';
import { UserX } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useMe } from '@/entities/account';
import { Button, Skeleton, StateMessage } from '@/shared/ui';

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 py-3 sm:flex-row sm:gap-6">
      <dt className="text-sm text-muted-foreground sm:w-48 sm:shrink-0">{label}</dt>
      <dd className="min-w-0 text-sm break-words">{children}</dd>
    </div>
  );
}

/** `/profile`: who the signed-in person is, and the interface language. Available to everyone. */
export function ProfilePage() {
  const { t, i18n } = useTranslation('profile');
  const { data: me, isLoading, isError, refetch } = useMe();
  const language = i18n.resolvedLanguage === 'en' ? 'en' : 'ru';

  return (
    <div className="flex max-w-2xl flex-col gap-6 pt-4">
      <h1 className="text-[28px] leading-[34px] font-semibold">{t('title')}</h1>

      {isLoading ? (
        <div role="status" aria-label={t('common:state.loading')} className="flex flex-col gap-4">
          <Skeleton className="h-5 w-64" />
          <Skeleton className="h-5 w-48" />
          <Skeleton className="h-5 w-56" />
        </div>
      ) : isError || !me ? (
        <StateMessage
          role="alert"
          icon={<UserX aria-hidden />}
          title={t('common:state.load_failed')}
          description={t('common:state.load_failed_hint')}
          action={
            <Button variant="outline" onClick={() => void refetch()}>
              {t('common:actions.retry')}
            </Button>
          }
        />
      ) : (
        <dl className="divide-y rounded-xl border bg-background px-6">
          <Row label={t('name')}>{me.displayName}</Row>
          <Row label={t('email')}>{me.email}</Row>
          <Row label={t('department')}>{me.department?.name ?? t('no_department')}</Row>
          <Row label={t('job_title')}>{me.jobTitle?.name ?? t('none')}</Row>
          <Row label={t('role')}>
            {t(`roles.${me.role}`)}
            {me.isAdmin ? <span className="text-muted-foreground"> · {t('admin')}</span> : null}
          </Row>
          <Row label={t('language')}>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void i18n.changeLanguage(language === 'ru' ? 'en' : 'ru')}
            >
              {t(`languages.${language === 'ru' ? 'en' : 'ru'}`)}
            </Button>
          </Row>
        </dl>
      )}
    </div>
  );
}
